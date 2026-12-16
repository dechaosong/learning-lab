(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./decoder-core.js'):root.DecoderCore);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.PretrainingCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(C){
  'use strict';
  const VERSION='tiny-training-v1',DATA_VERSION='mini-corpus-v1',TOKENIZER_VERSION='six-token-v1';
  const TRAIN=Object.freeze([[0,1,2,3,5],[0,1,2,4,5],[0,3,2,1,5],[0,4,2,1,5]].map(Object.freeze));
  const VALID=Object.freeze([[0,3,2,4,5],[0,4,2,3,5]].map(Object.freeze));
  const CONFIG=Object.freeze({seed:42,rate:0.03,momentum:0.9,warmup:5,clip:1,batchSize:2,fit:'corpus'});
  const clone=x=>JSON.parse(JSON.stringify(x));
  const paths=[];
  function scan(value,path){if(Array.isArray(value))value.forEach((v,i)=>scan(v,[...path,i]));else paths.push(path);}
  const template=C.createModel();
  for(const key of ['embedding','wQ','wK','wV','wO','w1','b1','w2','b2','lmHead'])scan(template[key],[key]);
  for(const key of ['norm1','norm2','finalNorm'])for(const sub of ['gamma','beta'])scan(template[key][sub],[key,sub]);
  paths.forEach(Object.freeze);Object.freeze(paths);
  function at(object,path){return path.reduce((value,key)=>value[key],object);}
  function put(object,path,value){let target=object;for(let i=0;i<path.length-1;i++)target=target[path[i]];target[path[path.length-1]]=value;}
  function weights(model){C.parameterCount(model);return paths.map(p=>at(model,p));}
  function withWeights(model,values){if(values.length!==paths.length||values.some(x=>!Number.isFinite(x)))throw Error('参数必须是 212 个有限数值。');const result=clone(model);paths.forEach((p,i)=>put(result,p,values[i]));return result;}
  function nextRandom(state){const next=(Math.imul(1664525,state)+1013904223)>>>0;return {state:next,value:next/4294967296};}
  function checkConfig(config){
    if(!Number.isInteger(config.seed)||config.seed<0||config.seed>4294967295)throw Error('种子需为 0–4294967295 的整数。');
    if(!Number.isFinite(config.rate)||config.rate<=0||config.rate>0.5)throw Error('学习率需在 (0, 0.5] 内。');
    if(!Number.isFinite(config.momentum)||config.momentum<0||config.momentum>=1)throw Error('动量需在 [0, 1) 内。');
    if(!Number.isInteger(config.warmup)||config.warmup<0||config.warmup>20)throw Error('Warmup 需为 0–20 步的整数。');
    if(!Number.isFinite(config.clip)||config.clip<0||config.clip>100)throw Error('裁剪阈值需在 [0, 100] 内；0 表示关闭。');
    if(![1,2,4].includes(config.batchSize)||!['corpus','one'].includes(config.fit))throw Error('未知 batch 或训练范围。');
    return config;
  }
  function initialize(seed=42){
    checkConfig({...CONFIG,seed});let state=seed;const model=C.createModel();
    paths.forEach(p=>{let value=0;if(p.includes('gamma'))value=1;else if(!p.includes('beta')&&p[0]!=='b1'&&p[0]!=='b2'){const r=nextRandom(state);state=r.state;value=(r.value*2-1)*0.2;}put(model,p,value);});
    return model;
  }
  function validateDocs(docs){if(!Array.isArray(docs)||!docs.length||docs.some(s=>!Array.isArray(s)||s.length<2||s.length>32||s.some(id=>!Number.isInteger(id)||id<0||id>5)))throw Error('每个样本需含 2–32 个有效 Token，batch 不能为空。');}
  function logSumExp(xs){const max=Math.max(...xs);return max+Math.log(xs.reduce((sum,x)=>sum+Math.exp(x-max),0));}
  function evaluate(model,docs){
    validateDocs(docs);let sum=0,count=0;const rows=[];
    docs.forEach((seq,b)=>{const f=C.forward(seq.slice(0,-1),model);seq.slice(1).forEach((target,t)=>{const nll=logSumExp(f.logits[t])-f.logits[t][target];sum+=nll;count++;rows.push({sample:b,position:t,input:seq[t],target,nll,probability:f.probabilities[t][target]});});});
    return {loss:sum/count,sum,count,ppl:Math.exp(sum/count),rows};
  }
  // A scalar reverse-mode tape. Local derivatives are saved during the forward pass.
  function tape(){
    const nodes=[];
    function val(value,parents=[]){const n={value,grad:0,parents};nodes.push(n);return n;}
    const add=(a,b)=>val(a.value+b.value,[[a,1],[b,1]]),mul=(a,b)=>val(a.value*b.value,[[a,b.value],[b,a.value]]);
    const scale=(a,k)=>val(a.value*k,[[a,k]]),sub=(a,b)=>add(a,scale(b,-1));
    const pow=(a,k)=>val(a.value**k,[[a,k*a.value**(k-1)]]),exp=a=>val(Math.exp(a.value),[[a,Math.exp(a.value)]]),log=a=>val(Math.log(a.value),[[a,1/a.value]]);
    const relu=a=>val(Math.max(0,a.value),[[a,a.value>0?1:0]]);
    const sum=xs=>xs.reduce(add,val(0));
    function backward(loss){nodes.forEach(n=>n.grad=0);loss.grad=1;for(let i=nodes.length-1;i>=0;i--)for(const [parent,local] of nodes[i].parents)parent.grad+=nodes[i].grad*local;}
    return {val,add,mul,scale,sub,pow,exp,log,relu,sum,backward,nodes};
  }
  function gradients(model,docs,objective={}){
    C.parameterCount(model);validateDocs(docs);
    const targets=objective.targets||docs.map(seq=>seq.slice(1)),keyMasks=objective.keyMasks;
    if(!Array.isArray(targets)||targets.length!==docs.length||targets.some((row,b)=>!Array.isArray(row)||row.length!==docs[b].length-1||row.some(y=>y!==null&&(!Number.isInteger(y)||y<0||y>5))))throw Error('监督目标需与预测位置对齐；忽略位置使用 null。');
    if(keyMasks&&(!Array.isArray(keyMasks)||keyMasks.length!==docs.length||keyMasks.some((row,b)=>!Array.isArray(row)||row.length!==docs[b].length-1||row[0]!==true||row.some(x=>typeof x!=='boolean'))))throw Error('Key mask 需与输入位置对齐，且保留首个 BOS。');
    if(objective.reduction!==undefined&&!['token','sample'].includes(objective.reduction))throw Error('未知损失归约方式。');
    const t=tape(),m=clone(model),parameters=weights(model).map(x=>t.val(x));
    paths.forEach((p,i)=>put(m,p,parameters[i]));
    const matmul=(a,b)=>a.map(row=>b[0].map((_,j)=>t.sum(row.map((x,k)=>t.mul(x,b[k][j])))));
    const add=(a,b)=>a.map((row,i)=>row.map((x,j)=>t.add(x,b[i][j])));
    const norm=(rows,params)=>rows.map(row=>{const mean=t.scale(t.sum(row),1/row.length),centered=row.map(x=>t.sub(x,mean));const variance=t.scale(t.sum(centered.map(x=>t.mul(x,x))),1/row.length),inv=t.pow(t.add(variance,t.val(model.epsilon)),-0.5);return centered.map((x,j)=>t.add(t.mul(t.mul(x,inv),params.gamma[j]),params.beta[j]));});
    const softmax=xs=>{const max=Math.max(...xs.map(x=>x.value)),es=xs.map(x=>t.exp(t.sub(x,t.val(max)))),inv=t.pow(t.sum(es),-1);return es.map(x=>t.mul(x,inv));};
    const losses=[],sampleLosses=[],allLogits=[];
    docs.forEach((seq,b)=>{
      const input=seq.slice(0,-1).map((id,i)=>m.embedding[id].map((x,j)=>t.add(x,t.val(C.positionalEncoding(i,4)[j])))),n1=norm(input,m.norm1);
      const q=matmul(n1,m.wQ),k=matmul(n1,m.wK),v=matmul(n1,m.wV);
      const context=q.map((row,i)=>{const positions=Array.from({length:i+1},(_,j)=>j).filter(j=>!keyMasks||keyMasks[b][j]);const scores=positions.map(pos=>t.scale(t.sum(row.map((x,j)=>t.mul(x,k[pos][j]))),0.5)),p=softmax(scores);return v[0].map((_,j)=>t.sum(p.map((w,pos)=>t.mul(w,v[positions[pos]][j]))));});
      const r1=add(input,matmul(context,m.wO)),n2=norm(r1,m.norm2);
      const h1=matmul(n2,m.w1).map(row=>row.map((x,j)=>t.relu(t.add(x,m.b1[j]))));
      const ffn=matmul(h1,m.w2).map(row=>row.map((x,j)=>t.add(x,m.b2[j])));
      const logits=matmul(norm(add(r1,ffn),m.finalNorm),m.lmHead);allLogits.push(logits.map(row=>row.map(x=>x.value)));
      const local=[];
      logits.forEach((row,i)=>{if(targets[b][i]===null)return;const max=Math.max(...row.map(x=>x.value)),lse=t.add(t.val(max),t.log(t.sum(row.map(x=>t.exp(t.sub(x,t.val(max)))))));const nll=t.sub(lse,row[targets[b][i]]);losses.push(nll);local.push(nll);});
      if(objective.reduction==='sample'&&local.length)sampleLosses.push(t.scale(t.sum(local),1/local.length));
    });
    if(!losses.length)return {loss:null,count:0,gradient:parameters.map(()=>0),logits:allLogits,nodeCount:t.nodes.length};
    const terms=objective.reduction==='sample'?sampleLosses:losses;
    const loss=t.scale(t.sum(terms),1/terms.length);t.backward(loss);const gradient=parameters.map(p=>p.grad);
    if(!Number.isFinite(loss.value)||gradient.some(x=>!Number.isFinite(x)))throw Error('出现非有限损失或梯度，本步不更新。');
    return {loss:loss.value,count:losses.length,gradient,logits:allLogits,nodeCount:t.nodes.length};
  }
  function clipGradient(gradient,threshold){
    if(!Array.isArray(gradient)||gradient.some(x=>!Number.isFinite(x))||!Number.isFinite(threshold)||threshold<0)throw Error('梯度和裁剪阈值必须有限。');
    const norm=Math.hypot(...gradient),scale=threshold>0&&norm>threshold?threshold/norm:1;
    return {norm,scale,gradient:gradient.map(x=>x*scale)};
  }
  function learningRate(config,completed){return config.rate*(config.warmup?Math.min(1,(completed+1)/config.warmup):1);}
  function applyUpdate(model,gradient,velocity,config,completed){
    checkConfig(config);if(gradient.length!==paths.length||velocity.length!==paths.length||velocity.some(x=>!Number.isFinite(x)))throw Error('优化器状态形状错误。');
    const clipped=clipGradient(gradient,config.clip),rate=learningRate(config,completed),nextVelocity=velocity.map((v,i)=>config.momentum*v+clipped.gradient[i]);
    const before=weights(model),after=before.map((w,i)=>w-rate*nextVelocity[i]);
    return {model:withWeights(model,after),velocity:nextVelocity,rate,norm:clipped.norm,clipScale:clipped.scale,clipped:clipped.gradient,maxDelta:Math.max(...after.map((w,i)=>Math.abs(w-before[i])))};
  }
  function pool(config){return config.fit==='one'?[0]:TRAIN.map((_,i)=>i);}
  function shuffled(ids,state){const order=ids.slice();for(let i=order.length-1;i>0;i--){const r=nextRandom(state);state=r.state;const j=Math.floor(r.value*(i+1));[order[i],order[j]]=[order[j],order[i]];}return {order,rngState:state};}
  function createSession(config={}){
    const cfg=checkConfig({...CONFIG,...config}),sample=shuffled(pool(cfg),(cfg.seed^0x9e3779b9)>>>0);
    return {version:VERSION,dataVersion:DATA_VERSION,tokenizerVersion:TOKENIZER_VERSION,config:cfg,model:initialize(cfg.seed),optimizer:{kind:'momentum-sgd',velocity:Array(paths.length).fill(0)},sampler:{...sample,cursor:0,epoch:0},step:0};
  }
  function planBatch(session){
    const sample=clone(session.sampler),ids=pool(session.config),size=Math.min(session.config.batchSize,ids.length);
    if(sample.cursor>=sample.order.length){Object.assign(sample,shuffled(ids,sample.rngState));sample.cursor=0;sample.epoch++;}
    const indices=sample.order.slice(sample.cursor,sample.cursor+size);sample.cursor+=indices.length;
    return {indices,docs:indices.map(i=>TRAIN[i].slice()),sampler:sample};
  }
  function step(session){const batch=planBatch(session),g=gradients(session.model,batch.docs);return commitStep(session,batch,g);}
  function commitStep(session,batch,g){
    if(session.step>=120)throw Error('已到本次 120 步教学上限，请保存或重新开始。');
    const update=applyUpdate(session.model,g.gradient,session.optimizer.velocity,session.config,session.step),state={...clone(session),model:update.model,optimizer:{kind:'momentum-sgd',velocity:update.velocity},sampler:clone(batch.sampler),step:session.step+1};
    const train=evaluate(state.model,TRAIN),valid=evaluate(state.model,VALID),sameBatch=evaluate(state.model,batch.docs);
    return {state,stats:{step:state.step,indices:batch.indices,targets:g.count,before:g.loss,after:sameBatch.loss,fit:evaluate(state.model,pool(state.config).map(i=>TRAIN[i])).loss,train:train.loss,valid:valid.loss,rate:update.rate,norm:update.norm,clipScale:update.clipScale,maxDelta:update.maxDelta},gradient:g.gradient,clipped:update.clipped};
  }
  function serialize(session){validateSession(session);return JSON.stringify(session,null,2);}
  function validateSession(s){
    if(!s||s.version!==VERSION||s.dataVersion!==DATA_VERSION||s.tokenizerVersion!==TOKENIZER_VERSION)throw Error('快照的数据、分词或实现版本不匹配。');
    checkConfig(s.config);weights(s.model);
    for(const key of ['version','dModel','dFF','vocabSize','heads','maxSequenceLength','epsilon'])if(s.model[key]!==template[key])throw Error('模型配置与本页不匹配。');
    if(!s.optimizer||s.optimizer.kind!=='momentum-sgd'||!Array.isArray(s.optimizer.velocity)||s.optimizer.velocity.length!==paths.length||s.optimizer.velocity.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error('动量状态无效。');
    if(!Number.isInteger(s.step)||s.step<0||s.step>120)throw Error('训练步数无效。');
    const p=pool(s.config),r=s.sampler;
    if(!r||!Array.isArray(r.order)||r.order.length!==p.length||new Set(r.order).size!==p.length||r.order.some(i=>!p.includes(i))||!Number.isInteger(r.cursor)||r.cursor<0||r.cursor>p.length||!Number.isInteger(r.epoch)||r.epoch<0||!Number.isInteger(r.rngState)||r.rngState<0||r.rngState>4294967295)throw Error('采样顺序、游标或随机数状态无效。');
    return s;
  }
  function restore(text,weightsOnly=false){
    if(typeof text!=='string'||text.length>100000)throw Error('快照文本无效或超过本页上限。');
    let parsed;try{parsed=JSON.parse(text);}catch(_){throw Error('快照不是有效 JSON。');}validateSession(parsed);
    if(!weightsOnly)return clone(parsed);
    const fresh=createSession(parsed.config);fresh.model=clone(parsed.model);return fresh;
  }
  function compareRestore(session){
    const uninterrupted=step(session),resumed=step(restore(serialize(session))),reset=clone(session);reset.optimizer.velocity.fill(0);const withoutMomentum=step(reset);
    const a=weights(uninterrupted.state.model),error=b=>Math.max(...weights(b).map((w,i)=>Math.abs(w-a[i])));
    return {restoredError:error(resumed.state.model),resetMomentumError:error(withoutMomentum.state.model),indices:uninterrupted.stats.indices,rate:uninterrupted.stats.rate,continuedLoss:uninterrupted.stats.after,resetLoss:withoutMomentum.stats.after};
  }
  function bigramScore(training,validation,alpha=0.5){
    validateDocs(training);validateDocs(validation);if(!Number.isFinite(alpha)||alpha<=0)throw Error('平滑系数需为正。');
    const counts=Array.from({length:6},()=>Array(6).fill(0));training.forEach(s=>s.slice(1).forEach((y,i)=>counts[s[i]][y]++));
    let sum=0,count=0;validation.forEach(s=>s.slice(1).forEach((y,i)=>{const row=counts[s[i]],p=(row[y]+alpha)/(row.reduce((a,b)=>a+b,0)+6*alpha);sum-=Math.log(p);count++;}));return {loss:sum/count,ppl:Math.exp(sum/count),count,counts};
  }
  function generate(model,prompt=[0,1],max=6){
    if(!Array.isArray(prompt)||!prompt.length||prompt.length+max>32||!Number.isInteger(max)||max<1)throw Error('生成长度无效。');
    const ids=prompt.slice(),steps=[];for(let i=0;i<max;i++){const f=C.forward(ids,model),p=f.probabilities[f.probabilities.length-1];let best=0;for(let j=1;j<p.length;j++)if(p[j]>p[best])best=j;steps.push({id:best,probability:p[best]});ids.push(best);if(best===5)return {ids,steps,stop:'EOS'};}return {ids,steps,stop:'预算上限'};
  }
  function packing(docs,policy='isolated'){
    validateDocs(docs);if(!['isolated','naive'].includes(policy))throw Error('未知 packing 方式。');
    if(policy==='naive'){const ids=docs.flat(),input=ids.slice(0,-1),labels=ids.slice(1),owner=docs.flatMap((s,i)=>s.map(()=>i)).slice(0,-1);return {input,labels,owner,positions:input.map((_,i)=>i),mask:input.map((_,i)=>input.map((__,j)=>j<=i)),crossTargets:docs.length-1};}
    const input=[],labels=[],owner=[],positions=[];docs.forEach((s,b)=>s.slice(0,-1).forEach((x,t)=>{input.push(x);labels.push(s[t+1]);owner.push(b);positions.push(t);}));return {input,labels,owner,positions,mask:input.map((_,i)=>input.map((__,j)=>owner[i]===owner[j]&&j<=i)),crossTargets:0};
  }
  return {VERSION,DATA_VERSION,TOKENIZER_VERSION,TRAIN,VALID,CONFIG,paths,clone,at,weights,withWeights,nextRandom,initialize,evaluate,gradients,clipGradient,learningRate,applyUpdate,createSession,planBatch,commitStep,step,serialize,restore,compareRestore,bigramScore,generate,packing};
});
