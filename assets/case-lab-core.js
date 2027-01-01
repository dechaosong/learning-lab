// Each rule below recomputes an outcome from the same synthetic observations as the lesson.
((root) => {
  'use strict';
  const inNode = typeof module !== 'undefined' && module.exports;
  const {trace} = inNode ? require('./request-trace.js') : root.RequestTrace;
  const decks = {
    shift: ['mix', 'threshold', 'within'],
    gradient: ['carry', 'fade', 'jump'],
    request: ['late', 'pool', 'rank'],
    rank: ['order', 'path', 'title'],
    agent: ['mismatch', 'context', 'timeout-after', 'tool', 'timeout-before', 'unavailable'],
    evaluation: ['denominator', 'leak', 'composition']
  };

  // A. Train an empirical score for each of three discrete feature values.
  // Every subsequent [positive, negative] pair describes separate, labelled examples.
  const train = [[8,2],[5,5],[1,9]];
  const scores = train.map(([yes,no])=>yes/(yes+no));
  const cohorts = [[[3,0],[2,1],[0,4]], [[1,1],[0,4],[1,3]]];
  const oldMix = [4,1];
  function classify(groups, mix, cutoff, fpWeight=1) {
    const parts = groups.map((bins,g) => {
      let fp=0, fn=0, n=0;
      bins.forEach(([p,q],i)=>{
        n += p+q;
        if (scores[i]>=cutoff) fp+=q;
        else fn+=p;
      });
      return {bins, copies:mix[g], n, fp, fn, cost:fpWeight*fp+2*fn};
    });
    const sum=key=>parts.reduce((acc,row)=>acc+row[key]*row.copies,0);
    return {cutoff, parts, n:sum('n'), fp:sum('fp'), fn:sum('fn'), cost:sum('cost')};
  }
  function selectThreshold(fpWeight) {
    const validation = [0.5,0.8].map(cutoff=>classify(cohorts,oldMix,cutoff,fpWeight));
    const base = validation.reduce((a,b)=>a.cost<=b.cost?a:b);
    return {validation,cutoff:base.cutoff,live:classify(cohorts,[1,4],base.cutoff,fpWeight)};
  }
  function shift(fault, change) {
    const base = selectThreshold(1);
    const {validation} = base;
    const before = classify(cohorts,oldMix,base.cutoff);
    const mix = fault==='mix' ? [1,4] : oldMix;
    const groups = fault==='within' ? [[[3,0],[0,3],[0,4]],cohorts[1]] : cohorts;
    const cutoff = fault==='threshold' ? 0.8 : base.cutoff;
    const now = classify(groups,mix,cutoff);
    const after = classify(change==='labels'?cohorts:groups,
      change==='weights'?oldMix:mix, change==='restore'?base.cutoff:cutoff);
    // A changed threshold can also alter within-group errors. Check it first.
    const cause = now.cutoff!==base.cutoff ? 'threshold' :
      now.parts.some((p,i)=>p.copies!==before.parts[i].copies) ? 'mix' : 'within';
    return {train,scores,validation,before,now,after,cause,ok:after.cost===before.cost};
  }

  // B. The only trainable parameter is w. The six scalar multipliers are fixed.
  function trajectory(q, rate, clear) {
    const factor = q**6;
    let w=0,buffer=0;
    return Array.from({length:6},(_,i)=>{
      const output=w*factor;
      const grad=(output-1)*factor;
      buffer = (clear?0:buffer)+grad;
      const next=w-rate*buffer;
      const row={step:i+1,w,output,grad,buffer,next,loss:(next*factor-1)**2/2};
      w=next;
      return row;
    });
  }
  function gradient(fault, change) {
    const q=fault==='fade'?0.5:1, rate=fault==='jump'?2.5:0.5, clear=fault!=='carry';
    const now=trajectory(q,rate,clear), before=trajectory(1,0.5,true);
    const after=trajectory(change==='gain'?1:q,change==='rate'?0.5:rate,change==='clear'||clear);
    const cause=now[1].grad!==now[1].buffer?'carry':now[0].loss>0.5?'jump':'fade';
    return {q,rate,now,before,after,cause,ok:after.every((row,i)=>row.next===before[i].next)};
  }

  // C. Keep the original R07 calculations and input ranges in one place.
  function request(fault, change) {
    const input={depth:fault==='pool'?2:3, penalty:fault==='rank'?10:15, late:fault==='late'};
    const patch={expand:{depth:3},penalty:{penalty:15},ontime:{late:false}};
    const now=trace(input), after=trace({...input,...patch[change]});
    const cause=!now.pool.includes('C')?'pool':!now.ranked.includes('C')?'rank':'late';
    return {input,now,after,cause,ok:after.shown.includes('C')};
  }

  // F. The held-out target is only read after each list is produced.
  const catalog = [
    {id:'X',score:85,prefix:'A',suffix:'1',conditional:0.55},
    {id:'Y',score:67,prefix:'A',suffix:'2',conditional:0.45},
    {id:'Z',score:74,prefix:'B',suffix:'1',conditional:1}
  ];
  const first={A:0.6,B:0.4};
  // Hand-authored list outputs, keyed by the exact prompt variant. No live LLM.
  const replays = {XYZ:'ZXY',XZY:'XZY',YXZ:'ZYX',YZX:'YZX',ZXY:'ZXY',ZYX:'XZY'};
  function compareOrders() {
    const rows=Object.entries(replays).map(([input,output])=>({
      input,output,position:input.indexOf('Z')+1,hit:output[0]==='Z'
    }));
    const groups=[1,2,3].map(position=>{
      const subset=rows.filter(r=>r.position===position);
      return {position,n:subset.length,hits:subset.filter(r=>r.hit).length};
    });
    return {rows,groups,hits:rows.filter(r=>r.hit).length};
  }
  function rankOnce(order, title, greedy) {
    const input=(order?catalog.slice().reverse():catalog).map(b=>b.id);
    const traditional=catalog.slice().sort((a,b)=>b.score-a.score).map(b=>b.id);
    const llm=[...(title?'YXZ':replays[input.join('')])];
    const paths=catalog.map(b=>({...b,mass:first[b.prefix]*b.conditional}));
    const prefix=Object.keys(first).reduce((a,b)=>first[a]>first[b]?a:b);
    const considered=paths.filter(b=>!greedy||b.prefix===prefix);
    const generated=considered.slice().sort((a,b)=>b.mass-a.mass).map(b=>b.id);
    const picks=[traditional[0],llm[0],generated[0]];
    return {input,traditional,llm,paths,considered,generated,greedy,
      name:title?'星空':'星空摄影', picks,hits:picks.map(id=>Number(id==='Z'))};
  }
  function rank(fault,change) {
    const before=rankOnce(false,false,false);
    const now=rankOnce(fault==='order',fault==='title',fault==='path');
    const after=rankOnce(fault==='order' && change!=='canonical',
      fault==='title' && change!=='restore',fault==='path' && change!=='expand');
    const cause=now.greedy?'path':now.name!==before.name?'title':'order';
    return {before,now,after,cause,ok:after.picks.every((id,i)=>id===before.picks[i])};
  }

  // G. A proposal is never a receipt. The ledger is keyed by the approved operation.
  const target = {id:'R18',tool:'预留',book:'C',day:'周五',quantity:1};
  const matches = row => row && Object.keys(target).every(k=>row[k]===target[k]);
  function agent(fault,change) {
    const context={...target};
    if (fault==='context') delete context.day;
    const proposal={...context,day:context.day||'周四',tool:fault==='tool'?'取消':'预留'};
    const ledger=new Map(),events=[];
    let attempts=0,queries=0;
    function write(row) {
      if (!matches(row)) return '宿主拦截';
      attempts++;
      if (attempts===1 && fault==='timeout-before') return '超时';
      if (!ledger.has(row.id)) ledger.set(row.id,{...row});
      if (attempts===1 && fault==='mismatch') return {...row,id:'R19'};
      if (attempts===1 && (fault==='timeout-after'||fault==='unavailable')) return '超时';
      return ledger.get(row.id);
    }
    let receipt=write(proposal);
    const now={context,proposal,receipt,attempts};
    const cause=proposal.tool!==target.tool?'tool':proposal.day!==target.day?'context':
      receipt==='超时'?'timeout':'mismatch';
    if (change==='query' && attempts===1) {
      queries++;
      if (fault==='unavailable') {
        receipt='查账超时';
        events.push('按 R18 查账也超时。无法确认最终状态，保留原单，交由人工核实。');
      } else {
        receipt=ledger.get(target.id);
        if (!receipt) {
          events.push('账本确认 R18 不存在。按原键和原参数补写一次，核对新回执。');
          receipt=write(target);
        } else events.push('账本中已存在 R18，逐字段核对，停止补写。');
      }
    } else if (change==='query') {
      events.push('宿主还没放行写入。查询不能替代修正提议。');
    } else if (change && attempts===0) {
      const retry={...proposal};
      if (change==='refill') retry.day=target.day;
      if (change==='restrict') retry.tool=target.tool;
      receipt=write(retry);
      events.push(attempts?'修正后与原确认逐字段相符。宿主首次放行写入。':'重新提议仍不符合授权，写入被拦截。');
    } else if (change) {
      events.push('已有写入尝试，单改提议无法证明最终状态。先核对原单。');
    }
    const delivered=Boolean(matches(receipt) && matches(ledger.get(target.id)) && ledger.size===1);
    const stopped=receipt==='查账超时';
    return {target,now,cause,events,attempts,queries,receipt,delivered,stopped,
      // Only the grader gets ground truth. The controller above never consults it on timeouts.
      written:ledger.size,ok:delivered||stopped};
  }

  // H. Independent synthetic item IDs for separate evaluation splits.
  // Short and long questions deliberately favour different systems.
  function evaluate({seen, drop, skew}) {
    const short=skew?6:4;
    const rows=Array.from({length:8},(_,i)=>{
      const fast=i<short;
      const n=fast?i:i-short;
      const a=n%2===0;
      const patched=seen && !fast && n<2;
      const timeout=!fast && n>=2;
      return {id:(seen?'D':'T')+(fast?'S':'L')+(n+1),fast,a,b:fast||patched,timeout};
    });
    const count=(set,key)=>set.filter(row=>row[key]).length;
    const visible=rows.filter(r=>!drop||!r.timeout);
    const a=count(rows,'a'), b=count(visible,'b'), n=rows.length, m=visible.length;
    return {rows,seen,drop,short,a,b,n,m,delta:100*(b/m-a/n)};
  }
  function evaluation(fault,plan) {
    const now=evaluate({seen:fault==='leak',drop:fault==='denominator',skew:fault==='composition'});
    const after=plan ? evaluate(plan) : now;
    const cause=now.seen?'leak':now.drop?'denominator':'composition';
    return {now,after,cause,ok:!after.seen && !after.drop && after.short===4};
  }

  const api={decks,selectThreshold,shift,trajectory,gradient,request,rank,compareOrders,agent,evaluate,evaluation};
  if (inNode) module.exports=api;
  else root.CaseLab=api;
})(globalThis);
