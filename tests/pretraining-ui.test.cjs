'use strict';
// Contract tests for the real UI script using the real core and checkpoint.
// This deliberately small DOM double reads IDs/initial values/options from HTML.
// It models select-value matching, disabled native clicks, input/change events,
// and a deterministic timeout queue. It does NOT render HTML, implement native
// constraint validation/focus/accessibility, or model wall-clock scheduling.
// In particular, synchronous forward/backward work cannot be interrupted here
// (or by a browser click); pause is checked between completed updates. Browser
// layout, native input behavior and actual event responsiveness need UI review.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const P=require('../assets/pretraining-core.js');
const C=require('../assets/decoder-core.js');
const pretrained=require('../assets/tiny-pretrained.js');
const html=fs.readFileSync(path.join(__dirname,'../pretraining.html'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'../assets/pretraining.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name);}

function harness(){
  const elements=new Map();
  for(const [,tag,id] of html.matchAll(/<([a-z][\w-]*)\b[^>]*\bid="([^"]+)"[^>]*>/gi)){
    assert(!elements.has(id),'duplicate ID '+id);
    const opening=html.match(new RegExp('<'+tag+'\\b[^>]*\\bid="'+id+'"[^>]*>'))[0];
    const listeners=new Map();
    elements.set(id,{
      tagName:tag.toUpperCase(),value:(opening.match(/\bvalue="([^"]*)"/)||[])[1]||'',
      disabled:/\sdisabled(?:\s|=|>)/.test(opening),hidden:/\shidden(?:\s|=|>)/.test(opening),
      textContent:'',innerHTML:'',
      addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},
      dispatch(type){for(const fn of listeners.get(type)||[])fn({type,target:this});}
    });
  }
  for(const [,id,body] of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)){
    const options=[...body.matchAll(/<option\b([^>]*)>/g)].map(([,attrs])=>({value:(attrs.match(/\bvalue="([^"]*)"/)||[])[1],selected:/\bselected\b/.test(attrs)}));
    let selected=(options.find(o=>o.selected)||options[0]).value;
    Object.defineProperty(elements.get(id),'value',{get(){return selected;},set(value){selected=options.some(o=>o.value===String(value))?String(value):'';}});
  }
  const get=id=>{assert(elements.has(id),'UI requested missing HTML ID '+id);return elements.get(id);};
  const calls={create:0,restore:0,serialize:0,gradients:0,commit:0,compare:0,generate:0};
  const commits=[];
  const api={...P,
    createSession(...args){calls.create++;return P.createSession(...args);},
    restore(...args){calls.restore++;return P.restore(...args);},
    serialize(...args){calls.serialize++;return P.serialize(...args);},
    gradients(...args){calls.gradients++;return P.gradients(...args);},
    commitStep(...args){calls.commit++;const result=P.commitStep(...args);commits.push(clone(result));return result;},
    compareRestore(...args){calls.compare++;return P.compareRestore(...args);},
    generate(...args){calls.generate++;return P.generate(...args);}
  };
  let timerID=0;
  const timers=new Map();
  const context={PretrainingCore:api,DecoderCore:C,TinyPretrained:pretrained,
    Lesson:{escape:value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))},
    document:{getElementById:get},
    setTimeout(fn,delay){assert(delay>=0);timers.set(++timerID,fn);return timerID;},
    clearTimeout(id){timers.delete(id);}
  };
  vm.createContext(context);vm.runInContext(script,context,{filename:'assets/pretraining.js'});
  function click(id){const el=get(id);if(el.disabled)return false;el.dispatch('click');return true;}
  function change(id,value,event='input'){const el=get(id);assert(!el.disabled,'cannot edit disabled '+id);el.value=String(value);el.dispatch(event);}
  function tick(){const entry=timers.entries().next();if(entry.done)return false;const [id,fn]=entry.value;timers.delete(id);fn();return true;}
  function drain(){let count=0;while(tick()){count++;assert(count<=121,'timer loop did not terminate');}return count;}
  function save(){assert(click('pretrainSave'),'cannot snapshot partial/running UI');assert.equal(get('pretrainError').hidden,true,get('pretrainError').textContent);return JSON.parse(get('pretrainCheckpoint').value);}
  function importState(state,weightsOnly=false){change('pretrainCheckpoint',P.serialize(state));assert(click(weightsOnly?'pretrainWeights':'pretrainRestore'));assert.equal(get('pretrainError').hidden,true,get('pretrainError').textContent);}
  function completeOne(){for(let i=0;i<4;i++)assert(click('pretrainNext'));}
  return {get,click,change,tick,drain,save,importState,completeOne,calls,commits,timers};
}

