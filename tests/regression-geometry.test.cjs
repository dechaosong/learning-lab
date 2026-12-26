'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const linear=require('../assets/linear-math.js');

test('A.01 a quarter step reaches the optimal slope, then a half step fixes the intercept',()=>{
  const first=linear.next(-.6,2.8,.25).after;
  const second=linear.next(first.w,first.b,.5).after;
  for(const value of [first.w,second.w])assert.ok(Math.abs(value-1.27)<1e-14);
  assert.ok(Math.abs(second.b-.7)<1e-14);
});

test('A.07 each plotted contour first meets its constraint at the marked projection',()=>{
  const svg=fs.readFileSync(require.resolve('../assets/course-figures/cf-a07-penalty.svg'),'utf8');
  const circle=id=>{
    const tag=svg.match(new RegExp('<circle id="'+id+'"[^>]*>'))[0];
    return Object.fromEntries([...tag.matchAll(/(cx|cy|r)="([^"]+)"/g)].map(([,k,v])=>[k,+v]));
  };
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' != '+b);
  assert.ok(svg.includes('M250 162 L380 292 L250 422 L120 292 Z'));
  assert.ok(svg.includes('cx="715" cy="292" r="130"'));
  for(const [name,origin] of [['l1',250],['l2',715]]) {
    const level=circle(name+'-level'),point=circle(name+'-contact');
    near(level.cx-origin,15);near(292-level.cy,155);
    near(Math.hypot(level.cx-point.cx,level.cy-point.cy),level.r);
    const x=point.cx-origin,y=292-point.cy;
    if(name==='l1'){
      near(x,0);near(y,130);
      // The vector from the vertex to the optimum supports the entire diamond.
      for(const [a,b] of [[130,0],[-130,0],[0,-130],[0,130]])
        assert.ok((15-x)*(a-x)+(155-y)*(b-y)<=0);
    } else {
      near(Math.hypot(x,y),130);
      near(level.r+130,Math.hypot(15,155));
      near(x*155,y*15);
    }
  }
});
