'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'labs/evaluation_probes/v3_encoding'),api=require('../assets/evaluation-encoding-ui.js');
const data=require('../assets/evaluation-encoding-evidence.js');
const methods=['constant_unknown','record_rule','original','permuted','direct'];
test('v3 使用全部所需字段分母，并区分输出精确率',()=>{
  const part=api.audit({a:'RED',b:'BLUE'},{a:'RED'});
  assert.equal(part.field_accuracy,.5);assert.equal(part.emitted_precision,1);assert.equal(part.completeness,.5);assert.equal(part.all_facts_correct,false);
  const empty=api.audit({a:'RED'},{});assert.equal(empty.field_accuracy,0);assert.equal(empty.emitted_precision,null);
});
test('所有预定方法完整保留，独立复算原始 token、EOS、序列总和与映射',()=>{
  let batches=0,sequences=0,nonpadding=0,slots=0,multitoken=false;
  for(const split of ['validation','test']){
    assert.deepEqual(Object.keys(data.results[split]),methods);
    for(const method of methods){
      const rows=data.results[split][method],summary=data.summary[split][method];assert.equal(rows.length,12);
      const counts=api.totals(rows);for(const [k,v]of Object.entries(counts))assert.equal(v,summary[k]);
      assert.equal(counts.requested_fields,16);assert.equal(summary.coverage,1);
      assert.equal(summary.case_risk,(12-counts.correct_cases)/12);
      for(const row of rows){
        assert.deepEqual(api.audit(row.expected,row.answer),row.audit);
        if(method==='constant_unknown')assert.ok(Object.values(row.answer).every(v=>v==='UNKNOWN'));
        for(const field of row.fields||[]){
          batches++;sequences+=field.candidates.length;nonpadding+=field.nonpadding_input_tokens;slots+=field.padded_input_slots;
          assert.equal(field.prompt_tokens,field.prompt_ids.length);assert.equal(field.batch_size,5);
          assert.equal(field.nonpadding_input_tokens,field.prompt_tokens*5+field.candidates.reduce((n,c)=>n+c.token_ids.length,0));
          assert.equal(field.padded_input_slots,5*(field.prompt_tokens+Math.max(...field.candidates.map(c=>c.token_ids.length))));
          for(const [i,c]of field.candidates.entries()){
            assert.equal(c.value,['RED','BLUE','GREEN','YELLOW','UNKNOWN'][i]);
            assert.equal(c.output,data.locked.protocol.schemes[method][i]);
            assert.equal(c.token_ids.length,c.tokens.length);assert.equal(c.token_ids.at(-1),data.identity.eos_token_id);
            assert.equal(c.tokens.filter(t=>t.is_eos).length,1);assert.equal(c.tokens.at(-1).is_eos,true);
            if(method==='direct'&&c.token_ids.length>2)multitoken=true;
            for(const [j,t]of c.tokens.entries()){
              assert.equal(t.token_id,c.token_ids[j]);assert.equal(t.logit_position,field.prompt_tokens-1+j);assert.equal(t.target_position,t.logit_position+1);
              assert.ok(Math.abs(t.raw_target_logit-t.logsumexp-t.logprob)<1e-12);
            }
            assert.ok(Math.abs(c.tokens.reduce((s,t)=>s+t.logprob,0)-c.sequence_logprob)<1e-11);
          }
          const p=api.probabilities(field.candidates.map(c=>c.sequence_logprob));
          p.forEach((v,i)=>assert.ok(Math.abs(v-field.conditional_probabilities[i])<1e-12));
          assert.equal(field.value,field.candidates[p.indexOf(Math.max(...p))].value);
        }
      }
    }
  }
  assert.equal(batches,96);assert.equal(sequences,480);assert.ok(multitoken);assert.ok(slots>nonpadding);
  assert.equal(data.alignment.extra_model_forwards,5);assert.equal(data.locked.batch_single_alignment.scheme,'direct');
  for(const r of data.alignment.records)assert.ok(r.max_abs_logprob_error<=data.alignment.absolute_logprob_tolerance);
});
test('预定配对差异使用同一题同一字段，四格总数完整',()=>{
  for(const split of ['validation','test'])for(const [a,b]of data.locked.protocol.comparisons){
    const counts={cases:{both_correct:0,left_only:0,right_only:0,both_wrong:0,disagreements:0},fields:{both_correct:0,left_only:0,right_only:0,both_wrong:0,disagreements:0}};
    const add=(unit,x,y,diff)=>{counts[unit][x&&y?'both_correct':x?'left_only':y?'right_only':'both_wrong']++;counts[unit].disagreements+=+diff;};
    data.results[split][a].forEach((x,i)=>{const y=data.results[split][b][i];assert.equal(x.id,y.id);assert.deepEqual(x.expected,y.expected);
      add('cases',x.audit.all_facts_correct,y.audit.all_facts_correct,JSON.stringify(x.answer)!==JSON.stringify(y.answer));
      for(const [k,v]of Object.entries(x.expected))add('fields',x.answer[k]===v,y.answer[k]===v,x.answer[k]!==y.answer[k]);
    });
    assert.deepEqual(counts,data.paired[split][a+'_vs_'+b]);
  }
});
test('输入先冻结、validation后不选方案、每个test方案只执行一次',()=>{
  const events=data.access_log,lock=events.findIndex(e=>e.event==='unchanged_methods_locked_before_test');
  assert.ok(lock>0);assert.equal(events[lock].threshold,null);assert.equal(events[lock].selected_winner,null);
  for(const scheme of ['original','permuted','direct']){
    const found=events.flatMap((e,i)=>e.event==='begin_model_forwards'&&e.split==='test'&&e.scheme===scheme?[i]:[]);
    assert.equal(found.length,1);assert.ok(found[0]>lock);
  }
});
test('当前源文件、冻结源码、存档与网页数据各自可对账',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(folder,'evidence/source-sha256.json'))),digest=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  for(const [name,hash]of Object.entries(manifest.current_source_sha256))assert.equal(digest(path.join(root,name)),hash);
  for(const [name,hash]of Object.entries(manifest.evidence_sha256))assert.equal(digest(path.join(folder,'evidence',name)),hash);
  for(const [name,hash]of Object.entries(data.locked.source_sha256))assert.equal(digest(path.join(folder,'evidence/frozen-sources',name)),hash);
  assert.deepEqual(data,JSON.parse(fs.readFileSync(path.join(folder,'evidence/report.json'))));
});
test('机制UI只切换存档；同题比较、双对象、直接文本及原始token可追踪',()=>{
  const make=()=>({events:{},value:'',textContent:'',_html:'',set innerHTML(s){this._html=s;},get innerHTML(){return this._html;},addEventListener(t,f){this.events[t]=f;}});
  const ids=['enc3Lab','enc3Split','enc3Case','enc3Field','enc3Method','enc3Reset','enc3Summary','enc3Comparison','enc3Paired','enc3Candidates','enc3Tokens','enc3Record','enc3Prompt'];
  const els=Object.fromEntries(ids.map(id=>[id,make()])),before=JSON.stringify(data);
  vm.runInNewContext(fs.readFileSync(path.join(root,'assets/evaluation-encoding-ui.js'),'utf8'),{EvaluationEncodingEvidence:data,document:{getElementById:id=>els[id]}});
  assert.match(els.enc3Summary.innerHTML,/没有阈值或赢家选择/);assert.match(els.enc3Comparison.innerHTML,/固定语法规则/);
  els.enc3Split.value='test';els.enc3Split.events.change();assert.match(els.enc3Record.textContent,/Receipt/);
  els.enc3Case.value='8';els.enc3Case.events.change();assert.match(els.enc3Field.innerHTML,/CRATE-/);
  els.enc3Field.value=data.results.test.original[8].requested_keys[1];els.enc3Field.events.change();
  els.enc3Method.value='direct';els.enc3Method.events.change();assert.match(els.enc3Tokens.innerHTML,/EOS/);assert.match(els.enc3Prompt.textContent,/"scheme": "direct"/);
  els.enc3Reset.events.click();assert.equal(els.enc3Split.value,'validation');assert.equal(els.enc3Method.value,'original');
  assert.equal(JSON.stringify(data),before);
});
test('三页旧实验保留，新表格和代码有键盘横滚入口',()=>{
  for(const name of ['long-context.html','llm-evaluation.html','reliability.html']){
    const html=fs.readFileSync(path.join(root,name),'utf8');
    for(const id of ['ep-foundation','ev2-foundation','enc3-foundation','enc3Lab','enc3Split','enc3Case','enc3Field','enc3Method'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
    for(const id of ['enc3Summary','enc3Comparison','enc3Paired','enc3Candidates','enc3Tokens','enc3Record','enc3Prompt'])assert.match(html,new RegExp('id="'+id+'"[^>]*tabindex="0"[^>]*aria-label='));
    assert.match(html,/96\s*次批前向/);assert.match(html,/不沿用\s*v2\s*的\s*0\.35|新旧|不同协议/);assert.match(html,/不能当作自由生成能力/);
  }
});
