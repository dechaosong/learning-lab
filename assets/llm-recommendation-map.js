(function(root){
'use strict';
const CASES=Object.freeze([
 {id:'baseline',usesModel:'no',generatesId:'no',role:'传统召回/排序',scenario:'只用本店行为日志训练协同过滤向量，在固定目录中算相似度并查表返回物品。没有任何预训练文本编码器或语言模型。',flow:['行为日志','协同过滤向量','近邻打分','目录查表'],updates:'离线训练更新推荐向量；本次查询只读取固定参数。',evidence:['架构明确没有预训练语言模型。','物品来自向量匹配与查表，没有预测物品编码序列。']},
 {id:'feature',usesModel:'yes',generatesId:'no',role:'离线特征增强',scenario:'冻结预训练语言模型，离线从有来源的物品描述抽取主题与适读场景；人工核查后交给普通排序模型。本次请求不在线调用语言模型，也不预测物品编码。',flow:['描述与来源','离线语言特征','普通排序器','候选列表'],updates:'补充描述会更新特征缓存；下游排序模型可离线训练，冻结的语言模型参数不变。',evidence:['离线也使用了预训练语言模型，不等于每次在线调用。','输出特征交给排序器，物品不是通过编码序列预测找回。']},
 {id:'representation',usesModel:'yes',generatesId:'no',role:'表示增强/向量召回',scenario:'用冻结的预训练文本编码器把物品描述变成向量，再用请求向量执行近邻搜索。不运行自回归物品编码预测器。',flow:['物品与请求文本','预训练文本编码器','向量相似度','索引中取候选'],updates:'目录文本变化后需重新编码/更新索引；本情境不微调编码器。',evidence:['预训练文本编码器也属于本题所说的预训练语言模型。','检索通过向量匹配完成，未把物品编码序列作为预测目标。']},
 {id:'rerank',usesModel:'yes',generatesId:'no',role:'候选重排',scenario:'上游先提供五个候选。冻结的预训练语言模型逐项读取历史与候选描述，输出经校验的标量评分；普通排序代码按这些分数重排。它不产生候选池外的物品，也不预测ID序列。',flow:['上游五候选','语言模型逐项评分','校验/排序','候选内列表'],updates:'改变历史或提示会改变上下文与打分，当前情境没有参数训练。',evidence:['评分器使用预训练语言模型，即使其参数冻结。','此处生成的是候选评分，不是用于召回物品的编码序列。']},
 {id:'dialogue',usesModel:'yes',generatesId:'no',role:'对话推荐/工具编排',scenario:'预训练对话模型先澄清厚度与主题，再调用目录/推荐工具。最终物品ID只来自工具真实回执，语言模型组织有引用的解释，不自由生成物品编码。',flow:['用户对话','澄清/工具建议','目录工具实际执行','有引用的解释'],updates:'多轮改变用户需求与任务状态；模型权重没有因此自动更新。',evidence:['对话接口使用了预训练语言模型。','物品标识来自工具查表，语言生成解释不等同于编码检索。']},
 {id:'scratch',usesModel:'no',generatesId:'yes',role:'从零训练的生成式检索',scenario:'目录ID完全由人工分配。一个随机初始化、只用本店行为序列训练的解码器，逐位预测下一物品编码，再查表还原。整个情境没有预训练语言模型或文本编码器。',flow:['历史人工ID','从零训练的序列模型','预测下一编码','目录还原物品'],updates:'离线更新ID序列模型参数；人工编码与目录映射需单独维护。',evidence:['题目明确排除了预训练语言模型与文本编码器。','检索目标是下一物品编码序列，属于本章定义的生成式检索。']},
 {id:'adapted',usesModel:'yes',generatesId:'yes',role:'语言模型适配后的生成式检索',scenario:'为目录建立固定物品编码与词表，将预训练语言模型适配为编码序列预测器；输入用户历史，按条件分布逐位预测下一物品编码，再核对目录映射。',flow:['历史/目录编码','适配预训练语言模型','预测物品编码','核对目录映射'],updates:'离线适配会更新指定模型或适配器参数；在线推理时读取固定版本。',evidence:['核心预测器由预训练语言模型适配而来。','输出目标是物品编码序列，因此两条判断都成立。']}
].map(c=>Object.freeze({...c,flow:Object.freeze(c.flow),evidence:Object.freeze(c.evidence)})));
function classifyScenario(id,usesModel,generatesId){const c=CASES.find(c=>c.id===id);if(!c)throw Error('未知的方法情境');if(!['','yes','no'].includes(usesModel)||!['','yes','no'].includes(generatesId))throw Error('判断须从公开选项中选择');const complete=usesModel!==''&&generatesId!=='',checks=[usesModel===c.usesModel,generatesId===c.generatesId];return {complete,correct:complete&&checks.every(Boolean),checks,scenario:c};}
const api={CASES,classifyScenario};root.LLMRecMap=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
const Core=root.LLMRecCore,$=id=>document.getElementById(id);if(!$('lmQuery'))return;if(!Core)throw Error('缺少本章计算核心');
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);return x;},fmt=x=>x===null?'未定义':Number(x.toFixed(6)).toString(),code=x=>x&&x.length?x.join('/'):'∅';let state={stage:0,result:null,catalog:null};
function table(id,headers,rows){const t=el('table');t.className='matrix-table';const h=el('thead'),tr=el('tr');headers.forEach(v=>{const th=el('th',v);th.setAttribute('scope','col');tr.append(th);});h.append(tr);const b=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));b.append(tr);});t.append(h,b);$(id).replaceChildren(t);}
function feedback(id,message,correct){const out=$(id);out.textContent=message;out.classList.toggle('correct',correct===true);out.classList.toggle('incorrect',correct===false);}
function clearCase(){feedback('lmCaseFeedback','',null);$('lmCaseFlow').hidden=true;$('lmCaseFlow').replaceChildren();}
function setCase(resetAnswers=true){const c=CASES.find(c=>c.id===$('lmCase').value);$('lmScenario').textContent=c.scenario;if(resetAnswers){$('lmUsesModel').value='';$('lmGeneratesId').value='';}clearCase();}
function axes(c){
 const grid=el('div');
 grid.className='table-scroll';
 grid.tabIndex=0;
 const table=el('table');
 table.className='matrix-table';
 const head=el('tr');
 for(const label of ['预训练语言模型 ↓','不预测编码','预测编码'])head.append(el('th',label));
 table.append(head);
 for(const model of ['no','yes']){
  const row=el('tr');
  row.append(el('th',model==='yes'?'使用':'未使用'));
  for(const generation of ['no','yes']){
   const cell=el('td');
   const active=c.usesModel===model&&c.generatesId===generation;
   const examples=CASES.filter(x=>x.usesModel===model&&x.generatesId===generation);
   cell.append(el(active?'mark':'span',(active?'✓ ':'')+examples.map(x=>x.role).join('、')));
   row.append(cell);
  }
  table.append(row);
 }
 grid.append(table);
 return grid;
}
function revealCase(c){const flow=el('div');flow.className='lm-flow';c.flow.forEach((step,i)=>{if(i)flow.append(el('span','→'));const box=el('div');box.append(el('b',step));flow.append(box);});const labels=el('p');labels.className='lm-contract';labels.textContent='职责：'+c.role+' · 使用预训练语言模型：'+(c.usesModel==='yes'?'是':'否')+' · 编码序列检索：'+(c.generatesId==='yes'?'是':'否');$('lmCaseFlow').replaceChildren(flow,axes(c),labels,el('p',c.updates));$('lmCaseFlow').hidden=false;}
$('lmCase').addEventListener('change',()=>setCase());['lmUsesModel','lmGeneratesId'].forEach(id=>$(id).addEventListener('change',clearCase));$('lmCaseCheck').addEventListener('click',()=>{const r=classifyScenario($('lmCase').value,$('lmUsesModel').value,$('lmGeneratesId').value);if(!r.complete){feedback('lmCaseFeedback','先完成两条判断，再核对证据。',false);return;}feedback('lmCaseFeedback',r.checks.map((ok,i)=>(ok?'✓ ':'✕ ')+['预训练语言模型：','编码检索目标：'][i]+r.scenario.evidence[i]).join(' '),r.correct);revealCase(r.scenario);});$('lmCaseReveal').addEventListener('click',()=>revealCase(CASES.find(c=>c.id===$('lmCase').value)));$('lmCaseReset').addEventListener('click',()=>{$('lmCase').value='baseline';setCase();});
function read(){return {query:$('lmQuery').value,alpha:$('lmAlpha').value,temperature:$('lmTemperature').value,pool:$('lmPool').value,beamWidth:$('lmBeam').value};}
function invalidate(message){state.stage=0;state.result=null;for(let i=1;i<=5;i++)$('lmPanel'+i).hidden=true;$('lmStage').textContent=message||'0/5 · 先核对输入，再追踪分数与编码。';$('lmError').textContent='';feedback('lmCodeFeedback','',null);}
function drawBars(rows){$('lmScoreBars').replaceChildren();rows.forEach(r=>{const row=el('div');row.className='lm-bar-row';const label=el('span',r.id),track=el('div'),bar=el('i');track.className='lm-bar-track';bar.style.width=100*r.p+'%';track.append(bar);row.append(label,track,el('b',(100*r.p).toFixed(1)+'%'));$('lmScoreBars').append(row);});}
function temperatureRows(r){
 const strip=el('div');
 strip.className='cards';
 for(const temperature of [.1,.35,2]){
  const trial=Core.analyze({...r.config,temperature},state.catalog||Core.ITEMS);
  const zero=trial.treeNodes[0].children.find(edge=>edge.token==='0')?.mass??0;
  const count=trial.rows.filter(item=>item.code[0]==='0').length;
  const card=el('div');
  card.className='card';
  const bar=el('div');
  bar.className='lm-bar-track';
  bar.style.backgroundColor='#b5dcd4';
  const fill=el('i');
  fill.style.width=(zero*100)+'%';
  bar.append(fill);
  card.append(el('b','T = '+temperature),bar,
   el('p','前缀 0 · '+count+' 叶 · '+zero.toFixed(3)+'，前缀 1 · '+(trial.rows.length-count)+' 叶 · '+(1-zero).toFixed(3)),
   el('p','贪心 '+trial.greedy.itemId+'，宽度 '+trial.beam.width+' 保留 '+
    trial.beam.steps[0].retained.map(x=>code(x.prefix)).join('、')+' → '+trial.beam.winner.itemId+'，全局最高 '+trial.globalWinner.itemId));
  strip.append(card);
 }
 return strip;
}
function graph(r){const holder=$('lmTree');holder.replaceChildren();if(!r.rows.length){holder.append(el('p','当前池为空：没有有效分支，概率与物品均未定义。'));return;}const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 660 350');svg.setAttribute('role','img');svg.setAttribute('aria-label','同一叶子分布构造的前缀树，蓝实线为贪心，绿虚线为当前beam结果');
 const add=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,String(v)));if(text!==undefined)e.textContent=text;svg.append(e);return e;};
 const leafX=new Map(r.rows.map((row,i)=>[row.id,660*(i+1)/(r.rows.length+1)])),groups=r.treeNodes.filter(n=>n.prefix.length===1),groupX=new Map(groups.map(g=>{const rows=r.rows.filter(row=>row.code[0]===g.prefix[0]);return [g.prefix[0],rows.reduce((s,row)=>s+leafX.get(row.id),0)/rows.length];}));
 const onPath=(prefix,chosen)=>chosen&&prefix.every((x,i)=>x===chosen[i]);
 function edge(x1,y1,x2,y2,prefix){add('line',{x1,y1,x2,y2,stroke:'#c5d2e6','stroke-width':1.5});if(onPath(prefix,r.greedy.code))add('line',{x1,y1,x2,y2,stroke:'#3866d9','stroke-width':3});if(state.stage>=5&&onPath(prefix,r.beam.winner&&r.beam.winner.code))add('line',{x1,y1,x2,y2,stroke:'#188778','stroke-width':2.5,'stroke-dasharray':'7 5'});}
 groups.forEach(g=>{const x=groupX.get(g.prefix[0]);edge(330,62,x,133,g.prefix);add('text',{x:(330+x)/2,y:94,'text-anchor':'middle',fill:'#65788c'},fmt(g.mass));if(state.stage>=4){r.rows.filter(row=>row.code[0]===g.prefix[0]).forEach(row=>{const leaf=r.treeNodes.find(n=>n.itemId===row.id),option=g.children.find(c=>c.itemId===row.id),lx=leafX.get(row.id);edge(x,179,lx,259,row.code);add('rect',{x:lx-43,y:224,width:86,height:20,rx:3,fill:'#fff'});add('text',{x:lx,y:239,'text-anchor':'middle',fill:'#65788c'},fmt(option.conditional));add('rect',{x:lx-47,y:259,width:94,height:61,rx:8,fill:'#fff',stroke:'#c5d2e6'});add('text',{x:lx,y:281,'text-anchor':'middle',fill:'#23364b'},row.id+' · '+code(row.code));add('text',{x:lx,y:304,'text-anchor':'middle',fill:'#65788c'},'p='+fmt(leaf.mass));});}add('rect',{x:x-75,y:133,width:150,height:46,rx:8,fill:'#edf2ff',stroke:'#b7c7e8'});add('text',{x,y:153,'text-anchor':'middle',fill:'#23364b'},'前缀 '+g.prefix[0]);add('text',{x,y:170,'text-anchor':'middle',fill:'#65788c'},'P='+fmt(g.mass));});
 add('rect',{x:250,y:18,width:160,height:44,rx:8,fill:'#edf2f8',stroke:'#b7c7e8'});add('text',{x:330,y:45,'text-anchor':'middle',fill:'#23364b'},'合格候选 · 总质量 1');holder.append(svg,el('h4','当前实验 · '+(r.config.query==='science'?'科普':'故事')+'，α = '+r.config.alpha+'，候选 '+r.rows.map(x=>x.id).join(' / ')),temperatureRows(r));holder.append(el('p','蓝实线：逐位贪心；绿虚线：当前束搜索（beam）最终路径（第 5 步显示）。边上标注条件概率，节点内标注联合概率质量。'));
}
function render(){const r=state.result;if(!r)return;for(let i=1;i<=5;i++)$('lmPanel'+i).hidden=i>state.stage;$('lmNext').disabled=state.stage>=5;const q=Core.QUERIES[r.config.query];$('lmInputNote').textContent='请求 q=['+q.join(',')+']；α='+fmt(r.config.alpha)+'；T='+fmt(r.config.temperature)+'；当前 '+r.rows.length+' 个合格物品。';table('lmInputs',['物品 / 编码','语义特征 x','行为分 b','q·x','α(q·x)','(1−α)b','融合分 s'],r.rows.map(row=>[row.id+' '+row.title+' / '+code(row.code),'['+row.x.join(',')+']',fmt(row.b),fmt(row.semantic),fmt(r.config.alpha*row.semantic),fmt((1-r.config.alpha)*row.b),fmt(row.score)]));
 drawBars(r.rows);table('lmScores',['物品','s/T','完整叶子概率 p'],r.rows.map(row=>[row.id,fmt(row.score/r.config.temperature),fmt(row.p)]));$('lmRanking').textContent=r.rows.length?'行为分排序：'+r.rankings.behavior.join(' → ')+'；语义分排序：'+r.rankings.semantic.join(' → ')+'；融合分排序：'+r.rankings.fused.join(' → ')+'。分数保留 12 位小数比较，同分按 ID 字母升序。':'当前无合格候选，没有可计算的分布或推荐结果。';
 if(state.stage>=3){graph(r);const rootNode=r.treeNodes[0];table('lmRootTable',['首位编码','包含的当前物品','联合概率质量','条件概率','贪心是否选中'],rootNode.children.map(edge=>[edge.token,r.rows.filter(row=>row.code[0]===edge.token).map(row=>row.id).join(', '),fmt(edge.mass),fmt(edge.conditional),r.greedy.steps[0].selected.token===edge.token?'是':'否']));}
 if(state.stage>=4){table('lmGreedySteps',['步','已有前缀','本步可选条件概率','选中前缀','子树联合概率'],r.greedy.steps.map(s=>[s.depth,code(s.prefix),s.options.map(o=>o.token+': '+fmt(o.conditional)).join('；'),code(s.selected.prefix),fmt(s.selected.mass)]));$('lmGreedyResult').textContent=r.greedy.itemId?'贪心路径 '+code(r.greedy.code)+' → '+r.greedy.itemId+'；条件概率连乘 '+r.greedy.steps.map(s=>fmt(s.selected.conditional)).join(' × ')+' = '+fmt(r.greedy.prob)+'。':'没有可解码的物品。';}
 if(state.stage>=5){table('lmBeamSteps',['深度','扩展前缀 / 联合概率','保留前缀 / 联合概率'],r.beam.steps.map(s=>[s.depth,s.candidates.map(c=>code(c.prefix)+': '+fmt(c.prob)).join('；'),s.retained.map(c=>code(c.prefix)+': '+fmt(c.prob)).join('；')]));$('lmCompare').textContent=r.globalWinner?'贪心：'+r.greedy.itemId+'（'+fmt(r.greedy.prob)+'）；beam width='+r.beam.width+'：'+r.beam.winner.itemId+'（'+fmt(r.beam.winner.prob)+'）；完整叶子对照：'+r.globalWinner.itemId+'（'+fmt(r.globalWinner.prob)+'）。这是同一概率分布下的搜索策略对比。':'当前候选池为空，无候选、无路径概率、无物品输出。';$('lmCost').textContent='本实验先计算了 '+r.rows.length+' 个物品分数；解码阶段额外查看前缀边：贪心 '+r.greedy.expandedEdges+' 条，当前束搜索 '+r.beam.expandedEdges+' 条。搜索按前缀联合概率（精确到 12 位小数）比较，同分按 ID 或编码升序；这里统计的是搜索边数，不是实测延迟。';}
 $('lmStage').textContent=state.stage+'/5 · '+['','核对输入与融合','完整物品分布','第一位分支','第二位与查表','束搜索与完整叶子对照'][state.stage];}
