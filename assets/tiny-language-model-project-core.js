/* P.02 owns protocol/state, and injects the read-only, tested AD/decoder engines. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports={create:factory};
  else root.TinyLanguageProject=factory(root.PretrainingCore,root.DecoderCore);
})(typeof globalThis!=='undefined'?globalThis:this,function(P,C){
  'use strict';
  if(!P||!C||P.paths.length!==212)throw Error('需要已验证的212参数训练与Decoder依赖。');
  const clone=x=>JSON.parse(JSON.stringify(x));
  const deepFreeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(deepFreeze);Object.freeze(x);}return x;};
  const TOKENS=deepFreeze(['<BOS>','我','喜欢','猫','狗','<EOS>']);
  const TRAIN=deepFreeze([[0,1,2,3,5],[0,1,2,4,5],[0,3,2,1,5],[0,4,2,1,5],[0,3,5],[0,4,5]]);
  const HOLDOUT=deepFreeze([[0,3,2,4,5],[0,4,2,3,5],[0,1,5]]);
  const TASK=deepFreeze([[0,3,1,3,5],[0,4,1,4,5]]);
  const TASK_HOLDOUT=deepFreeze([[0,3,3,1,3,5],[0,4,4,1,4,5]]);
  const DEFAULT=deepFreeze({seed:2026,rate:.025,momentum:.85,warmup:4,clip:1,batchSize:2});
  const LIMIT=deepFreeze({modelSteps:120,sessionUpdates:240,sessionNewTokens:240,callSteps:60});
  const TASK_RECIPE=deepFreeze({steps:6,rate:.02,momentum:0,warmup:0,rank:1,alpha:1,orientation:'out,in',target:'lmHead',initialA:'0.2*sin((k+1)*(j+2))',initialB:0});
  const IDENTITY=deepFreeze({project:'p02-language-project-v1',implementation:'p02-protocol-v2-lora',decoder:'teaching-decoder-v1',ad:P.VERSION,allowedBatchSizes:[1,2,4],taskRecipe:TASK_RECIPE,
    tokenizer:{version:'p02-six-token-space-v1',tokens:TOKENS,rule:'trim; split Unicode whitespace; exact token lookup; add BOS/EOS once'},
    data:{version:'p02-short-docs-v1',train:TRAIN,holdout:HOLDOUT,task:TASK,taskHoldout:TASK_HOLDOUT},
    objective:'manual-shift-once; per-document causal; real EOS included; valid-token-mean; no padding',
    optimizer:'momentum-sgd: v=mu*v+clip(g); theta-=eta*v; no decay; warmup step starts at 1',
    numerical:'Float64; checkpoint absolute weight/velocity <=1000; reject raw nonzero JSON underflow',
    sampler:'LCG32-FisherYates; seed xor 0x85ebca6b; consume batches without replacement; no cross-epoch batch',
    structure:{parameters:212,width:4,ffn:8,layers:1,heads:1,maxLength:32,epsilon:1e-5,position:'sinusoidal',activation:'ReLU',normalization:'Pre-LN'}});
  const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
  const same=(a,b)=>canonical(a)===canonical(b);
  function exactKeys(x,keys,name){if(!x||typeof x!=='object'||Array.isArray(x)||!same(Object.keys(x).sort(),keys.slice().sort()))throw Error(name+'字段缺失或出现未知字段。');}
  function finite(x,name){if(typeof x!=='number'||!Number.isFinite(x))throw Error(name+'必须是有限数值。');return x;}
  function integer(x,lo,hi,name){finite(x,name);if(!Number.isInteger(x)||x<lo||x>hi)throw Error(name+'超出整数范围。');return x;}
  function decimal(raw,name){const s=String(raw).trim();if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))throw Error(name+'需填写十进制数值。');const n=Number(s);finite(n,name);if(n===0&&/[1-9]/.test(s.split(/[eE]/)[0]))throw Error(name+'非零数值发生下溢。');return n;}
  function config(input={}){
    const c={...DEFAULT,...input};exactKeys(c,Object.keys(DEFAULT),'配置');integer(c.seed,0,4294967295,'seed');
    finite(c.rate,'rate');finite(c.momentum,'momentum');finite(c.clip,'clip');
    if(c.rate<.001||c.rate>.1||c.momentum<0||c.momentum>.95||c.clip<.01||c.clip>5)throw Error('rate需.001–.1，momentum需0–.95，clip需.01–5。');
    integer(c.warmup,0,20,'warmup');if(![1,2,4].includes(c.batchSize))throw Error('batchSize需为1、2或4。');return c;
  }
  function encode(text){if(typeof text!=='string')throw Error('输入需为文本。');const words=text.trim()?text.trim().split(/\s+/u):[];
    if(words.some(w=>!TOKENS.includes(w)||w==='<BOS>'||w==='<EOS>'))throw Error('正文仅允许以空白分隔的“我 喜欢 猫 狗”，边界由编码器加入。');
    if(words.length>30)throw Error('正文最多30个Token。');return [0,...words.map(w=>TOKENS.indexOf(w)),5];}
  function decode(ids){if(!Array.isArray(ids)||ids.some(i=>!Number.isInteger(i)||i<0||i>5))throw Error('Token ID无效。');return ids.map(i=>TOKENS[i]).join(' / ');}
  function detokenize(ids){decode(ids);if(ids.length<2||ids[0]!==0||ids.at(-1)!==5||ids.slice(1,-1).some(i=>i===0||i===5))throw Error('正文解码需完整且唯一的BOS/EOS边界。');return ids.slice(1,-1).map(i=>TOKENS[i]).join(' ');}
  const targets=docs=>docs.map(s=>s.slice(1));
  function alignment(seq){return seq.slice(0,-1).map((input,t)=>({t,input,target:seq[t+1],prefix:seq.slice(0,t+1),mask:seq.slice(0,-1).map((_,j)=>j<=t)}));}
  function measure(model,docs,ys=targets(docs),causal=true){
    if(!Array.isArray(docs)||!docs.length||ys.length!==docs.length)throw Error('评估数据为空或标签不匹配。');let sum=0,count=0;const rows=[];
    docs.forEach((s,b)=>{if(ys[b].length!==s.length-1)throw Error('标签形状不一致。');const f=C.forward(s.slice(0,-1),model,{causal});
      ys[b].forEach((y,t)=>{if(y===null)return;integer(y,0,5,'标签');const logits=f.logits[t],m=Math.max(...logits),nll=m+Math.log(logits.reduce((a,z)=>a+Math.exp(z-m),0))-logits[y];finite(nll,'NLL');
        sum+=nll;count++;rows.push({sample:b,position:t,input:s[t],target:y,nll,probability:f.probabilities[t][y],logits:logits.slice()});});});
    return {sum,count,loss:count?sum/count:null,ppl:count?Math.exp(sum/count):null,rows};
  }
  function shuffled(seed){const order=TRAIN.map((_,i)=>i);let rngState=seed;for(let i=order.length-1;i>0;i--){const r=P.nextRandom(rngState);rngState=r.state;const j=Math.floor(r.value*(i+1));[order[i],order[j]]=[order[j],order[i]];}return {order,rngState,cursor:0,epoch:0};}
  function initialSampler(c){return shuffled((c.seed^0x85ebca6b)>>>0);}
  function plan(state){let s=clone(state.sampler);if(s.cursor===TRAIN.length){const next=shuffled(s.rngState);s={...next,epoch:s.epoch+1};}
    const indices=s.order.slice(s.cursor,s.cursor+state.config.batchSize);s.cursor+=indices.length;return {indices,docs:indices.map(i=>TRAIN[i]),sampler:s};}
  function initial(input={}){const c=config(input);return {config:c,model:P.initialize(c.seed),optimizer:{kind:'momentum-sgd',velocity:Array(212).fill(0)},step:0,sampler:initialSampler(c)};}
  function update(state,docs,ys=targets(docs)){
    const g=P.gradients(state.model,docs,{targets:ys,reduction:'token'});if(!g.count)throw Error('没有有效监督Token。');
    const u=P.applyUpdate(state.model,g.gradient,state.optimizer.velocity,{...state.config,fit:'corpus'},state.step);
    if([...P.weights(u.model),...u.velocity].some(v=>Math.abs(v)>1000))throw Error('本步候选超出权重/动量绝对值≤1000的数值安全域，未提交。');
    const next={...clone(state),model:u.model,optimizer:{kind:'momentum-sgd',velocity:u.velocity},step:state.step+1};
    return {state:next,stats:{before:g.loss,targets:g.count,rate:u.rate,norm:u.norm,clipScale:u.clipScale,maxDelta:u.maxDelta},gradient:g.gradient};
  }
  function one(state){if(state.step>=LIMIT.modelSteps)throw Error('当前模型已达120步上限。');const batch=plan(state),r=update(state,batch.docs);r.state.sampler=batch.sampler;
    const train=measure(r.state.model,TRAIN),holdout=measure(r.state.model,HOLDOUT),after=measure(r.state.model,batch.docs);
    if(![train.ppl,holdout.ppl,after.ppl].every(Number.isFinite))throw Error('候选评估出现非有限PPL，本步未提交。');
    return {...r,stats:{...r.stats,step:r.state.step,indices:batch.indices,after:after.loss,train:train.loss,holdout:holdout.loss,monitorTargets:train.count+holdout.count+after.count}};
  }
  // JSON parser checks each raw number before rounding; duplicate keys are errors.
  function parseStrict(text){
    if(typeof text!=='string'||text.length>150000)throw Error('checkpoint需为不超过150KB的JSON文本。');let i=0;
    const ws=()=>{while(/[ \t\r\n]/.test(text[i]||'')&&i<text.length)i++;};
    function value(depth=0){if(depth>20)throw Error('JSON嵌套过深。');ws();const ch=text[i];
      if(ch==='"'){const start=i++;let escaped=false;while(i<text.length){const c=text[i++];if(!escaped&&c==='"')return JSON.parse(text.slice(start,i));if(!escaped&&c==='\\')escaped=true;else escaped=false;}throw Error('JSON字符串未结束。');}
      if(ch==='{'||ch==='['){i++;const isObj=ch==='{',out=isObj?Object.create(null):[],end=isObj?'}':']';ws();if(text[i]===end){i++;return out;}
        while(true){ws();if(isObj){if(text[i]!=='"')throw Error('JSON对象键无效。');const k=value(depth+1);if(Object.hasOwn(out,k))throw Error('JSON出现重复字段。');ws();if(text[i++]!==':')throw Error('JSON缺少冒号。');out[k]=value(depth+1);}else out.push(value(depth+1));ws();if(text[i]===end){i++;return out;}if(text[i++]!==',')throw Error('JSON分隔无效。');}}
      for(const [word,v]of [['true',true],['false',false],['null',null]])if(text.slice(i,i+word.length)===word){i+=word.length;return v;}
      const m=text.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);if(!m)throw Error('JSON值无效。');i+=m[0].length;return decimal(m[0],'JSON数值');
    }
    const out=value();ws();if(i!==text.length)throw Error('JSON尾部有多余内容。');return out;
  }
  function shape(x,ref,name){if(Array.isArray(ref)){if(!Array.isArray(x)||x.length!==ref.length)throw Error(name+'维度不匹配。');x.forEach((v,i)=>shape(v,ref[i],name));}
    else if(ref&&typeof ref==='object'){exactKeys(x,Object.keys(ref),name);Object.keys(ref).forEach(k=>shape(x[k],ref[k],name+'.'+k));}
    else if(typeof ref==='number')finite(x,name);else if(x!==ref)throw Error(name+'身份不匹配。');}
  function validate(state){exactKeys(state,['config','model','optimizer','step','sampler'],'训练状态');exactKeys(state.config,Object.keys(DEFAULT),'配置');config(state.config);shape(state.model,C.createModel(),'模型');
    const ref=C.createModel();for(const k of ['version','dModel','dFF','vocabSize','heads','maxSequenceLength','epsilon'])if(state.model[k]!==ref[k])throw Error('模型结构身份不匹配。');
    exactKeys(state.optimizer,['kind','velocity'],'优化器');if(state.optimizer.kind!=='momentum-sgd')throw Error('优化器身份不匹配。');shape(state.optimizer.velocity,Array(212).fill(0),'动量');integer(state.step,0,120,'step');
    if([...P.weights(state.model),...state.optimizer.velocity].some(v=>Math.abs(v)>1000))throw Error('checkpoint超出本项目权重/动量绝对值≤1000的数值安全域。');
    exactKeys(state.sampler,['order','rngState','cursor','epoch'],'采样器');let expected={config:state.config,sampler:initialSampler(state.config)};
    for(let j=0;j<state.step;j++)expected.sampler=plan(expected).sampler;if(!same(state.sampler,expected.sampler))throw Error('采样顺序/RNG/游标/epoch与step不一致。');
    if(state.step===0&&(!same(state.model,P.initialize(state.config.seed))||state.optimizer.velocity.some(v=>v!==0)))throw Error('step0须匹配独立初始化与零动量。');
    const a=measure(state.model,TRAIN),b=measure(state.model,HOLDOUT);if(!Number.isFinite(a.ppl)||!Number.isFinite(b.ppl))throw Error('checkpoint前向数值不安全。');return state;
  }
  function serialize(state){validate(state);return JSON.stringify({format:'p02-checkpoint-v1',identity:IDENTITY,configurationId:canonical(state.config),state},null,2);}
  function restore(text){const d=parseStrict(text);exactKeys(d,['format','identity','configurationId','state'],'checkpoint');if(d.format!=='p02-checkpoint-v1'||!same(d.identity,IDENTITY)||d.configurationId!==canonical(d.state?.config))throw Error('项目/数据/分词/配置身份不匹配。');validate(d.state);return clone(d.state);}
  function policy(logits,temperature=1,topK=0){finite(temperature,'温度');integer(topK,0,6,'Top-k');if(temperature<0||temperature>2)throw Error('温度需0–2。');
    const sorted=logits.map((z,id)=>({z:finite(z,'logit'),id})).sort((a,b)=>b.z-a.z||a.id-b.id);
    if(temperature===0){const p=Array(6).fill(0);p[sorted[0].id]=1;return p;}
    const keep=sorted.slice(0,topK||6),m=keep[0].z,es=keep.map(x=>Math.exp((x.z-m)/temperature)),sum=es.reduce((a,b)=>a+b,0),p=Array(6).fill(0);keep.forEach((x,i)=>p[x.id]=es[i]/sum);return p;
  }
  function generation(model,prompt=[0,1],options={}){
    const cfg={temperature:1,topK:3,seed:7,maxNew:6,...options};exactKeys(cfg,['temperature','topK','seed','maxNew'],'生成配置');integer(cfg.seed,0,4294967295,'生成seed');integer(cfg.maxNew,1,8,'maxNew');
    if(!Array.isArray(prompt)||!prompt.length||prompt[0]!==0||prompt.includes(5)||prompt.length+cfg.maxNew>32||prompt.some(i=>!Number.isInteger(i)||i<0||i>5))throw Error('提示需以BOS开始，不含EOS，总长度≤32。');
    policy(Array(6).fill(0),cfg.temperature,cfg.topK);let rng=cfg.seed,prefix=prompt.slice(),trace=[],forwardRows=0;
    for(let t=0;t<cfg.maxNew;t++){const f=C.forward(prefix,model),logits=f.logits.at(-1),p=policy(logits,cfg.temperature,cfg.topK);forwardRows+=prefix.length;
      let u=null,id=p.indexOf(1);if(cfg.temperature>0){const r=P.nextRandom(rng);rng=r.state;u=r.value;let cumulative=0;id=-1;for(let v=0;v<6;v++){cumulative+=p[v];if(u<cumulative){id=v;break;}}if(id<0)id=p.findLastIndex(x=>x>0);}
      trace.push({prefix:prefix.slice(),logits:logits.slice(),modelProbabilities:f.probabilities.at(-1),policy:p,u,id});prefix.push(id);if(id===5)break;
    }
    return {config:cfg,prompt:prompt.slice(),ids:prefix,trace,rngState:rng,forwardRows,stop:prefix.at(-1)===5?'EOS':'max_new_tokens'};
  }
  const taskTargets=docs=>docs.map(s=>s.slice(1).map((y,t)=>t>=s.length-3?y:null));
  function makeLoRA(model,clip=1){
    C.parameterCount(model);finite(clip,'LoRA clip');if(clip<.01||clip>5)throw Error('LoRA clip需.01–5。');
    return {format:'p02-task-lora-v1',target:'lmHead',orientation:'out,in',rank:1,alpha:1,baseModel:clone(model),baseWeightsId:canonical(P.weights(model)),
      A:[Array.from({length:4},(_,j)=>.2*Math.sin(j+2))],B:Array.from({length:6},()=>[0]),
      config:{rate:.02,momentum:0,warmup:0,clip},optimizer:{kind:'momentum-sgd',velocity:Array(10).fill(0)},step:0};
  }
  function validateLoRA(s){
    exactKeys(s,['format','target','orientation','rank','alpha','baseModel','baseWeightsId','A','B','config','optimizer','step'],'LoRA分支');
    if(s.format!=='p02-task-lora-v1'||s.target!=='lmHead'||s.orientation!=='out,in'||s.rank!==1||s.alpha!==1)throw Error('LoRA结构或方向不匹配。');
    C.parameterCount(s.baseModel);if(s.baseWeightsId!==canonical(P.weights(s.baseModel)))throw Error('LoRA冻结底座身份不一致。');
    shape(s.A,[Array(4).fill(0)],'A');shape(s.B,Array.from({length:6},()=>[0]),'B');
    exactKeys(s.config,['rate','momentum','warmup','clip'],'LoRA优化配置');if(s.config.rate!==.02||s.config.momentum!==0||s.config.warmup!==0||!Number.isFinite(s.config.clip)||s.config.clip<.01||s.config.clip>5)throw Error('LoRA优化条件无效。');
    exactKeys(s.optimizer,['kind','velocity'],'LoRA优化器');if(s.optimizer.kind!=='momentum-sgd')throw Error('LoRA优化器无效。');shape(s.optimizer.velocity,Array(10).fill(0),'LoRA动量');
    if([...s.A.flat(),...s.B.flat(),...s.optimizer.velocity].some(v=>Math.abs(v)>1000))throw Error('LoRA候选超出数值安全域。');integer(s.step,0,6,'LoRA step');return s;
  }
  // E.07 column convention: W0=lmHead^T (6x4), A(1x4), B(6x1).
  function effectiveLoRA(s){validateLoRA(s);const m=clone(s.baseModel),scale=s.alpha/s.rank;
    m.lmHead=m.lmHead.map((row,j)=>row.map((w,i)=>w+scale*s.B[i].reduce((sum,b,k)=>sum+b*s.A[k][j],0)));return m;
  }
  function loraGradients(s,docs=TASK,ys=taskTargets(docs)){
    const model=effectiveLoRA(s),g=P.gradients(model,docs,{targets:ys,reduction:'token'});if(!g.count)throw Error('LoRA没有有效监督Token。');
    const G=Array.from({length:6},()=>Array(4).fill(0));P.paths.forEach((p,i)=>{if(p[0]==='lmHead')G[p[2]][p[1]]=g.gradient[i];});
    const scale=s.alpha/s.rank,dA=s.A.map((row,k)=>row.map((_,j)=>scale*s.B.reduce((sum,b,i)=>sum+b[k]*G[i][j],0))),
      dB=s.B.map((row,i)=>row.map((_,k)=>scale*s.A[k].reduce((sum,a,j)=>sum+G[i][j]*a,0)));
    if([...dA.flat(),...dB.flat()].some(v=>!Number.isFinite(v)))throw Error('LoRA梯度非有限。');return {loss:g.loss,count:g.count,dA,dB,G};
  }
  function loraStep(s,docs=TASK,ys=taskTargets(docs)){
    validateLoRA(s);if(s.step>=6)throw Error('任务LoRA分支已完成6步。');const g=loraGradients(s,docs,ys),flat=[...g.dA.flat(),...g.dB.flat()],clipped=P.clipGradient(flat,s.config.clip),
      next=clone(s),v=s.optimizer.velocity.map((old,i)=>s.config.momentum*old+clipped.gradient[i]);let index=0;
    next.A=s.A.map(row=>row.map(w=>w-s.config.rate*v[index++]));next.B=s.B.map(row=>row.map(w=>w-s.config.rate*v[index++]));next.optimizer.velocity=v;next.step++;
    validateLoRA(next);const effective=effectiveLoRA(next),check=measure(effective,docs,ys);if(!Number.isFinite(check.ppl))throw Error('LoRA候选前向非有限，未提交。');
    return {state:next,stats:{step:next.step,before:g.loss,after:check.loss,targets:g.count,rate:s.config.rate,norm:clipped.norm,clipScale:clipped.scale,dANorm:Math.hypot(...g.dA.flat()),dBNorm:Math.hypot(...g.dB.flat())},gradient:g};
  }
  function controller(input={}){
    let state=initial(input),history=[],last={},events=[];
    const ledger={gradientAttempts:0,mainUpdates:0,probeUpdates:0,trainingTargets:0,monitorTargets:0,newTokens:0,generationForwardRows:0,holdoutViews:0,imports:0};
    function available(n){integer(n,1,60,'请求步数');if(ledger.gradientAttempts+n>240)throw Error('本页面会话累计240次梯度更新预算不足；恢复与重置不会返还。');}
    function charged(s,docs,ys){ledger.gradientAttempts++;ledger.probeUpdates++;ledger.trainingTargets+=(ys||targets(docs)).flat().filter(y=>y!==null).length;return update(s,docs,ys);}
    function chargedLoRA(s,docs,ys){ledger.gradientAttempts++;ledger.probeUpdates++;ledger.trainingTargets+=ys.flat().filter(y=>y!==null).length;return loraStep(s,docs,ys);}
    function metrics(){const train=measure(state.model,TRAIN),holdout=measure(state.model,HOLDOUT);ledger.monitorTargets+=train.count+holdout.count;ledger.holdoutViews++;return {step:state.step,train,holdout,bigram:P.bigramScore(TRAIN,HOLDOUT,.5)};}
    function reset(c=DEFAULT){const next=initial(c);state=next;history=[];last={};events.push({action:'initialize',seed:next.config.seed,spent:ledger.gradientAttempts});return clone(state);}
    function advance(n=1){available(n);if(state.step+n>120)throw Error('请求超出当前模型120步上限，整批未开始。');const result=[];
      for(let i=0;i<n;i++){const b=plan(state);ledger.gradientAttempts++;ledger.trainingTargets+=b.docs.reduce((a,s)=>a+s.length-1,0);const r=one(state);state=r.state;ledger.mainUpdates++;ledger.monitorTargets+=r.stats.monitorTargets;ledger.holdoutViews++;history.push(r.stats);result.push(r.stats);last={};}
      events.push({action:'train',steps:n,to:state.step,spent:ledger.gradientAttempts});return clone(result);}
    function load(text){const next=restore(text);state=next;history=[];last={};ledger.imports++;events.push({action:'restore',to:state.step,spent:ledger.gradientAttempts});return clone(state);}
    function compare(){available(4);if(state.step>=120)throw Error('当前模型已无下一步。');const saved=serialize(state),batch=plan(state);
      function next(s){const b=plan(s),r=charged(s,b.docs);r.state.sampler=b.sampler;return r;}
      const continuous=next(clone(state)),resumed=next(restore(saved)),zero=clone(state);zero.optimizer.velocity.fill(0);const noMomentum=next(zero),fresh=initial(state.config);fresh.model=clone(state.model);const weightsOnly=next(fresh);
      const w=P.weights(continuous.state.model),delta=s=>Math.max(...P.weights(s.model).map((v,i)=>Math.abs(v-w[i])));
      last.resume={fromStep:state.step,indices:batch.indices,rate:continuous.stats.rate,weightsOnlyRate:weightsOnly.stats.rate,fullStateEqual:same(continuous.state,resumed.state),restoredMaxError:delta(resumed.state),resetMomentumMaxError:delta(noMomentum.state),weightsOnlyMaxError:delta(weightsOnly.state),weightsOnlyIndices:plan(fresh).indices,proof:'in-memory JSON roundtrip; same JS implementation; no disk/process proof'};
      events.push({action:'compare-resume',from:state.step,cost:4});return clone(last.resume);}
    function diagnose(){available(2);const docs=plan(state).docs,wrong=docs.map(s=>s.slice(0,-1).map((_,t)=>s[t+2]??null));
      const correct=measure(state.model,docs),shiftBefore=measure(state.model,docs,wrong),shifted=charged(clone(state),docs,wrong),polluted=charged(clone(state),HOLDOUT);
      last.diagnostic={fromStep:state.step,correct:correct.loss,correctCount:correct.count,doubleShift:shiftBefore.loss,doubleShiftCount:shiftBefore.count,doubleShiftAfter:measure(shifted.state.model,docs,wrong).loss,
        futureVisible:measure(state.model,docs,targets(docs),false).loss,pollutedHoldout:measure(polluted.state.model,HOLDOUT).loss,cleanHoldout:measure(state.model,HOLDOUT).loss,
        validBaseline:P.bigramScore(TRAIN,HOLDOUT,.5).loss,pollutedBaseline:P.bigramScore([...TRAIN,...HOLDOUT],HOLDOUT,.5).loss};
      events.push({action:'diagnose',from:state.step,cost:2});return clone(last.diagnostic);}
    function task(){available(12);if(ledger.newTokens+12>240)throw Error('任务分支最多需12个新Token，会话生成预算不足。');const ys=taskTargets(TASK),ty=taskTargets(TASK_HOLDOUT),before={task:measure(state.model,TASK_HOLDOUT,ty).loss,old:measure(state.model,HOLDOUT).loss},results=[];
      const baseWeightsId=canonical(P.weights(state.model));
      for(const scope of ['full','lora']){let s=scope==='full'?initial({...state.config,rate:.02,momentum:0,warmup:0}):makeLoRA(state.model,state.config.clip);if(scope==='full')s.model=clone(state.model);
        const start=scope==='full'?s.model:effectiveLoRA(s),initialEvaluation={task:measure(start,TASK_HOLDOUT,ty).loss,old:measure(start,HOLDOUT).loss,train:measure(start,TASK,ys).loss},history=[];
        for(let i=0;i<6;i++){const r=scope==='full'?charged(s,TASK,ys):chargedLoRA(s,TASK,ys);s=r.state;history.push(r.stats);}
        const model=scope==='full'?s.model:effectiveLoRA(s),generations=TASK_HOLDOUT.map(seq=>{const prompt=seq.slice(0,-2),expected=seq.slice(-2),r=generation(model,prompt,{temperature:0,topK:0,seed:0,maxNew:3}),actual=r.ids.slice(prompt.length);ledger.newTokens+=r.trace.length;ledger.generationForwardRows+=r.forwardRows;return {...r,expected,actual,exactMatch:same(actual,expected)};});
        results.push({scope,parameters:scope==='full'?212:10,steps:6,baseWeightsId,initialEvaluation,config:clone(s.config),optimizer:clone(s.optimizer),history,
          task:measure(model,TASK_HOLDOUT,ty).loss,old:measure(model,HOLDOUT).loss,weights:P.weights(model),adapterState:scope==='lora'?clone(s):null,generations,exactMatches:generations.filter(g=>g.exactMatch).length});}
      last.task={fromStep:state.step,taskTrain:TASK,taskHoldout:TASK_HOLDOUT,targets:ys,before,recipe:{...TASK_RECIPE,clip:state.config.clip},baseWeightsId,results,rule:'same base and response-only task; full 212 vs true rank1 LoRA 10; 6 full-batch updates each; eta=.02, momentum=0, no warmup, same global norm clip in each parameter space'};
      events.push({action:'task-compare',from:state.step,cost:12});return clone(last.task);}
    function generate(prompt,opts){const max=opts?.maxNew??6;integer(max,1,8,'maxNew');if(ledger.newTokens+max>240)throw Error('会话新Token预算不足，按请求最大值预检。');const r=generation(state.model,prompt,opts);ledger.newTokens+=r.trace.length;ledger.generationForwardRows+=r.forwardRows;last.generation={step:state.step,...r};return clone(last.generation);}
    function report(){return {format:'p02-report-v1',identity:clone(IDENTITY),checkpoint:JSON.parse(serialize(state)),ledger:clone(ledger),limits:clone(LIMIT),history:clone(history),events:clone(events),observations:clone(last),current:{train:measure(state.model,TRAIN),holdout:measure(state.model,HOLDOUT),bigram:P.bigramScore(TRAIN,HOLDOUT,.5)},boundary:'monitorTargets and holdoutViews cover main update checks and metrics() only; latest observation per kind until train/reset/load; public observed holdout, not blind test; logical cost, not time/FLOPs/RAM; memory only until user exports'};}
    return {state:()=>clone(state),ledger:()=>clone(ledger),history:()=>clone(history),advance,reset,load,metrics,compare,diagnose,task,generate,save:()=>serialize(state),report};
  }
  return {TOKENS,TRAIN,HOLDOUT,TASK,TASK_HOLDOUT,TASK_RECIPE,DEFAULT,LIMIT,IDENTITY,clone,canonical,config,decimal,encode,decode,detokenize,alignment,measure,initial,plan,one,parseStrict,validate,serialize,restore,policy,generation,taskTargets,makeLoRA,validateLoRA,effectiveLoRA,loraGradients,loraStep,controller};
});
