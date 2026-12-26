const {test}=require('node:test'),assert=require('node:assert/strict'),A=require('../assets/recurrent-networks.js');
const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
test('RNN scalar forward and BPTT product agree with independent difference',()=>{const xs=[1,0,-.5,0],w=.8,u=.5,h0=.1,r=A.rnn(xs,w,u,h0);let h=h0;for(const row of r.rows){h=Math.tanh(w*h+u*row.x);near(row.h,h);}const eps=1e-5,high=A.rnn(xs,w,u,h0+eps).rows.at(-1).h,low=A.rnn(xs,w,u,h0-eps).rows.at(-1).h;near(r.dhLastDh0,(high-low)/(2*eps),1e-8);assert.equal(r.rows.at(-1).terminalGradient,1);});
test('zero states can have vanishing or exploding initial-state sensitivity',()=>{for(const w of [.5,2]){const r=A.rnn([0,0,0,0,0,0],w);assert.ok(r.rows.every(x=>x.h===0));near(r.dhLastDh0,w**6);}});
test('gate values are computed and candidate conventions match independent expressions',()=>{const sig=x=>1/(1+Math.exp(-x));const l=A.lstm(.5,.2,-.1);near(l.f,sig(1.3));near(l.i,sig(.24));near(l.o,sig(.29));near(l.g,Math.tanh(.39));near(l.c,l.f*(-.1)+l.i*l.g);near(l.h,l.o*Math.tanh(l.c));const g=A.gru(.5,.2);near(g.r,sig(.26));near(g.z,sig(.2));near(g.n,Math.tanh(.3+sig(.26)*(.16+.1)));near(g.h,(1-g.z)*g.n+g.z*.2);});
test('invalid inputs reject and stable sigmoid avoids overflow',()=>{assert.equal(A.sigmoid(1000),1);assert.equal(A.sigmoid(-1000),0);for(const xs of [[],[NaN],[11],Array(41).fill(0)])assert.throws(()=>A.rnn(xs));assert.throws(()=>A.rnn([1],4));});

test('two-step shared weights and the LSTM gate path agree with independent differences',()=>{
  const derivative=(fn,x,h=1e-5)=>(fn(x+h)-fn(x-h))/(2*h);
  const sigmoid=x=>1/(1+Math.exp(-x));
  const r1=w=>Math.tanh(.5*w+.5),c1=sigmoid(.45)*Math.tanh(.8);
  const h1=c=>sigmoid(.6)*Math.tanh(c);
  const complete=A.twoStepPaths(false),cut=A.twoStepPaths(true);
  for(const detach of [true,false]){
    const [r,l]=detach?cut:complete;
    const r2=w=>Math.tanh(w*r1(detach ? .8 : w));
    const c2=c=>{
      const h=h1(detach?c1:c);
      return sigmoid(.5*h+1)*c+sigmoid(-.3*h)*Math.tanh(.2*h);
    };
    near(r.start,r1(.8));near(r.end,r2(.8));
    near(l.start,c1);near(l.end,c2(c1));
    near(r.total,derivative(r2,.8),1e-9);
    near(l.total,derivative(c2,c1),1e-9);
    for(const row of [r,l]){
      near(row.total,row.direct+row.via);
      if(detach)assert.equal(row.via,0);else assert.ok(row.via>0);
    }
  }
  assert.equal(A.rnn(Array(7).fill(0),-2).dhLastDh0,-128);
});
