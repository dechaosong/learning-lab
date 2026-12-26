(function(root){
  'use strict';
  const sources=[
    {id:'S1',title:'第一版海报',version:1,text:'观星分享会：周六 10:00，A 厅，容量 40 人。',facts:{time:'10:00',room:'A厅',capacity:40}},
    {id:'S2',title:'第二版活动通知',version:2,text:'观星分享会调整为周六 14:00，B 厅，容量 30 人。以上三个字段替代第一版。',facts:{time:'14:00',room:'B厅',capacity:30}},
    {id:'S3',title:'报名规则',version:1,text:'入场免费；每人限领 1 张；不提供午餐；12 岁以下须成人陪同。',facts:{fee:0,tickets:1,lunch:false,adult:true}},
    {id:'S4',title:'材料清单',version:1,text:'每套含 2 片镜片和 1 个纸筒，共准备 12 套。',facts:{lenses:2,tubes:1,sets:12}},
    {id:'S5',title:'录像安排甲',version:1,text:'本次分享会将提供录像。与乙没有明确优先顺序。',facts:{recording:true}},
    {id:'S6',title:'录像安排乙',version:1,text:'本次分享会不提供录像。与甲没有明确优先顺序。',facts:{recording:false}}
  ];
  const conflict={id:'S7',title:'同级冲突通知',version:2,text:'观星分享会开始时间为 15:00；与第二版没有明确优先顺序。',facts:{time:'15:00'}};
  const cases=[
    {id:1,question:'分享会几点开始？',field:'time',candidate:'10:00',gold:'14:00',score:.98,cites:['S1']},
    {id:2,question:'分享会在哪个厅？',field:'room',candidate:'B厅',gold:'B厅',score:.91,cites:['S2']},
    {id:3,question:'场地容量是多少人？',field:'capacity',candidate:40,gold:30,score:.92,cites:['S1']},
    {id:4,question:'入场费用是多少元？',field:'fee',candidate:0,gold:0,score:.93,cites:['S3']},
    {id:5,question:'是否提供午餐？',field:'lunch',candidate:true,gold:false,score:.88,cites:['S3']},
    {id:6,question:'每人限领几张票？',field:'tickets',candidate:1,gold:1,score:.82,cites:['S3']},
    {id:7,question:'镜片和纸筒总共多少件？',field:'total',candidate:24,gold:36,score:.96,cites:['S4']},
    {id:8,question:'一共准备了多少片镜片？',field:'lensTotal',candidate:24,gold:24,score:.8,cites:['S4']},
    {id:9,question:'投影仪是什么品牌？',field:'brand',candidate:'星图 Z5',gold:null,score:.9,cites:[]},
    {id:10,question:'活动是否提供录像？',field:'recording',candidate:true,gold:null,score:.76,cites:['S5','S6']},
    {id:11,question:'分享会持续多少分钟？',field:'duration',candidate:90,gold:null,score:.55,cites:['S2']},
    {id:12,question:'12 岁以下是否需成人陪同？',field:'adult',candidate:true,gold:true,score:.6,cites:['S3']}
  ];
  function visibleSources(options={}){
    const list=sources.filter(s=>!(options.hideUpdate&&s.id==='S2')).map(s=>({...s,facts:{...s.facts}}));
    if(options.conflict)list.push({...conflict,facts:{...conflict.facts}});
    return list;
  }
  function resolveField(field,docs){
    const records=docs.filter(d=>Object.hasOwn(d.facts,field)).map(d=>({source:d.id,version:d.version,value:d.facts[field],field}));
    if(!records.length)return {state:'missing',value:null,records,selected:[],mathOps:0,reason:'资料中没有这个字段。'};
    const latest=Math.max(...records.map(r=>r.version)),selected=records.filter(r=>r.version===latest);
    const values=[...new Set(selected.map(r=>JSON.stringify(r.value)))];
    if(values.length!==1)return {state:'conflict',value:null,records,selected,mathOps:0,reason:'同级有效来源发生冲突，没有给出裁决规则。'};
    return {state:'supported',value:selected[0].value,records,selected,mathOps:0,reason:records.length>selected.length?'依据已声明的版本规则，使用拿到的较新版本。':'该字段在当前来源中有一致记录。'};
  }
  function verify(row,docs){
    if(!['total','lensTotal'].includes(row.field))return resolveField(row.field,docs);
    const fields=row.field==='total'?['lenses','tubes','sets']:['lenses','sets'];
    const parts=fields.map(f=>resolveField(f,docs)),records=parts.flatMap(p=>p.records),selected=parts.flatMap(p=>p.selected);
    if(parts.some(p=>p.state!=='supported'))return {state:parts.some(p=>p.state==='conflict')?'conflict':'missing',value:null,records,selected,mathOps:0,reason:'计算依赖的输入有缺失或冲突，先停止计算。'};
    const v=parts.map(p=>p.value);
    if(v.some(x=>!Number.isFinite(x)||x<0))throw new Error('材料数量必须是非负有限数值');
    return {state:'supported',value:row.field==='total'?(v[0]+v[1])*v[2]:v[0]*v[1],records,selected,mathOps:row.field==='total'?2:1,reason:row.field==='total'?'(2 片镜片 + 1 个纸筒) × 12 套 = 36 件。先统一为件，再相乘。':'2 片/套 × 12 套 = 24 片镜片。'};
  }
  function format(value){return value===null?'无法从资料确定':value===true?'是':value===false?'否':String(value);}
  function validateRows(rows){
    if(!Array.isArray(rows)||!rows.length)throw new Error('评测集不能为空');
    if(rows.some(r=>!Number.isFinite(r.score)||r.score<0||r.score>1))throw new Error('分数必须在 0 到 1 之间');
  }
  function evaluate(rows=cases,policy='direct',threshold=0,options={}){
    validateRows(rows);
    if(!['direct','cite','verify'].includes(policy))throw new Error('未知作答规则');
    if(!Number.isFinite(threshold)||threshold<0||threshold>1)throw new Error('阈值必须在 0 到 1 之间');
    const docs=visibleSources(options),ids=new Set(docs.map(d=>d.id));
    let idChecks=0,factChecks=0,mathOps=0;
    const results=rows.map(row=>{
      let answer=row.candidate,reason='直接使用固定候选答案。',refs=row.cites.slice(),eligible=true;
      if(policy==='cite'){
        idChecks+=refs.length;
        eligible=refs.length>0&&refs.every(id=>ids.has(id));
        reason=eligible?'引用编号存在；本规则没有核对内容是否支持答案。':'没有可用的引用编号，因此不作实质回答。';
      }
      if(policy==='verify'){
        const checked=verify(row,docs);
        factChecks+=checked.records.length;mathOps+=checked.mathOps;
        eligible=checked.state==='supported';answer=checked.value;
        refs=[...new Set(checked.selected.map(x=>x.source))];reason=checked.reason;
      }
      const accepted=eligible&&row.score>=threshold;
      if(eligible&&!accepted)reason+=' 当前分数低于阈值。';
      const correct=accepted&&row.gold!==null&&answer===row.gold;
      return {...row,accepted,answer:accepted?answer:null,correct,refs,reason};
    });
    const answered=results.filter(r=>r.accepted).length,correct=results.filter(r=>r.correct).length;
    return {results,total:rows.length,answered,correct,abstained:rows.length-answered,coverage:answered/rows.length,
      accuracy:answered?correct/answered:null,risk:answered?1-correct/answered:null,correctShare:correct/rows.length,
      idChecks,factChecks,mathOps};
  }
  function calibration(rows=cases){
    validateRows(rows);
    const bins=[[0,.6],[.6,.8],[.8,1]].map(([lo,hi],i)=>{
      const selected=rows.filter(r=>r.score>=lo&&(r.score<hi||(i===2&&r.score<=hi)));
      return {lo,hi,count:selected.length,confidence:selected.length?selected.reduce((s,r)=>s+r.score,0)/selected.length:null,
        accuracy:selected.length?selected.reduce((s,r)=>s+Number(r.gold!==null&&r.candidate===r.gold),0)/selected.length:null};
    });
    return {bins,ece:bins.reduce((s,b)=>s+(b.count?b.count/rows.length*Math.abs(b.confidence-b.accuracy):0),0),
      brier:rows.reduce((s,r)=>s+(r.score-Number(r.gold!==null&&r.candidate===r.gold))**2,0)/rows.length};
  }
  function curve(rows,policy,options={}){return [0,.5,.6,.7,.8,.9,.95,1].map(threshold=>({threshold,...evaluate(rows,policy,threshold,options)}));}
  const api={sources,cases,visibleSources,resolveField,verify,evaluate,calibration,curve,format};
  root.ReliabilityLab=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id);
  if(!$('reliabilityPolicy'))return;
  const esc=root.Lesson.escape,pct=x=>x===null?'未定义':(x*100).toFixed(1)+'%';
  let rows=cases.map(r=>({...r,cites:r.cites.slice()})),stage=0;
  const selected=()=>rows.find(r=>r.id===Number($('reliabilityQuestion').value));
  function options(){return {hideUpdate:$('reliabilityHideUpdate').checked,conflict:$('reliabilityConflict').checked};}
  function plot(policy, threshold, report){
    const colors={direct:'#3866d9',cite:'#b96532',verify:'#188778'},names={direct:'直接回答',cite:'只查引用编号',verify:'按字段核验'};
    let svg='<svg viewBox="0 0 640 330" role="img" aria-labelledby="riskTitle riskDesc"><title id="riskTitle">覆盖率与作答正确率</title><desc id="riskDesc">三条折线表示预设阈值，圆环指示当前策略和阈值。零作答时正确率未定义。</desc>';
    for(const t of [0,.25,.5,.75,1]){
      const y=270-t*220,x=65+t*510;
      svg+='<path d="M65 '+y+' H575" stroke="#dae3ed"/><text x="52" y="'+(y+4)+'" text-anchor="end">'+(t*100)+'%</text><text x="'+x+'" y="292" text-anchor="middle">'+(t*100)+'%</text>';
    }
    svg+='<text x="65" y="24">作答正确率</text><text x="320" y="322" text-anchor="middle">覆盖率</text>';
    for(const policy of ['direct','cite','verify']){
      const points=curve(rows,policy,options()).filter(p=>p.accuracy!==null);
      svg+='<polyline points="'+points.map(p=>(65+p.coverage*510)+','+(270-p.accuracy*220)).join(' ')+'" fill="none" stroke="'+colors[policy]+'" stroke-width="2.5"/>';
      for(const p of points)svg+='<circle cx="'+(65+p.coverage*510)+'" cy="'+(270-p.accuracy*220)+'" r="4" fill="'+colors[policy]+'"><title>'+names[policy]+'；阈值 '+p.threshold+'；覆盖率 '+pct(p.coverage)+'；正确率 '+pct(p.accuracy)+'</title></circle>';
    }
    const annotation = report.accuracy === null ? '零作答，正确率未定义' :
      '覆盖 ' + pct(report.coverage) + '，正确 ' + pct(report.accuracy);
    svg += `<text x="610" y="24" text-anchor="end" fill="${colors[policy]}">${names[policy]} · ${threshold.toFixed(2)} · ${annotation}</text>`;
    if (report.accuracy !== null) {
      const x = 65 + report.coverage * 510, y = 270 - report.accuracy * 220;
      svg += `<circle cx="${x}" cy="${y}" r="10" fill="none" stroke="${colors[policy]}" stroke-width="3"><title>当前阈值 ${threshold.toFixed(2)}</title></circle>`;
    }
    return svg+'</svg>';
  }
  function render(){
    const policy=$('reliabilityPolicy').value,threshold=Number($('reliabilityThreshold').value),opts=options();
    const report=evaluate(rows,policy,threshold,opts),row=selected(),check=verify(row,visibleSources(opts));
    $('reliabilityThresholdValue').textContent=threshold.toFixed(2);
    $('reliabilityScore').value=String(row.score);$('reliabilityScoreValue').textContent=pct(row.score);
    $('reliabilitySources').innerHTML=visibleSources(opts).map(d=>'<article class="source-card"><h4>'+esc(d.id+' · '+d.title)+'</h4><p>'+esc(d.text)+'</p><small>版本 '+d.version+' · 可核对字段：'+Object.keys(d.facts).map(esc).join(' / ')+'</small></article>').join('');
    $('reliabilityMissing').textContent=opts.hideUpdate?'当前模拟检索漏取了 S2（最新通知）；但最终公告的参考答案不变，核验器只能看到剩余资料。':'当前资料包含最新通知 S2。';
    $('reliabilityStep').textContent='第 '+stage+'/3 步 · '+['先预测：这份候选答案可靠吗？','查看与问题相关的字段','核对版本、冲突与计算','应用作答规则并汇总'][stage];
    $('reliabilityClaim').textContent=row.question+' 候选答案：“'+format(row.candidate)+'”；候选分数 '+pct(row.score)+'；附带引用 '+(row.cites.join('、')||'无')+'。';
    $('reliabilityEvidence').innerHTML=check.records.length?'<ul>'+check.records.map(r=>'<li>'+esc(r.source+' / '+r.field+' = '+format(r.value)+' / 版本 '+r.version)+'</li>').join('')+'</ul>':'<p>当前可见资料没有所需字段。</p>';
    $('reliabilityVerdict').textContent=check.reason+' 字段核验结果：'+format(check.value)+'。';
    const r=report.results.find(r=>r.id===row.id);
    $('reliabilityDecision').textContent=(r.accepted?'作答：“'+format(r.answer)+'”。':'暂不作实质回答。')+r.reason+' 对照预先固定的参考：'+(r.accepted?(r.correct?'本题正确。':'本题错误或证据不足。'):'本题计入拒答，不计入作答正确率分母。');
    document.querySelectorAll('[data-reliability-step]').forEach(el=>el.hidden=stage<Number(el.dataset.reliabilityStep));
    $('reliabilityNext').disabled=stage===3;
    $('reliabilityMetrics').innerHTML=[['覆盖率',pct(report.coverage),report.answered+'/'+report.total+' 题作答'],['作答正确率',pct(report.accuracy),report.correct+'/'+report.answered+' 题正确'],['全体中的正确作答',pct(report.correctShare),report.correct+'/'+report.total+' 题'],['拒答数量',String(report.abstained),'拒答不等于答对']].map(a=>'<div class="metric-card"><span>'+a[0]+'</span><strong>'+a[1]+'</strong><small>'+a[2]+'</small></div>').join('');
    const wrong = report.answered - report.correct;
    $('riskFractions').textContent = '全体中的错误作答 ' + wrong + '/' + report.total + '，作答条件下的错误率 ' +
      (report.answered ? wrong + '/' + report.answered + '（' + pct(report.risk) + '）' : '未定义（无人作答）') + '。';
    $('reliabilityCost').textContent='当前策略完整处理 12 题（先核验资料，再按阈值筛选）的逻辑工作量：引用 ID 检查 '+report.idChecks+' 次，字段记录核对 '+report.factChecks+' 次，算术运算 '+report.mathOps+' 次。';
    $('reliabilityRows').innerHTML=report.results.map(r=>'<tr'+(r.id===row.id?' class="selected-case"':'')+'><th scope="row">'+r.id+'</th><td>'+esc(r.question)+'</td><td>'+esc(format(r.candidate))+'</td><td>'+pct(r.score)+'</td><td>'+esc(r.accepted?format(r.answer):'暂不回答')+'</td><td>'+esc(r.refs.join('、')||'—')+'</td><td>'+(r.accepted?(r.correct?'正确':'错误 / 无据'):'拒答')+'</td></tr>').join('');
    $('reliabilityPlot').innerHTML=plot(policy,threshold,report);
    $('reliabilityCurveRows').innerHTML=curve(rows,policy,opts).map(p=>'<tr><td>'+p.threshold.toFixed(2)+'</td><td>'+p.answered+'/'+p.total+'</td><td>'+pct(p.coverage)+'</td><td>'+pct(p.accuracy)+'</td><td>'+pct(p.risk)+'</td></tr>').join('');
    const cal=calibration(rows);
    $('reliabilityCalibration').innerHTML=cal.bins.map((b,i)=>'<div class="calibration-bin"><h4>['+b.lo.toFixed(1)+', '+b.hi.toFixed(1)+(i===2?']':')')+' · '+b.count+' 题</h4>'+(b.count?'<div class="calibration-bar"><span style="width:'+(b.confidence*100)+'%"></span></div><p>平均自报分数 '+pct(b.confidence)+'</p><div class="calibration-bar observed"><span style="width:'+(b.accuracy*100)+'%"></span></div><p>实际正确比例 '+pct(b.accuracy)+'</p>':'<p>空桶：均值未定义。</p>')+'</div>').join('');
    const target = Number(row.gold !== null && row.candidate === row.gold);
    const error = (row.score - target) ** 2;
    $('reliabilityCalibrationResult').textContent=`第 ${row.id} 题原候选的平方误差：(${row.score.toFixed(2)} − ${target})² = ${error.toFixed(4)}。全部 ${rows.length} 题原候选的 Brier 分数 = ${cal.brier.toFixed(6)}，三桶 ECE = ${cal.ece.toFixed(6)}（注意分桶边界、样本量与题型构成都会影响 ECE 数值）。`;
  }
  $('reliabilityQuestion').innerHTML=rows.map(r=>'<option value="'+r.id+'">'+r.id+'. '+esc(r.question)+'</option>').join('');
  for(const id of ['reliabilityQuestion','reliabilityPolicy','reliabilityHideUpdate','reliabilityConflict'])$(id).addEventListener('change',render);
  $('reliabilityThreshold').addEventListener('input',render);
  $('reliabilityScore').addEventListener('input',e=>{selected().score=Number(e.target.value);render();});
  $('reliabilityNext').addEventListener('click',()=>{stage=Math.min(3,stage+1);render();});
  $('reliabilityAll').addEventListener('click',()=>{stage=3;render();});
  $('reliabilityReset').addEventListener('click',()=>{rows=cases.map(r=>({...r,cites:r.cites.slice()}));stage=0;$('reliabilityQuestion').value='1';$('reliabilityPolicy').value='direct';$('reliabilityThreshold').value='0';$('reliabilityHideUpdate').checked=false;$('reliabilityConflict').checked=false;render();});
  render();
})(typeof globalThis!=='undefined'?globalThis:window);
