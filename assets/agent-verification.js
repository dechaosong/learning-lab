(function(root){
  'use strict';
  const clone=x=>JSON.parse(JSON.stringify(x));
  function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
  const SNAPSHOT=freeze({version:'qinghe-verification-v1',date:'2026-10-24',books:{A:{title:'图解数学',unitFen:3200},B:{title:'数据漫游',unitFen:4500},C:{title:'河岸手册',unitFen:2500}},current:{version:'delivery-2026-10',feeFen:800,freeAtFen:10000},stale:{version:'delivery-2026-08',feeFen:500,freeAtFen:10000}});
  const CASES=freeze([
    {id:'V1',name:'加法偏差',task:{id:'V1',bookId:'A',quantity:2},seed:{bookId:'A',quantity:2,unitFen:3200,feeFen:800,biasFen:200},note:'候选按 3200×2+800 后额外多加 200 分。'},
    {id:'V2',name:'正确的单本报价',task:{id:'V2',bookId:'A',quantity:1},seed:{bookId:'A',quantity:1,unitFen:3200,feeFen:800,biasFen:0},note:'本来正确；自改规则误以为单本免邮，会删掉 800 分运费。'},
    {id:'V3',name:'漏掉免邮门槛',task:{id:'V3',bookId:'B',quantity:3},seed:{bookId:'B',quantity:3,unitFen:4500,feeFen:800,biasFen:0},note:'书款达到 10000 分，却仍加运费；仅校验加法无法发现。'},
    {id:'V4',name:'正确的两本报价',task:{id:'V4',bookId:'B',quantity:2},seed:{bookId:'B',quantity:2,unitFen:4500,feeFen:800,biasFen:0},note:'书款 9000 分，未达免邮；本来正确的 9800 分报价。'},
    {id:'V5',name:'使用旧运费',task:{id:'V5',bookId:'B',quantity:1},seed:{bookId:'B',quantity:1,unitFen:4500,feeFen:500,biasFen:0},note:'引用旧版 500 分运费；加法正确仍不符合当前规则。'},
    {id:'V6',name:'报价书号错位',task:{id:'V6',bookId:'A',quantity:2},seed:{bookId:'C',quantity:2,unitFen:2500,feeFen:800,biasFen:0},note:'用户要 A，候选按 C 报价；只复算候选自己的数字会漏检。'}
  ]);
  const DEFAULT=freeze({caseId:'V1',checker:'full',source:'current',confidence:95,long:false});
  function integer(x,min,max,label){if(typeof x!=='number'&&typeof x!=='string')throw Error(label+'必须是整数。');if(typeof x==='string'&&!/^\d+$/.test(x.trim()))throw Error(label+'必须是整数。');const n=Number(x);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(label+'需在 '+min+'–'+max+' 之间。');return n;}
  function money(raw){if(typeof raw!=='string'||!/^\d{1,6}(?:\.\d{1,2})?$/.test(raw.trim()))throw Error('候选金额需为非负十进制元，最多两位小数。');const [yuan,fraction='']=raw.trim().split('.'),n=Number(yuan)*100+Number(fraction.padEnd(2,'0'));return integer(n,0,10000000,'候选金额（分）');}
  function options(raw={}){const c={...DEFAULT,...raw};if(!CASES.some(x=>x.id===c.caseId))throw Error('未知案例。');if(!['schema','arithmetic','full'].includes(c.checker))throw Error('未知检查器。');if(!['current','stale'].includes(c.source))throw Error('未知资料版本。');c.confidence=integer(c.confidence,0,100,'自述自信度');if(typeof c.long!=='boolean')throw Error('解释长度开关无效。');if(c.totalOverride!==undefined)c.totalOverride=integer(c.totalOverride,0,10000000,'候选金额（分）');return c;}
  function taskCheck(t){if(!t||typeof t.id!=='string'||!t.id||!Object.hasOwn(SNAPSHOT.books,t.bookId))throw Error('任务身份无效。');integer(t.quantity,1,10,'数量');if(typeof t.quantity!=='number')throw Error('任务数量必须是数字。');}
  function schema(candidate){if(!candidate||typeof candidate!=='object'||Array.isArray(candidate))return false;return typeof candidate.bookId==='string'&&candidate.bookId.length>0&&Number.isSafeInteger(candidate.quantity)&&candidate.quantity>=1&&candidate.quantity<=10&&['unitFen','feeFen','totalFen'].every(k=>Number.isSafeInteger(candidate[k])&&candidate[k]>=0&&candidate[k]<=10000000);}
  function draft(fixture){const s=fixture.seed;return {bookId:s.bookId,quantity:s.quantity,unitFen:s.unitFen,feeFen:s.feeFen,totalFen:s.unitFen*s.quantity+s.feeFen+s.biasFen,confidence:80,explanation:'公开初稿规则：单价×数量＋候选运费＋本例偏差。偏差='+s.biasFen+' 分。'};}
  function totalFromMaterials(task,materials){
    taskCheck(task);if(!materials||!materials.book||materials.book.bookId!==task.bookId||!materials.shipping)throw Error('反馈材料没有匹配任务的书号或运费规则。');
    const unitFen=integer(materials.book.unitFen,0,100000,'资料单价'),baseFee=integer(materials.shipping.feeFen,0,100000,'资料运费'),threshold=integer(materials.shipping.freeAtFen,1,1000000,'免邮门槛');
    const subtotal=unitFen*task.quantity,feeFen=subtotal>=threshold?0:baseFee;
    return {bookId:task.bookId,quantity:task.quantity,unitFen,feeFen,totalFen:subtotal+feeFen};
  }
  function lookup(task,source){taskCheck(task);if(!Object.hasOwn(SNAPSHOT,source)||!['current','stale'].includes(source))throw Error('资料版本无效。');return {catalogVersion:SNAPSHOT.version,book:{bookId:task.bookId,title:SNAPSHOT.books[task.bookId].title,unitFen:SNAPSHOT.books[task.bookId].unitFen},shipping:clone(SNAPSHOT[source])};}
  function verify(task,candidate,kind='full',source='current'){
    taskCheck(task);if(!['schema','arithmetic','full'].includes(kind)||!['current','stale'].includes(source))throw Error('检查配置无效。');
    const shape=schema(candidate),feedback={taskId:task.id,checker:kind,pass:false,checks:[],issues:[],materials:null,operands:null};
    feedback.checks.push({field:'schema',pass:shape});
    if(!shape){feedback.issues.push('字段或数值范围不合规');return feedback;}
    if(kind==='schema'){feedback.pass=true;return feedback;}
    if(kind==='arithmetic'){
      feedback.operands={bookId:candidate.bookId,quantity:candidate.quantity,unitFen:candidate.unitFen,feeFen:candidate.feeFen};
      const valid=candidate.totalFen===candidate.unitFen*candidate.quantity+candidate.feeFen;
      feedback.checks.push({field:'candidate_arithmetic',pass:valid});if(!valid)feedback.issues.push('候选金额不等于候选单价×候选数量＋候选运费');feedback.pass=valid;return feedback;
    }
    feedback.materials=lookup(task,source);const expected=totalFromMaterials(task,feedback.materials);
    for(const field of ['bookId','quantity','unitFen','feeFen','totalFen']){const pass=candidate[field]===expected[field];feedback.checks.push({field,pass});if(!pass)feedback.issues.push(field+' 与所选资料或任务不一致');}
    feedback.pass=feedback.checks.every(c=>c.pass);return feedback;
  }
  function explanation(config,base){return base+(config.long?' 以下是扩展解释：我们再次陈述这份候选的计算顺序，并重复其结论。这些文字没有增加价格证据、执行新检查或验证运费版本。':'');}
  function reviseSelf(task,candidate,config={}){
    taskCheck(task);if(!schema(candidate))throw Error('候选字段无效。');const c=options(config),fee=candidate.quantity===1?0:candidate.feeFen;
    return {...clone(candidate),feeFen:fee,totalFen:candidate.unitFen*candidate.quantity+fee,confidence:c.confidence,explanation:explanation(c,'公开自改规则：重做乘加；若候选数量为 1，错误地假定免邮并删除运费。不查目录、政策或标准答案。')};
  }
  function reviseWithFeedback(task,candidate,feedback,config={}){
    taskCheck(task);if(!schema(candidate))throw Error('候选字段无效。');const c=options(config);
    if(!feedback||feedback.taskId!==task.id||!['schema','arithmetic','full'].includes(feedback.checker)||typeof feedback.pass!=='boolean')throw Error('反馈未绑定本任务。');
    let result=clone(candidate),action='反馈通过，保留原候选。';
    if(!feedback.pass&&feedback.materials){result={...result,...totalFromMaterials(task,feedback.materials)};action='只用反馈中的书价和运费门槛重新计算。';}
    else if(!feedback.pass&&feedback.operands){const p=feedback.operands;if(!schema({...p,totalFen:0}))throw Error('算术反馈操作数无效。');result={...result,...p,totalFen:p.unitFen*p.quantity+p.feeFen};action='只按反馈中的候选操作数重新乘加；这些操作数尚未核对来源。';}
    else if(!feedback.pass)action='反馈未给可用操作数，保留候选并报告未修复。';
    return {...result,confidence:c.confidence,explanation:explanation(c,action)};
  }
  // The independent end-task audit always uses the published current snapshot.
  // It is never passed into either reviser; a stale checker can disagree with it.
  function audit(task,candidate){taskCheck(task);const book=SNAPSHOT.books[task.bookId],subtotal=book.unitFen*task.quantity,shipping=subtotal<10000?800:0,expected={bookId:task.bookId,quantity:task.quantity,unitFen:book.unitFen,feeFen:shipping,totalFen:subtotal+shipping};return {correct:schema(candidate)&&Object.keys(expected).every(k=>candidate[k]===expected[k]),expected,subtotal,shipping,version:SNAPSHOT.version+'/'+SNAPSHOT.current.version};}
  function compare(raw={}){
    const config=options(raw),fixture=CASES.find(c=>c.id===config.caseId),task=clone(fixture.task),initial=draft(fixture);if(config.totalOverride!==undefined)initial.totalFen=config.totalOverride;
    const feedback=verify(task,initial,config.checker,config.source),before=audit(task,initial);
    const candidates=[['direct','直接回答',clone(initial)],['self','自我修改',reviseSelf(task,initial,config)],['external','外部反馈后修改',reviseWithFeedback(task,initial,feedback,config)]];
    const strategies=candidates.map(([id,name,candidate])=>{const result=audit(task,candidate),checked=verify(task,candidate,config.checker,config.source);return {id,name,candidate,correct:result.correct,checkerPass:checked.pass,afterFeedback:checked,repaired:!before.correct&&result.correct,broken:before.correct&&!result.correct,changed:['bookId','quantity','unitFen','feeFen','totalFen'].some(k=>initial[k]!==candidate[k]),generationStages:id==='direct'?1:2,feedbackCalls:id==='external'?2:0};});
    return {config,fixture,task,initial,before,feedback,strategies};
  }
  function suite(raw={}){
    const config=options(raw),rows=CASES.map(c=>compare({...config,caseId:c.id,totalOverride:undefined})),n=rows.length,before=rows.filter(r=>r.before.correct).length;
    const totals=['direct','self','external'].map(id=>{const outcomes=rows.map(r=>r.strategies.find(s=>s.id===id)),correct=outcomes.filter(s=>s.correct).length,passed=outcomes.filter(s=>s.checkerPass).length;return {id,name:outcomes[0].name,total:n,before,correct,accuracy:correct/n,passed,passRate:passed/n,repaired:outcomes.filter(s=>s.repaired).length,broken:outcomes.filter(s=>s.broken).length,falseAccepted:outcomes.filter(s=>s.checkerPass&&!s.correct).length,falseRejected:outcomes.filter(s=>!s.checkerPass&&s.correct).length,generationStages:outcomes.reduce((s,x)=>s+x.generationStages,0),feedbackCalls:outcomes.reduce((s,x)=>s+x.feedbackCalls,0)};});
    return {config,rows,totals,total:n,before};
  }
  const api={SNAPSHOT,CASES,DEFAULT,integer,money,options,schema,draft,lookup,totalFromMaterials,verify,reviseSelf,reviseWithFeedback,audit,compare,suite};
  if(typeof module==='object'&&module.exports)module.exports=api;root.AgentVerification=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),yuan=n=>(n/100).toFixed(2)+' 元';
  let stage=0,result=null;
  function read(){return {caseId:$('avCase').value,checker:$('avChecker').value,source:$('avSource').value,confidence:$('avConfidence').value,long:$('avLong').checked,totalOverride:money($('avTotal').value)};}
  function clear(){
    const checker=$('avChecker').value,source=$('avSource').value;
    const batch=suite({checker,source}).totals.find(row=>row.id==='external');
    const name=checker==='full'?(source==='current'?'现行资料':'旧资料'):checker==='arithmetic'?'算术检查':'字段检查';
    $('avCurrentBatch').textContent=`当前检查器配置（${name}）在固定 6 题上的外改结果：检查通过 ${batch.passed}/6，终审正确 ${batch.correct}/6，误接受 ${batch.falseAccepted}/6。`;
    stage=0;result=null;$('avStage').textContent='准备：配置已改变，请重新单步。';$('avNext').disabled=false;$('avInitialPanel').hidden=true;$('avFeedbackPanel').hidden=true;$('avRevisionPanel').hidden=true;$('avAuditPanel').hidden=true;$('avSuitePanel').hidden=true;$('avError').textContent='';$('avSource').disabled=$('avChecker').value!=='full';}
  function updateCase(){const f=CASES.find(c=>c.id===$('avCase').value);$('avTotal').value=(draft(f).totalFen/100).toFixed(2);$('avTask').textContent='任务 '+f.id+'：报价 '+f.task.bookId+'「'+SNAPSHOT.books[f.task.bookId].title+'」'+f.task.quantity+' 本，按 2026-10-24 规则给出含运费总额。';$('avSeed').textContent=f.note+' 初稿输入：'+JSON.stringify(f.seed);clear();}
  function attempt(action){try{action();$('avError').textContent='';}catch(e){$('avError').textContent=e.message;}}
  function record(candidate){return '<dl class="av-fields"><div><dt>书号 / 数量</dt><dd>'+esc(candidate.bookId)+' / '+candidate.quantity+'</dd></div><div><dt>单价</dt><dd>'+yuan(candidate.unitFen)+'</dd></div><div><dt>运费</dt><dd>'+yuan(candidate.feeFen)+'</dd></div><div><dt>总额</dt><dd>'+yuan(candidate.totalFen)+'</dd></div><div><dt>自述自信度</dt><dd>'+candidate.confidence+'%（非校准概率）</dd></div></dl><p class="small">'+esc(candidate.explanation)+'</p>';}
  function render(){
    const labels=['准备','初稿：三条路线复制同一候选','反馈：检查结果只传给外部修订器','修订：最多一次，不偷看终局核验','独立核验：按当前任务和资料评分'];$('avStage').textContent=labels[stage];$('avNext').disabled=stage===4;
    [['avInitialPanel',1],['avFeedbackPanel',2],['avRevisionPanel',3],['avAuditPanel',4]].forEach(([id,step])=>$(id).hidden=stage<step);
    if(stage>=1)$('avInitial').innerHTML=record(result.initial);
    if(stage>=2){$('avFeedback').textContent=JSON.stringify(result.feedback,null,2);$('avFeedbackSummary').textContent='所选检查器：'+(result.feedback.pass?'通过':'不通过')+'。反馈不包含终局正确标签或标准总额。';}
    if(stage>=3)$('avStrategies').innerHTML=result.strategies.map(s=>'<article class="av-strategy"><h4>'+esc(s.name)+'</h4>'+record(s.candidate)+'<p class="av-cost">候选处理阶段 '+s.generationStages+'；反馈工具调用 '+s.feedbackCalls+'</p></article>').join('');
    if(stage>=4){const a=result.before;$('avReference').textContent='独立参考：'+a.expected.unitFen+' × '+a.expected.quantity+' = '+a.subtotal+' 分；'+(a.subtotal>=10000?'达到':'未达')+' 10000 分门槛，运费 '+a.shipping+' 分；合计 '+a.expected.totalFen+' 分 = '+yuan(a.expected.totalFen)+'。改前任务'+(a.correct?'正确':'错误')+'。';$('avAuditRows').innerHTML=result.strategies.map(s=>'<tr><td>'+esc(s.name)+'</td><td>'+(a.correct?'正确':'错误')+'</td><td>'+(s.correct?'正确':'错误')+'</td><td>'+(s.checkerPass?'通过':'不通过')+'</td><td>'+(s.repaired?'修复':s.broken?'破坏':s.changed?'改了但正确性未变':'保持')+'</td><td>'+s.feedbackCalls+'</td></tr>').join('');}
  }
  function compareAll(){const config=read(),s=suite(config);const checkerName={full:'目录与运费',arithmetic:'候选算术',schema:'仅字段'}[config.checker];const sourceName=config.checker==='full'?(config.source==='current'?'现行政策（800 分）':'旧版政策（500 分）'):'该检查器不查外部资料';$('avSuiteRows').innerHTML=s.totals.map(t=>'<tr><td>'+esc(t.name)+'</td><td>'+t.before+'/6 → '+t.correct+'/6</td><td>'+t.passed+'/6</td><td>'+t.repaired+'/6</td><td>'+t.broken+'/6</td><td>'+t.falseAccepted+'/6</td><td>'+t.falseRejected+'/6</td><td>'+t.generationStages+'</td><td>'+t.feedbackCalls+'</td></tr>').join('');$('avSuiteDetails').innerHTML=s.rows.map(r=>'<tr><td>'+r.fixture.id+' '+esc(r.fixture.name)+'</td><td>'+yuan(r.initial.totalFen)+'</td><td>'+yuan(r.before.expected.totalFen)+'</td>'+r.strategies.map(x=>'<td>'+yuan(x.candidate.totalFen)+'<br>'+(x.correct?'任务正确':'任务错误')+' / 检查'+(x.checkerPass?'通过':'失败')+'</td>').join('')+'</tr>').join('');$('avSuiteLabel').textContent='固定 6 份初稿 · 所选检查器：'+checkerName+'，政策：'+sourceName+'。上方单例金额编辑不进入本表；全部 6 份保留相同题目、初稿和一次修订上限。';$('avSuitePanel').hidden=false;}
  $('avNext').addEventListener('click',()=>attempt(()=>{if(!result)result=compare(read());stage=Math.min(4,stage+1);render();}));
  $('avRun').addEventListener('click',()=>attempt(()=>{result=compare(read());stage=4;render();}));
  $('avCompare').addEventListener('click',()=>attempt(compareAll));
  $('avReset').addEventListener('click',()=>{$('avCase').value='V1';$('avChecker').value='full';$('avSource').value='current';$('avConfidence').value='95';$('avLong').checked=false;updateCase();});
  $('avCase').addEventListener('change',updateCase);['avChecker','avSource','avLong'].forEach(id=>$(id).addEventListener('change',clear));['avTotal','avConfidence'].forEach(id=>$(id).addEventListener('input',clear));
  function renderMatrix(){
    const mode=$('afRevisionMode').value;
    const source=mode==='stale'?'stale':'current';
    const batch=suite({checker:'full',source});
    const strategy=mode==='self'?'self':'external';
    const summary=batch.totals.find(row=>row.id===strategy);
    const routeLabel=mode==='self'?'自我修改规则':mode==='stale'?'外部反馈修改（过期资料）':'外部反馈修改（现行资料）';
    $('afRevisionSummary').textContent=`固定 6 题 · ${routeLabel}，任务正确数 ${summary.before} → ${summary.correct}；净增 ${summary.correct-summary.before}。`;
    const examples=$('avExamples');
    examples.replaceChildren();
    const matrix=$('afRevisionMatrix');
    matrix.replaceChildren();
    for(const before of [false,true]){
      const tr=document.createElement('tr');
      const title=document.createElement('th');
      title.textContent=before?'原来对':'原来错';
      tr.append(title);
      for(const after of [false,true]){
        const matches=batch.rows.filter(row=>row.before.correct===before &&
          row.strategies.find(item=>item.id===strategy).correct===after);
        const cell=document.createElement('td');
        const button=document.createElement('button');
        button.type='button';
        button.className='btn';
        button.textContent=String(matches.length);
        button.disabled=!matches.length;
        button.addEventListener('click',()=>{
          examples.replaceChildren(...matches.map(({fixture})=>{
            const link=document.createElement('button');
            link.type='button';
            link.className='btn';
            link.textContent=fixture.id+' · '+fixture.name;
            link.addEventListener('click',()=>{
              $('avChecker').value='full';
              $('avSource').value=source;
              $('avCase').value=fixture.id;
              updateCase();
              $('avRun').click();
              $('avFeedbackPanel').scrollIntoView({block:'start'});
            });
            return link;
          }));
        });
        cell.append(button);
        tr.append(cell);
      }
      matrix.append(tr);
    }
  }
  $('afRevisionMode').addEventListener('change',renderMatrix);
  renderMatrix();
  updateCase();
})(typeof globalThis!=='undefined'?globalThis:this);
