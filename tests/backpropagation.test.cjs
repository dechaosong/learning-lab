'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require.resolve('../backpropagation.html'),'utf8');

test('preset, forward, back, reset and kink checks reveal only the current stage',()=>{
  const nodes=new Map();
  function getElementById(id){
    if(!nodes.has(id))nodes.set(id,{style:{},value:'2',listeners:{},
      addEventListener(name,fn){this.listeners[name]=fn;},
      fire(name='click',e){this.listeners[name](e);}
    });
    return nodes.get(id);
  }
  const document={getElementById,querySelectorAll:()=>[],addEventListener(){}};
  const ctx=vm.createContext({document,window:{addEventListener(){}}});
  for(const id of ['backprop-core','backprop-ui']){
    const script=html.split('<script id="'+id+'">')[1].split('</script>')[0];
    vm.runInContext(script,ctx);
  }
  const $=getElementById;
  const switchTo=value=>$('graphPreset').fire('change',{target:{value}});
  const observation=()=>$('graphObservation').innerHTML;
  assert.match(observation(),/先预测/);assert.doesNotMatch(observation(),/0\.5/);
  switchTo('inactive');
  assert.doesNotMatch(observation(),/−10|−5/);
  $('graphForward').fire();assert.match(observation(),/12\.5/);
  assert.doesNotMatch(observation(),/−10|−5/);
  $('graphFinish').fire();assert.match(observation(),/−10.*−5/);
  $('graphPrev').fire();assert.doesNotMatch(observation(),/−10|−5/);
  $('graphReset').fire();assert.match(observation(),/先预测/);
  switchTo('kink');
  for(let i=0;i<6;i++)$('graphNext').fire();
  assert.equal($('kinkSides').hidden,true);
  $('graphNext').fire();assert.equal($('kinkSides').hidden,false);
  assert.match($('kinkSides').textContent,/-9\.99996/);
  $('runGradientCheck').fire();
  assert.match($('gradientCheckResult').innerHTML,/-9\.99996.*-4\.99999/);
});