test('initial state is random step zero while the textarea holds the shipped 60-step snapshot',()=>{
  const h=harness();
  assert.equal(JSON.parse(h.get('pretrainCheckpoint').value).step,60);
  assert.match(h.get('pretrainStage').textContent,/已完成 0 次更新/);
  assert.equal(h.calls.commit,0);assert.equal(h.calls.gradients,0);
  assert.deepEqual(h.save(),P.createSession());
});

test('four phases reveal batch, forward, gradient, then one committed update',()=>{
  const h=harness(),expectedBatch=P.planBatch(P.createSession());
  h.click('pretrainNext');assert.match(h.get('pretrainStage').textContent,/已取 batch/);
  for(const i of expectedBatch.indices)assert(h.get('pretrainBatchRows').innerHTML.includes('T'+(i+1)));
  assert(h.get('pretrainForward').hidden);assert(h.get('pretrainGradients').hidden);assert.equal(h.calls.gradients,0);
  h.click('pretrainNext');assert.equal(h.get('pretrainForward').hidden,false);
  assert.match(h.get('pretrainForward').textContent,/有效目标=8/);assert.equal(h.calls.gradients,0);
  h.click('pretrainNext');assert.equal(h.calls.gradients,1);assert.equal(h.calls.commit,0);
  assert.equal(h.get('pretrainGradients').hidden,false);assert(h.get('pretrainUpdate').hidden);
  h.click('pretrainNext');assert.equal(h.calls.commit,1);assert.equal(h.get('pretrainUpdate').hidden,false);
  assert.match(h.get('pretrainUpdate').textContent,/第 1 步 η=0\.006000/);
  assert.match(h.get('pretrainStage').textContent,/已完成 1 次更新/);
  assert.deepEqual(h.commits[0].stats.indices,expectedBatch.indices);
  assert.deepEqual(h.save(),h.commits[0].state);
});

test('all partial phases lock saving, import, config changes and automatic runs',()=>{
  const h=harness(),original=h.get('pretrainCheckpoint').value;
  const controls=['pretrainSave','pretrainRestore','pretrainWeights','pretrainCompare','pretrainApply','pretrainRun'];
  for(let phase=1;phase<=3;phase++){
    h.click('pretrainNext');const before=clone(h.calls);
    for(const id of controls){assert(h.get(id).disabled,id+' at phase '+phase);assert.equal(h.click(id),false);}
    for(const id of ['pretrainMode','pretrainSeed','pretrainRate','pretrainMomentum','pretrainWarmup','pretrainClip','pretrainBatchSize','pretrainFit'])assert(h.get(id).disabled,id);
    assert.equal(h.get('pretrainCheckpoint').value,original);assert.deepEqual(h.calls,before);
  }
  h.click('pretrainNext');for(const id of controls)assert.equal(h.get(id).disabled,false,id);
  assert.equal(h.save().step,1);
});

test('only-evaluate preserves weights, optimizer, sampler, step and update history',()=>{
  const h=harness();h.completeOne();const before=h.save(),history=h.get('pretrainHistory').innerHTML,calls=clone(h.calls);
  h.change('pretrainMode','eval','change');
  assert(h.get('pretrainNext').disabled);assert(h.get('pretrainRun').disabled);
  assert.equal(h.click('pretrainNext'),false);assert.equal(h.click('pretrainRun'),false);
  assert(h.click('pretrainEvaluate'));assert.match(h.get('pretrainStage').textContent,/未创建反向图/);
  assert.deepEqual(h.save(),before);assert.equal(h.calls.gradients,calls.gradients);assert.equal(h.calls.commit,calls.commit);
  assert.equal(h.get('pretrainHistory').innerHTML,history);assert.equal(h.timers.size,0);
});

test('configuration edits are staged until apply creates a new session',()=>{
  const h=harness();h.completeOne();const before=h.save();
  h.change('pretrainRate','0.1');h.change('pretrainSeed','17');
  assert.deepEqual(h.save(),before);assert.match(h.get('pretrainActive').textContent,/ηmax=0\.03/);
  h.click('pretrainApply');const after=h.save();
  assert.equal(after.step,0);assert.equal(after.config.rate,.1);assert.equal(after.config.seed,17);
  assert(after.optimizer.velocity.every(x=>x===0));assert.notDeepEqual(after.model,before.model);
});

test('valid imported fractional momentum and non-preset warmup remain visible and reusable',()=>{
  const h=harness(),imported=P.createSession({momentum:.5,warmup:7});
  assert.equal(h.get('pretrainMomentum').tagName,'INPUT');assert.equal(h.get('pretrainWarmup').tagName,'INPUT');
  h.importState(imported);
  assert.equal(h.get('pretrainMomentum').value,'0.5');assert.equal(h.get('pretrainWarmup').value,'7');
  assert.deepEqual(h.save(),imported);h.click('pretrainApply');
  assert.deepEqual(h.save(),imported);
});

