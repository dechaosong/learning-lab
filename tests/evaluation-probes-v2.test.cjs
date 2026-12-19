'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),api=require('../assets/evaluation-probes-v2.js'),data=require('../assets/evaluation-probes-v2-evidence.js');
test('独立分母：部分正确字段不等于完整正确任务',()=>{
  assert.deepEqual(api.audit({a:'RED',b:'BLUE'},{a:'RED'}),{requested:2,emitted_requested:1,correct_fields:1,field_accuracy:1,completeness:.5,format_valid:true,all_facts_correct:false});
  assert.equal(api.audit({a:'RED'},{a:'GREEN'}).format_valid,true);
  assert.equal(api.audit({a:'RED'},{a:'GREEN'}).all_facts_correct,false);
  assert.equal(api.selective([{confidence:.3,audit:{all_facts_correct:false}}],.5).risk,null);
});
test('真实证据完整、概率与代价可独立复算',()=>{
  let calls=0,tokens=0;
  for(const rows of [...Object.values(data.pilot),data.validation,data.test]){
    assert.equal(rows.length,12);assert.equal(rows.reduce((n,r)=>n+r.fields.length,0),16);
    for(const r of rows){
      assert.deepEqual(api.audit(r.expected,r.answer),r.audit);
      assert.equal(r.confidence,Math.min(...r.fields.map(f=>f.confidence)));
      for(const f of r.fields){
        calls++;tokens+=f.prompt_tokens;assert.equal(f.prompt_ids.length,f.prompt_tokens);
        const exp=f.candidate_logits.map(z=>Math.exp(z-Math.max(...f.candidate_logits))),sum=exp.reduce((a,b)=>a+b,0),p=exp.map(x=>x/sum);
        p.forEach((x,i)=>assert.ok(Math.abs(x-f.candidate_probabilities[i])<1e-12));
        assert.equal(data.identity.values[p.indexOf(Math.max(...p))],f.value);
        const mass=f.full_vocab_logps.reduce((s,x)=>s+Math.exp(x),0);assert.ok(mass>0&&mass<=1+1e-6);
      }
    }
  }
  assert.equal(calls,64);assert.equal(tokens,22161);
  const result=api.selective(data.test,data.threshold_decision.threshold);
  assert.equal(result.accepted,8);assert.equal(result.accepted_errors,7);assert.equal(result.risk,7/8);
});
test('运行源码与完整记录保持独立身份',()=>{
  const folder=path.join(root,'labs/evaluation_probes/v2_selective'),manifest=JSON.parse(fs.readFileSync(path.join(folder,'evidence/source-sha256.json')));
  for(const [name,expected]of Object.entries(manifest.source_sha256))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(folder,name))).digest('hex'),expected);
  for(const [name,expected]of Object.entries(manifest.evidence_sha256))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(folder,'evidence',name))).digest('hex'),expected);
  assert.deepEqual(data,JSON.parse(fs.readFileSync(path.join(folder,'evidence/report.json'))));
});
test('机制UI：验证阈值可探索，测试阈值锁定，删字段只影响副本',()=>{
  const make=()=>({events:{},value:'',disabled:false,textContent:'',_html:'',set innerHTML(s){this._html=s;},get innerHTML(){return this._html;},addEventListener(t,f){this.events[t]=f;}});
  const els=Object.fromEntries(['ev2Lab','ev2Split','ev2Case','ev2Threshold','ev2Scenario','ev2Summary','ev2Facts','ev2Raw','ev2Record','ev2Reset'].map(id=>[id,make()]));
  els.ev2Split.value='validation';els.ev2Scenario.value='recorded';
  const snapshot=JSON.stringify(data),context={EvaluationSelectiveV2Evidence:data,document:{getElementById:id=>els[id]}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'assets/evaluation-probes-v2.js'),'utf8'),context);
  assert.match(els.ev2Summary.innerHTML,/7\/12/);
  els.ev2Threshold.value='.45';els.ev2Threshold.events.change();assert.match(els.ev2Summary.innerHTML,/未定义/);
  els.ev2Case.value='8';els.ev2Scenario.value='omit';els.ev2Scenario.events.change();assert.match(els.ev2Summary.innerHTML,/50.0%/);
  els.ev2Split.value='test';els.ev2Split.events.change();assert.equal(els.ev2Threshold.disabled,true);assert.equal(els.ev2Threshold.value,'0.35');assert.match(els.ev2Summary.innerHTML,/87.5%/);
  els.ev2Threshold.value='0';els.ev2Threshold.events.change();assert.equal(els.ev2Threshold.value,'0.35');
  els.ev2Reset.events.click();assert.equal(els.ev2Split.value,'validation');assert.equal(els.ev2Threshold.disabled,false);
  assert.equal(JSON.stringify(data),snapshot);
});
test('三页新版本与原失败实验并存',()=>{
  for(const file of ['long-context.html','llm-evaluation.html','reliability.html']){
    const html=fs.readFileSync(path.join(root,file),'utf8');
    for(const id of ['ep-foundation','ev2-foundation','ev2Lab','ev2Split','ev2Case','ev2Threshold','ev2Scenario'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
    assert.match(html,/没有自由生成或训练/);assert.match(html,/64\s*次前向/);assert.match(html,/由宿主保证/);
  }
});