function execute(full){try{const next=full?5:Math.min(state.stage+1,5),r=Core.analyze(read(),state.catalog||Core.ITEMS);state.result=r;state.stage=next;$('lmError').textContent='';render();}catch(e){invalidate('计算未完成；请修正输入或恢复默认目录。');$('lmError').textContent=e.message;$('lmNext').disabled=false;}}
function reset(run=false){Object.entries({lmQuery:'science',lmAlpha:'0.5',lmTemperature:'0.35',lmPool:'all',lmBeam:'1',lmCode:'1/0'}).forEach(([id,value])=>$(id).value=value);state.catalog=null;invalidate();$('lmNext').disabled=false;if(run)execute(true);}
['lmQuery','lmAlpha','lmTemperature','lmPool','lmBeam'].forEach(id=>$(id).addEventListener(id==='lmAlpha'||id==='lmTemperature'?'input':'change',()=>{invalidate('设置已改变，旧结果已隐藏；请重新计算。');$('lmNext').disabled=false;}));$('lmNext').addEventListener('click',()=>execute(false));$('lmRun').addEventListener('click',()=>execute(true));$('lmReset').addEventListener('click',()=>reset());$('lmFailure').addEventListener('click',()=>reset(true));$('lmCollision').addEventListener('click',()=>{state.catalog=Core.ITEMS.map(row=>({...row,x:[...row.x],code:[...row.code]}));state.catalog.find(row=>row.id==='E').code=['1','0'];invalidate('已注入 E 与 C 编码相同的故障；重新运行应拒绝这份目录。');$('lmNext').disabled=false;});
function check(){if(!state.result){feedback('lmCodeFeedback','先完整运行当前设置，再核验同一候选池的编码。',false);return;}try{const r=Core.checkCode(state.result.rows,$('lmCode').value,state.catalog||Core.ITEMS);feedback('lmCodeFeedback',r.message+(r.valid?' 这里只证明目录/候选有效性，未证明推荐质量。':''),r.valid);}catch(e){feedback('lmCodeFeedback',e.message,false);}}
$('lmCode').addEventListener('input',()=>feedback('lmCodeFeedback','',null));$('lmCodeCheck').addEventListener('click',check);$('lmInvalidCode').addEventListener('click',()=>{$('lmCode').value='0/9';check();});setCase();reset();
})(typeof globalThis!=='undefined'?globalThis:this);