test('editing checkpoint invalidates its old comparison but does not load its contents',()=>{
  const h=harness();h.click('pretrainCompare');
  assert.equal(h.get('pretrainRestoreComparison').hidden,false);
  assert.match(h.get('pretrainRestoreComparison').textContent,/第 60 步/);
  const creates=h.calls.create,restores=h.calls.restore;
  h.change('pretrainCheckpoint',P.serialize(P.createSession({seed:7})));
  assert(h.get('pretrainRestoreComparison').hidden);assert.match(h.get('pretrainCheckpointStatus').textContent,/尚未验证/);
  assert.equal(h.calls.create,creates);assert.equal(h.calls.restore,restores);
  assert.deepEqual(h.save(),P.createSession());
});

test('full restore preserves the checkpoint and weights-only resets training state',()=>{
  const h=harness();h.importState(pretrained);assert.deepEqual(h.save(),pretrained);
  h.importState(pretrained,true);const loaded=h.save(),expected=P.createSession(pretrained.config);
  assert.deepEqual(loaded.model,pretrained.model);assert.deepEqual(loaded.config,pretrained.config);
  assert.equal(loaded.step,0);assert.deepEqual(loaded.optimizer,expected.optimizer);assert.deepEqual(loaded.sampler,expected.sampler);
  assert.match(h.get('pretrainGeneration').textContent,/第 0 步/);
});

test('malformed checkpoint and invalid staged configuration leave the current session intact',()=>{
  const h=harness();h.completeOne();const before=h.save();
  h.change('pretrainCheckpoint','{invalid');h.click('pretrainRestore');assert.equal(h.get('pretrainError').hidden,false);
  assert.deepEqual(h.save(),before);
  h.change('pretrainRate','');h.click('pretrainApply');assert.match(h.get('pretrainError').textContent,/空值/);
  assert.deepEqual(h.save(),before);
});

test('continuous run performs exactly twenty completed updates and stops scheduling',()=>{
  const h=harness();h.click('pretrainRun');assert.equal(h.calls.commit,1);assert.equal(h.timers.size,1);
  assert(h.get('pretrainSave').disabled);assert(h.get('pretrainRestore').disabled);assert(h.get('pretrainMode').disabled);
  assert.equal(h.drain(),19);assert.equal(h.calls.commit,20);assert.equal(h.save().step,20);
  assert.equal(h.timers.size,0);assert(h.get('pretrainPause').disabled);assert.equal(h.get('pretrainRun').disabled,false);
});

test('pause cancels the pending tick at an update boundary; resumed run starts one timer chain',()=>{
  const h=harness();h.click('pretrainRun');assert.equal(h.calls.commit,1);
  h.click('pretrainPause');assert.equal(h.timers.size,0);assert.equal(h.tick(),false);assert.equal(h.calls.commit,1);
  assert.equal(h.save().step,1);assert.equal(h.get('pretrainSave').disabled,false);
  h.click('pretrainRun');assert.equal(h.calls.commit,2);assert.equal(h.timers.size,1);
  assert.equal(h.drain(),19);assert.equal(h.save().step,21);assert.equal(h.timers.size,0);
});

test('120-step ceiling stops further UI updates and permits saving',()=>{
  const h=harness();
  // Construct a valid boundary fixture. Training correctness and historical
  // consistency are core-test concerns; this test isolates the UI step cap.
  const fixture=clone(pretrained);fixture.step=119;
  h.importState(fixture);h.click('pretrainRun');
  assert.equal(h.calls.commit,1);assert.equal(h.timers.size,0);
  assert(h.get('pretrainNext').disabled);assert(h.get('pretrainRun').disabled);assert(h.get('pretrainPause').disabled);
  assert.equal(h.click('pretrainNext'),false);assert.equal(h.click('pretrainRun'),false);
  assert.equal(h.save().step,120);assert.equal(h.calls.commit,1);
  h.click('pretrainCompare');
  assert.match(h.get('pretrainRestoreComparison').textContent,/120 步.*119 步/);
  assert.equal(h.get('pretrainRestoreComparison').hidden,false);
  assert.equal(h.calls.commit,1);
});

test('generation is read-only and any subsequent update invalidates its displayed result',()=>{
  const h=harness(),before=h.save();h.click('pretrainGenerate');
  assert.match(h.get('pretrainGeneration').textContent,/贪心轨迹/);assert(h.get('pretrainGenerationRows').innerHTML.includes('<table'));
  assert.deepEqual(h.save(),before);h.completeOne();
  assert.match(h.get('pretrainGeneration').textContent,/第 1 步/);assert.equal(h.get('pretrainGenerationRows').innerHTML,'');
});

console.log(`pretraining-ui: ${passed} VM UI contract checks passed; real browser rendering and native validity are not simulated.`);
