'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const cases = require('../assets/compare.js');
const chapters = require('../chapter-status.json');
const read = name => fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');

// Independent references. Check every valid slider value, not just the displayed example.
const expected = {
  '0.01': n => [4,[16,9,4,1,0,1,4,9,16][n-3]],
  'A.06': n => [75,100*3/(n+3)],
  'B.04': n => {
    const f = x => x*x+x;
    return [n+1,(f(n+0.5)-f(n-0.5))];
  },
  'C.02': n => [[100,100,100,75][n-1],[25,50,75,75][n-1]],
  'D.05': n => [5,(2+8*Math.exp(n))/(1+Math.exp(n))],
  'E.01': n => [50,100*(2*n)/(100+2*n)],
  'F.04': n => [13,[17,15,13,11,9,7][n-1]],
  'G.16': n => [1,Array(n+1).fill('same-id').length],
  'G.17': n => [37.5,[25,20,100/3,200/7,37.5][n-4]],
  'G.P1': n => [[8,7,6,5,4,3,2,1,0][n],6],
  'H.P1': n => {
    const p=[20,50,30], q=[20+n,50-n/2,30-n/2];
    const mass = p.map((v,i) => Math.min(v,q[i]));
    const rejected=100-mass.reduce((a,b)=>a+b);
    return [p[0],mass[0]+rejected*p[0]/100];
  },
  'I.06': n => [140,[140,130,120,110,100,100,100,100,100][n/10]],
  'I.08': n => [168/n,(168+6*n)/n],
  'I.10': n => [100-n/6*100,75-n/8*100],
  'I.11': n => [4,((7-4)+(n-7))/2],
  'I.12': n => [n*256,[1024,2048,3072,4096][Math.floor((n-1)/4)]],
  'M.02': n => [3/5,(3*n+4*0)/(Math.hypot(3,4)*Math.hypot(n,0))],
  'P.01': n => [3,[8,20,n].filter(t=>t<=30).length],
};
test('the library links all 18 comparisons to the original lessons', () => {
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(expected).sort());
  const home = read('index.html');
  const links = Array.from(home.matchAll(/href="([^"]+)#compare"><span>([^<]+)<\/span>([^<]+)<\/a>/g));
  assert.deepEqual(links.map(m=>m[2]).sort(), Object.keys(expected).sort());
  for(const [,href,code,title] of links) {
    assert.equal(href,chapters[code].href);
    const page=read(href);
    assert.equal((page.match(/ id="compare"/g)||[]).length,1);
    assert(page.includes('<h2>对照实验 · '+title+'</h2>'));
    assert.match(page,/assets\/compare\.js\?v=[a-f0-9]{12}/);
    assert.match(page,/assets\/compare\.css\?v=[a-f0-9]{12}/);
  }
});
for (const [code,reference] of Object.entries(expected)) {
  test(code+' · numbers, shared scale and boundary cases', () => {
    const [,min,max,start,step,,,,ceiling,run] = cases[code];
    assert(min<=start && start<=max && step>0 && (start-min)%step===0);
    for(let n=min;n<=max;n+=step) {
      const values=run(n);
      assert(values[2].length>12);
      for(const [i,want] of reference(n).entries()) {
        assert(Math.abs(values[i]-want)<1e-9,code+': '+n);
        assert(values[i]>=0 && values[i]<=ceiling);
      }
    }
  });
}
test('transfer questions have independent answer keys, explanations and feedback on every distractor', () => {
  const answers={
    'G.16':[new Set(['A','B','A','C','B','B']).size,'b'],
    'G.17':[2/10,'a'],'G.P1':[6/10,'c'],'H.P1':[.5+.2,'a'],
    'I.06':[170-130,'b'],'I.08':[96/4+16,'c'],'I.10':[(2+1+1)/12,'b'],
    'I.11':[(3+6+6)/3,'a'],'I.12':[(12-8)*256,'c']
  };
  for(const [code,[number,choice]] of Object.entries(answers)) {
    const s=read(chapters[code].href);
    const forms=Array.from(s.matchAll(/<form [^>]*id="transfer-[^"]+" data-answer="([^"]+)" data-explanation="([^"]+)"(?: data-mistakes='[^']+')?>([\s\S]*?)<\/form>/g));
    assert.equal(forms.length,2,code);
    assert.equal(Number(forms[0][1]),number);
    assert.equal(forms[1][1],choice);
    const radios=Array.from(forms[1][3].matchAll(/<input type="radio" [^>]*value="([^"]+)"([^>]*)>/g));
    assert.equal(radios.length,3);
    for(const [,option,attrs] of radios) assert.equal(/data-feedback="[^"]+"/.test(attrs),option!==choice);
  }
});
test('a known error cannot receive credit or shadow a second explanation', () => {
  const mistakes=[];
  for(const {href} of Object.values(chapters)) {
    for (const [form,single,double] of read(href).matchAll(/<form [^>]*data-mistakes=(?:'([^']+)'|"([^"]+)")[^>]*>/g)) {
      const encoded = single || double.replaceAll('&quot;','"');
      const number = Number(form.match(/data-answer="([^"]+)"/)[1]);
      const tolerance = Number(form.match(/data-tolerance="([^"]+)"/)?.[1] ?? .001);
      const seen=[];
      for (const [value,hint] of Object.entries(JSON.parse(encoded))) {
        assert(Number.isFinite(+value) && Math.abs(number-value)>tolerance && hint.length>=10,href);
        assert(seen.every(other=>Math.abs(other-value)>2*tolerance),href);
        seen.push(+value);
      }
      mistakes.push(href);
    }
  }
  assert.equal(mistakes.length,181);
});
