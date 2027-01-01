// Closed vocabulary and fixtures. Indexed by token ID, not position.
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const {rotate, dot} = node ? require('./positional-encoding.js') : root.PositionMath;
  const {maskedAttention, visibility} = node ? require('./attention-masks.js') : root.MaskLab;
  const words = ['读书会', '改到', '周五', '。', '周六'];
  const embeddings = [[1,0],[0,1],[1,1],[-1,1],[1,-1]];
  const sentence = (alternate=false) => [0,1,alternate ? 4 : 2,3];
  const read = rows => rows.map(row => row.slice());
  const vectorDiff = (a,b) => Math.max(...a.map((v,i) => Math.abs(v-b[i])));
  const baseAngle = Math.PI/4;

  // One head, identity Q/K/V projections, no output projection, residual or FFN.
  function trace({position=1, alternate=false, fault='none', angle=baseAngle}={}) {
    if (!Number.isInteger(position) || position<0 || position>=4 ||
        !['none','future','restart'].includes(fault) || !Number.isFinite(angle)) {
      throw RangeError('检查查询位置、旋转角度与故障类型。');
    }
    const ids=sentence(alternate), n=ids.length;
    const x=ids.map(id=>embeddings[id].slice());
    const rotated=x.map((v,i)=>rotate(v,i*angle));
    const causal=visibility(n,n,'causal');
    const full=maskedAttention(rotated,rotated,x,causal);
    const visible=fault==='future' ? visibility(n,n,'bidirectional') : causal;
    const batch=fault==='future' ? maskedAttention(rotated,rotated,x,visible) : full;
    // Prefill positions 0..i-1. Project only the new key, query and value on append.
    const cacheK=x.slice(0,position).map((v,j)=>rotate(v,j*angle)), cacheV=x.slice(0,position);
    const offset=fault==='restart' ? 0 : position;
    const query=rotate(x[position],offset*angle);
    cacheK.push(query);
    cacheV.push(x[position]);
    const cached=maskedAttention([query],cacheK,cacheV,[cacheK.map(()=>true)]);
    const output=batch.output[position];
    return {ids,x,rotated,visible,batch,full,output,position,offset,angle,cacheK,cacheV,cached,
      error:vectorDiff(output,cached.output[0]), shifted:vectorDiff(output,full.output[position])};
  }

  // The trained parameters are confined to the output head. Each sequence has
  // four tokens and three predictions. The preference label is extra information.
  const head = [[-.2,.1],[.4,-.1],[.1,.2],[.2,.5],[.3,.2]];
  const features = [false,true].map(alternate=>{
    const {ids,full}=trace({alternate});
    return ids.slice(1).map((target,t)=>({h:full.output[t],target,t}));
  });
  function scores(weights,h) {
    const z=weights.map(row=>dot(row,h));
    const high=Math.max(...z), shifted=z.map(n=>n-high);
    const logSum=Math.log(shifted.reduce((sum,n)=>sum+Math.exp(n),0));
    const logs=shifted.map(n=>n-logSum);
    return {logs,prob:logs.map(Math.exp)};
  }
  function forward(weights) {
    return features.map(list=>list.map(row=> {
      const {prob,logs}=scores(weights,row.h);
      return {...row,prob,nll:-logs[row.target]};
    }));
  }
  const responseLog = list=>-list[1].nll-list[2].nll;
  const reference=forward(head).map(responseLog);
  function objective(weights,mode='sft',winner=0,beta=.5) {
    if (!['text','sft','dpo'].includes(mode) || ![0,1].includes(winner) ||
        !Number.isFinite(beta) || beta<=0) throw RangeError('请核对训练目标和偏好条件。');
    const rows=forward(weights), logp=rows.map(responseLog), loser=1-winner;
    const margin=(logp[winner]-reference[winner])-(logp[loser]-reference[loser]);
    const z=beta*margin;
    // d log(1 + exp(-z)) / d (chosen NLL) = beta * sigmoid(-z).
    const factor=beta/(1+Math.exp(z));
    const grad=weights.map(()=>[0,0]);
    let loss=0;
    for(const [i,list] of rows.entries()) for(const row of list) {
      let coefficient=0;
      if (mode==='text') coefficient=1/6;
      if (mode==='sft' && i===winner && row.t>0) coefficient=1/2;
      if (mode==='dpo' && row.t>0) coefficient=i===winner ? factor : -factor;
      if (mode!=='dpo') loss+=coefficient*row.nll;
      row.coefficient=coefficient;
      grad.forEach((g,j)=>{
        const dz=coefficient*(row.prob[j]-Number(j===row.target));
        g[0]+=dz*row.h[0];
        g[1]+=dz*row.h[1];
      });
    }
    if (mode==='dpo') loss=Math.max(0,-z)+Math.log1p(Math.exp(-Math.abs(z)));
    return {rows,logp,margin,loss,grad,pFriday:rows[0][1].prob[2]};
  }
  const rate=.3;
  function train({mode='sft',adapter=false,winner=0,beta=.5,steps=1}={}) {
    if (!Number.isInteger(steps) || steps<0 || steps>12) throw RangeError('演示只允许更新 0 至 12 步。');
    let weights=read(head), a=[.5,1], b=words.map(()=>0);
    const history=[];
    for (let i=0; i<=steps; i++) {
      const info=objective(weights,mode,winner,beta);
      history.push(info);
      if (i===steps) break;
      if (adapter) {
        const db=info.grad.map(g=>dot(g,a));
        const da=[0,1].map(j=>b.reduce((s,v,k)=>s+v*info.grad[k][j],0));
        b=b.map((v,k)=>v-rate*db[k]);
        a=a.map((v,j)=>v-rate*da[j]);
        weights=head.map((row,k)=>row.map((v,j)=>v+b[k]*a[j]));
      } else {
        weights=weights.map((row,k)=>row.map((v,j)=>v-rate*info.grad[k][j]));
      }
    }
    return {history,first:history[0],last:history.at(-1),weights,a,b};
  }

  // Four arrivals, strict FIFO for jobs that can fit. Pre-reserve input + output
  // (conservative), run admitted jobs at constant speed, and count late finishes.
  const bytesPerToken=2*16*4*64*2;
  const slotCost = job=>job.prompt+job.generate;
  function p95(values) {
    const sorted=values.slice().sort((a,b)=>a-b);
    return sorted.length ? sorted[Math.ceil(.95*sorted.length)-1] : null;
  }
  function schedule({memory=32,parallel=2,archive=1024,timeout=40}={}) {
    if (![memory,parallel,archive,timeout].every(Number.isSafeInteger) ||
      memory<1 || parallel<1 || archive<0 || timeout<1 ||
      memory>128 || parallel>4 || archive>8192 || timeout>200) {
      throw RangeError('请核对显存、并发、附加词元与时限。');
    }
    const arrivals=[
      {name:'A',arrival:0,prompt:archive+2,generate:2},
      {name:'B',arrival:2,prompt:768,generate:6},
      {name:'C',arrival:4,prompt:384,generate:3},
      {name:'D',arrival:10,prompt:128,generate:4}
    ];
    const capacity=memory*1024**2/bytesPerToken;
    const jobs=[];
    let clock=0, peak=0;
    for (const job of arrivals) {
      const size=slotCost(job);
      if (size>capacity) {
        jobs.push({...job,size,status:'rejected'});
        continue;
      }
      const blocked=clock>job.arrival;
      clock=Math.max(clock,job.arrival);
      const waits=blocked ? ['队首尚未入场'] : [];
      let running, used;
      while (true) {
        running=jobs.filter(other=>other.end>clock);
        used=running.reduce((s,row)=>s+row.size,0);
        if (running.length<parallel && used+size<=capacity) break;
        if (running.length>=parallel) waits.push('并发已满');
        if (used+size>capacity) waits.push('缓存不足');
        clock=Math.min(...running.map(row=>row.end));
      }
      const first=clock+2+Math.ceil(job.prompt/64);
      const end=first+5*(job.generate-1), latency=end-job.arrival;
      peak=Math.max(peak,used+size);
      jobs.push({...job,size,start:clock,first,end,latency,ttft:first-job.arrival,
        waits:[...new Set(waits)],status:latency<=timeout?'ok':'late'});
    }
    const served=jobs.filter(job=>job.status!=='rejected'), onTime=jobs.filter(job=>job.status==='ok');
    return {jobs,capacity,peak,served:served.length,ok:onTime.length,
      late:served.length-onTime.length,rejected:jobs.length-served.length,
      p95:p95(served.map(job=>job.latency)), onTime95:p95(onTime.map(job=>job.latency))};
  }

  const api={words,embeddings,trace,baseAngle,head,reference,objective,train,rate,bytesPerToken,schedule,p95};
  if (node) module.exports=api;
  else root.TraceLab=api;
})(globalThis);
