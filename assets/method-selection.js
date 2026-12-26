(function (root) {
  'use strict';
  // Deterministic planning checks. No model, training, retrieval or scoring is run.
  const METHODS = {
    prompt: {name:'Prompt', context:'任务指令、少量示范与术语表', parameters:'本次推理不更新参数', external:'应用保存提示版本', data:'代表性任务、清晰指令、少量经核对示例', risk:'上下文截断、示例偏差或指令冲突', evaluation:'固定提示与解码，检查任务正确性和长度敏感性'},
    rag: {name:'RAG', context:'查询相关的检索片段、版本与来源', parameters:'此候选不训练检索器或生成器，参数保持不变', external:'有权限过滤的文档库、切块和检索索引', data:'可检索文档、更新时间、来源与访问权限', risk:'漏召回、旧版本、冲突证据、错误引用或恶意文档指令', evaluation:'分别测召回、证据支持、引用匹配；用人工正确证据定位失败'},
    cpt: {name:'CPT', context:'推理时仍需要任务输入；训练语料不会自动附在上下文', parameters:'继续语言建模训练，更新模型参数或适配器', external:'语料与训练检查点版本库', data:'可使用、去重且有代表性的领域原始语料', risk:'领域偏置、通用能力或指令遵循退化、记忆敏感文本', evaluation:'在固定分词标准下看领域验证损失，同时测领域任务与能力保持'},
    sft: {name:'SFT', context:'推理指令、聊天模板；可同时接入检索证据', parameters:'按输入—目标输出示范更新模型参数或适配器', external:'示范数据、模板与训练检查点版本库', data:'正确且一致的任务示范，包含拒答、缺信息和失败边界', risk:'示范错误被学习、模板过拟合、事实过时、其他任务退化', evaluation:'在未见任务样本上分开测格式、内容正确性和能力保持'},
    tool: {name:'外部验证器', context:'结构化调用输入及经检查的执行结果', parameters:'执行程序本身不更新模型参数', external:'计算程序、Schema 校验与调用日志', data:'明确业务规则、合法输入域和验证器测试用例', risk:'参数绑定错误、实现错误、验证范围不完整', evaluation:'先测试验证器，再测工具调用、异常处理和端到端正确性'}
  };
  const CASES = {
    combined: {name:'更新公告 + JSON 客服', task:'根据最新设备保修公告，返回含 answer、source、version 的 JSON；证据不足时明确未知。', needs:{fresh:true,format:true,domain:false,arithmetic:false}, resources:{baseline:false,docs:true,provenance:true,corpus:false,demos:true,validation:true,retention:false}, methods:['prompt','rag'], baseline:'同一底座 + 固定提示 + 手工附上正确公告；另记不附公告的原始基线。固定模板、解码、样本和预算。', hypothesis:'若最新证据可召回，RAG 应减少旧政策回答；若仍稳定出现格式错误，再比较加入 SFT。若证据已正确而内容仍错，这一预期不成立。', validation:'按公告版本/时间留出问题；包含无答案、旧公告、互相冲突公告。分别检查召回、引用、JSON 与内容正确性。', retention:'复用通用问答、拒答、未训练语言和长输入检查集；预先规定可接受退化范围。'},
    domain: {name:'陌生领域术语', task:'阅读维修记录中的大量稳定专业缩写，抽取故障原因；先判断是术语知识不足还是任务定义含糊。', needs:{fresh:false,format:false,domain:true,arithmetic:false}, resources:{baseline:false,docs:true,provenance:true,corpus:true,demos:false,validation:true,retention:false}, methods:['prompt','cpt'], baseline:'同一底座，比较无术语表与带正确术语表的固定提示；记录仍失败的术语和语境。', hypothesis:'若失败来自广泛领域分布差异，CPT 后未见维修文本的理解应改善；若术语表已经足够或只降损失不改任务，暂不增加训练。', validation:'按设备/文档族隔离，留出新缩写组合和多义缩写；同时测领域损失与抽取正确性。', retention:'对照通用阅读、其他领域、指令遵循和敏感信息复述，预设退化容忍范围。'},
    fresh: {name:'经常变化的知识', task:'回答今天生效的展馆开放时间，并给出有版本的来源。', needs:{fresh:true,format:false,domain:false,arithmetic:false}, resources:{baseline:false,docs:true,provenance:true,corpus:false,demos:false,validation:true,retention:false}, methods:['prompt','rag'], baseline:'固定底座和提示，先测不提供资料，再测人工提供当日正确公告。', hypothesis:'若问题主要是缺少最新信息，引入最新可核验公告应减少过期回答；若人工正确证据仍无法被使用，要先排查理解。', validation:'按日期留出，包含临时闭馆、不同分馆同名公告、无公告和冲突公告；检查时间与引用。', retention:'检查原有普通问答、拒答和文档中的恶意指令；保持同一生成预算。'},
    format: {name:'稳定的输出格式', task:'把用户反馈转成固定字段 JSON；缺少的信息填 null，禁止编造。', needs:{fresh:false,format:true,domain:false,arithmetic:false}, resources:{baseline:false,docs:false,provenance:false,corpus:false,demos:true,validation:true,retention:false}, methods:['prompt','sft'], baseline:'固定底座 + Schema 指令 + 少量示例；另比较约束解码/程序校验。记录格式和语义各自的错误。', hypothesis:'若提示与约束仍留下稳定的行为错误，SFT 应减少未见反馈的格式/缺信息错误；只有训练样本改善不支持泛化。', validation:'按用户/话题留出，测试空字段、未知类别、长反馈、分布外表达；Schema 合法和事实正确分开。', retention:'比较摘要、开放问答、拒答与其他格式任务；观察是否对所有请求都强行输出 JSON。'},
    arithmetic: {name:'精确算术验证', task:'报价每件 19 元、数量 7，运费 8 元；计算合计并检查字段与单位。', needs:{fresh:false,format:true,domain:false,arithmetic:true}, resources:{baseline:false,docs:false,provenance:false,corpus:false,demos:true,validation:true,retention:false}, methods:['prompt','tool'], baseline:'固定提示；把单价、数量、运费分别抽成有单位字段，再与独立计算结果对照。', hypothesis:'完整外部算术验证应拦住数值不等于 19×7+8 的候选；若字段绑定错或遗漏优惠规则，验证仍不足。', validation:'手工独立答案集，包含零数量、小数货币、单位错配、缺字段与越界输入；验证器先测再接模型。', retention:'检查无需工具的解释任务、工具失败/超时拒答；不把一个算式通过推广成通用数学能力。'}
  };
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function preset(id) { const c=CASES[id]; if (!c) throw new Error('未知场景'); return {...clone(c), caseId:id, update:'full'}; }
  function normalize(input) {
    const p=input || {};
    return {task:String(p.task||'').trim(), methods:[...new Set((Array.isArray(p.methods)?p.methods:[]).filter(m=>Object.prototype.hasOwnProperty.call(METHODS,m)))], needs:{...p.needs}, resources:{...p.resources}, update:p.update==='lora'?'lora':'full', baseline:String(p.baseline||'').trim(), hypothesis:String(p.hypothesis||'').trim(), validation:String(p.validation||'').trim(), source:String(p.source||'').trim(), budget:String(p.budget||'').trim(), rollback:String(p.rollback||'').trim(), retention:String(p.retention||'').trim()};
  }
  function audit(input) {
    const p=normalize(input), m=new Set(p.methods), r=p.resources, n=p.needs, issues=[];
    const add=(id,level,text)=>issues.push({id,level,text});
    if (!p.task) add('task','gap','任务为空：先写明输入、输出和正确标准。');
    if (!m.size) add('method','gap','尚未选择候选方法，不能追踪信息流。');
    if (!r.baseline) add('baseline','gap','缺基线测量记录：先用固定底座、提示、解码与样本建立错误清单。');
    if (!p.baseline) add('baseline-spec','gap','缺基线定义：写清固定条件与对照对象。');
    if (!r.validation || !p.validation) add('validation','gap','缺独立验证集或验证方案；不能用训练集效果选择方法。');
    if (!p.hypothesis) add('hypothesis','gap','缺可证伪预期：写出哪个错误应减少，以及什么结果会推翻它。');
    if (!r.retention || !p.retention) add('retention','gap','缺能力保持记录或检查计划：还不能判断收益是否伴随退化。');
    if (m.has('rag') && !r.docs) add('rag-data','gap','RAG 缺可检索文档：先补合法可访问的证据库。');
    if (m.has('rag') && !r.provenance) add('rag-source','gap','RAG 缺版本/来源核对：召回内容不能自动视为最新或可信。');
    if (r.conflict) add('evidence-conflict','gap','证据存在未解决冲突：先核对对象、有效日期与来源，必要时澄清或输出未知；召回更多片段或训练不能自动裁决。');
    if (m.has('cpt') && !r.corpus) add('cpt-data','gap','CPT 缺领域原始语料与使用许可/质量检查。');
    if (m.has('sft') && !r.demos) add('sft-data','gap','SFT 缺正确一致的任务示范，原始文档不自动等于合格示范。');
    if (n.fresh && !m.has('rag')) add('fresh-path','question','常变知识没有检索更新路径：若用人工附最新资料或其他实时接口，必须明确来源与更新机制；训练记忆可能过时。');
    if (n.fresh && (m.has('sft') || m.has('cpt'))) add('stale-training','caution','训练可学到事实，但不能自动追踪训练后发生的变化；检查事实更新与撤回方式。');
    if (n.format && !m.has('sft')) add('format-check','question','先测提示、约束输出/Schema 校验是否够用；只有稳定的行为缺口才值得增加 SFT 候选。');
    if (n.domain && !m.has('cpt')) add('domain-check','question','先用术语表或人工正确证据区分知识缺失与理解困难；广泛领域差异仍在时再研究 CPT。');
    if (n.arithmetic && !m.has('tool')) add('arithmetic-check','gap','精确算术尚无独立验证路径：Prompt、RAG 或训练均不保证计算正确。');
    if (m.has('tool')) add('tool-scope','caution','验证器只检查编码进去的规则；数值正确不证明字段、单位或规则绑定正确。');
    if (m.has('rag')) add('rag-failure','caution','检索成功不等于回答正确：需分别定位召回、证据冲突、理解与引用错误。');
    if (m.has('cpt') || m.has('sft')) add('training-risk','caution','训练目标不是业务指标；检查目标任务泛化、通用能力、指令遵循与敏感信息复述。');
    if (m.has('cpt') && m.has('sft')) add('sequence','question','同时选择 CPT 与 SFT：需比较训练顺序和各自增量，不能默认叠加必有收益。');
    if (p.update==='lora' && !m.has('cpt') && !m.has('sft')) add('lora-unused','question','当前没有训练任务，LoRA 设置不生效；它规定更新方式，不是独立的任务方案。');
    return {plan:p,issues,gaps:issues.filter(x=>x.level==='gap'), flows:p.methods.map(key=>({key,...METHODS[key]})), training:m.has('cpt')||m.has('sft')};
  }
  function stageNext(stage) { return Math.min(4,Math.max(0,Number.isInteger(stage)?stage:0)+1); }
  function card(input) {
    const a=audit(input),p=a.plan;
    return ['任务方案卡 · 工程审查清单',`任务：${p.task||'待补'}`,`基线：${p.baseline||'待补'}`,`候选：${p.methods.map(m=>METHODS[m].name).join(' + ')||'待选'}`,`参数更新：${a.training?(p.update==='lora'?'LoRA 适配器更新；有效模型改变，底座矩阵冻结':'按训练配置全量更新'):'没有训练，参数不变'}`,`可证伪预期：${p.hypothesis||'待补'}`,`独立验证：${p.validation||'待补'}`,`数据来源与版本：${p.source||'待补'}`,`预算与成本明细：${p.budget||'待补'}`,`回退阈值与动作：${p.rollback||'待补'}`,`能力保持：${p.retention||'待补'}`,`退化风险：${a.flows.map(f=>f.risk).join('；')||'待分析'}`,`证据缺口：${a.gaps.map(i=>i.text).join('；')||'声明字段齐全，仍需审查记录质量并实际实验'}`, '结论：仅形成待验证方案；本页未测量收益、成本或模型能力。'].join('\n\n');
  }
  function compare(input) { const candidate=audit(input), baseline=audit({...input,methods:['prompt'],update:'full'}); return {candidate,baseline}; }
  const api={METHODS,CASES,preset,normalize,audit,stageNext,card,compare};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  root.MethodSelection=api;
  if (typeof document==='undefined') return;
  const $=id=>document.getElementById(id), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let stage=0,showCompare=false;
  const needIds=['fresh','format','domain','arithmetic'],resourceIds=['baseline','docs','provenance','corpus','demos','validation','retention','conflict'];
  function read() {
    return {task:$('msTask').value, methods:Object.keys(METHODS).filter(k=>$('ms-'+k).checked), needs:Object.fromEntries(needIds.map(k=>[k,$('ms-need-'+k).checked])), resources:Object.fromEntries(resourceIds.map(k=>[k,$('ms-data-'+k).checked])), update:$('msUpdate').value, baseline:$('msBaseline').value,hypothesis:$('msHypothesis').value,validation:$('msValidation').value,source:$('msSource').value,budget:$('msBudget').value,rollback:$('msRollback').value,retention:$('msRetention').value};
  }
  function fill(id) {
    const p=preset(id); $('msTask').value=p.task;
    Object.keys(METHODS).forEach(k=>$('ms-'+k).checked=p.methods.includes(k));
    needIds.forEach(k=>$('ms-need-'+k).checked=Boolean(p.needs[k]));
    resourceIds.forEach(k=>$('ms-data-'+k).checked=Boolean(p.resources[k]));
    $('msUpdate').value=p.update;
    [['msBaseline','baseline'],['msHypothesis','hypothesis'],['msValidation','validation'],['msRetention','retention'],['msSource','source'],['msBudget','budget'],['msRollback','rollback']].forEach(([id,k])=>$(id).value=p[k]||'');
    stage=0;showCompare=false;render();
  }
  function list(items) { return `<ul>${items.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`; }
  function render() {
    const p=read(),a=audit(p), names=['等待检查','固定基线','追踪信息流','核对证据','形成验证方案'];
    $('msStage').textContent=`${stage}/4 · ${names[stage]}`;
    $('msNext').disabled=stage===4; $('msBack').disabled=stage===0;
    $('msSteps').querySelectorAll('li').forEach((el,i)=>{el.classList.toggle('active',i+1===stage);el.dataset.done=String(i+1<=stage);});
    $('msBaselineResult').hidden=stage<1; $('msFlows').hidden=stage<2; $('msAudit').hidden=stage<3; $('msPlanResult').hidden=stage<4;
    $('msBaselineResult').innerHTML=`<h4>① 基线与任务定义</h4><p>${esc(p.task||'任务待补')}</p><p>${esc(p.baseline||'缺基线定义。')}</p><p class="small">${p.resources.baseline?'场景声明已有记录；仍需审查原始样本、配置与错误明细。':'尚无基线测量记录：这段文字只是实验计划，不能证明哪个方案更好。'}</p>`;
    $('msFlows').innerHTML=`<h4>② 信息流：计划怎样改变系统</h4><p>${p.methods.includes('rag')?'RAG → 查实体、版本及生效日期。':''}${p.update==='lora'?' LoRA → '+(p.methods.filter(m=>m==='cpt'||m==='sft').map(m=>m.toUpperCase()).join(' + ')||'尚未指定训练目标'):''}</p>${a.flows.length?`<div class="table-scroll"><table><thead><tr><th>方法</th><th>进入上下文</th><th>进入参数</th><th>外部系统</th></tr></thead><tbody>${a.flows.map(f=>`<tr><th>${esc(f.name)}</th><td>${esc(f.context)}</td><td>${esc(f.parameters)}</td><td>${esc(f.external)}</td></tr>`).join('')}</tbody></table></div>`:'<p>尚未选择方法。</p>'}<p class="small">${a.training?(p.update==='lora'?'LoRA：底座矩阵冻结，适配器参数学习；有效模型已改变。':'全量更新：实际可训练范围仍由训练配置确认。'):'没有训练任务，更新方式选项不影响当前候选。'}以上记录的是拟议改动路径，供评审和对照实验使用。</p>`;
    $('msAudit').innerHTML=`<h4>③ 数据与证据核对</h4><p><strong>${a.gaps.length?`${a.gaps.length} 项证据缺口，暂不能作收益结论。`:'必需字段已声明齐全；真实效果仍须通过受控实验验证。'}</strong></p><ul class="ms-issues">${a.issues.map(i=>`<li data-level="${i.level}"><strong>${{gap:'待补',caution:'风险',question:'需区分'}[i.level]}</strong> ${esc(i.text)}</li>`).join('')}</ul><h4>所选候选需要的数据</h4>${list(a.flows.map(f=>`${f.name}：${f.data}`))}`;
    $('msEvaluation').innerHTML=`<h4>④ 验证不是只看一个总分</h4>${list(a.flows.map(f=>`${f.name}：${f.evaluation}`))}<p>共享原则：开发阶段只看验证集，方案锁定后再启用测试集；同时记录实际训练消耗、索引刷新、推理延迟与输入 Token，用实测明细对比综合成本。</p>`;
    $('msCard').value=card(p);
    $('msComparison').hidden=!showCompare;
    if(showCompare){const c=compare(p);$('msComparison').innerHTML=`<h4>与 Prompt-only 的结构对照</h4><p class="small">对照复用同一任务与证据声明。缺口数量只是计划字段检查，不是性能排名。</p><div class="table-scroll"><table><thead><tr><th>项目</th><th>Prompt-only</th><th>当前候选</th></tr></thead><tbody><tr><th>方法</th><td>Prompt</td><td>${esc(p.methods.map(k=>METHODS[k].name).join(' + ')||'未选择')}</td></tr><tr><th>参数</th><td>不更新</td><td>${a.training?'拟执行训练更新':'不更新'}</td></tr><tr><th>数据依赖</th><td>${esc(METHODS.prompt.data)}</td><td>${esc(a.flows.map(f=>f.data).join('；'))}</td></tr><tr><th>缺口</th><td>${esc(c.baseline.gaps.map(i=>i.text).join('；')||'声明字段齐全')}</td><td>${esc(a.gaps.map(i=>i.text).join('；')||'声明字段齐全')}</td></tr><tr><th>实际收益</th><td>未测量</td><td>未测量</td></tr></tbody></table></div>`;}
  }
  $('msCase').addEventListener('change',()=>fill($('msCase').value));
  $('msEditor').addEventListener('input',()=>{stage=0;render();});
  $('msNext').addEventListener('click',()=>{stage=stageNext(stage);render();});
  $('msBack').addEventListener('click',()=>{stage=Math.max(0,stage-1);render();});
  $('msRun').addEventListener('click',()=>{stage=4;render();});
  $('msReset').addEventListener('click',()=>fill($('msCase').value));
  $('msCompare').addEventListener('click',()=>{showCompare=!showCompare;render();});
  fill('combined');
})(typeof window!=='undefined'?window:globalThis);
