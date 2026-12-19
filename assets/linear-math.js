const LinearMath = (() => {
  const data = Object.freeze([-2,-1,0,1,2].map((x,i) => Object.freeze({x,y:[-1.8,-0.6,0.7,1.9,3.3][i]})));
  function evaluate(w,b) {
    const rows=data.map(({x,y})=>{const prediction=w*x+b,error=prediction-y;return {x,y,prediction,error,squared:error*error,weighted:error*x};});
    return {w,b,rows,loss:rows.reduce((s,r)=>s+r.squared,0)/data.length,dw:2*rows.reduce((s,r)=>s+r.weighted,0)/data.length,db:2*rows.reduce((s,r)=>s+r.error,0)/data.length};
  }
  function next(w,b,eta) {const before=evaluate(w,b);return {before,after:evaluate(w-eta*before.dw,b-eta*before.db),eta};}
  const meanX=data.reduce((s,p)=>s+p.x,0)/data.length,meanY=data.reduce((s,p)=>s+p.y,0)/data.length;
  const optimumW=data.reduce((s,p)=>s+(p.x-meanX)*(p.y-meanY),0)/data.reduce((s,p)=>s+(p.x-meanX)**2,0);
  const optimum=evaluate(optimumW,meanY-optimumW*meanX);
  return Object.freeze({data,evaluate,next,optimum});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LinearMath;
