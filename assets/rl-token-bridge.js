(function(root){'use strict';
function gae(rewards,values,gamma,lambda,bootstrap=0){if(rewards.length!==values.length||!Number.isFinite(lambda)||lambda<0||lambda>1)throw new Error('GAE输入无效');let next=bootstrap,carry=0;const result=Array(rewards.length);for(let t=rewards.length-1;t>=0;t--){const delta=rewards[t]+gamma*next-values[t];carry=delta+gamma*lambda*carry;result[t]=carry;next=values[t];}return result;}
function reduction(longLength){if(!Number.isInteger(longLength)||longLength<1||longLength>8)throw new Error('长度需为1–8');return {responseMean:(-2.4+1.6)/2,tokenMean:(-2.4+longLength*1.6)/(1+longLength),lengths:[1,longLength]};}
function variance(core,n){if(![1,8,32].includes(n))throw new Error('固定N无效');const results={zero:[],value:[]};for(let seed=0;seed<128;seed++){const rng=core.rng((7+Math.imul(seed,2654435761))>>>0),batch=Array.from({length:n},()=>core.sample([0,0,0],.8,'sequence',rng));for(const mode of ['zero','value'])results[mode].push(core.estimate(batch,[0,0,0],.8,'sequence',mode).gradient[0]);}const stats={};for(const mode of ['zero','value']){const values=results[mode],mean=values.reduce((a,b)=>a+b,0)/values.length;stats[mode]={mean,variance:values.reduce((sum,x)=>sum+(x-mean)**2,0)/values.length};}return {results,stats,analytic:-.05,n,seeds:128};}
const api={gae,reduction,variance};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RLTokenBridge=api;if(typeof document==='undefined')return;const by=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
if (by('rlVarianceN')) {
  // At the root the score is ±0.5. With γ=0.8 the largest return is
  // 1 + 0.8 × 4 = 4.2. The baseline is also in that interval.
  const x = gradient => 40 + (gradient + 2.2) / 4.4 * 620;
  const svg = by('rlVariancePlot');
  function draw(tag, attrs, text) {
    const node = document.createElementNS(NS,tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    if (text) node.textContent = text;
    svg.append(node);
  }
  function run() {
    const r = variance(root.RLFoundations,Number(by('rlVarianceN').value));
    const describe = mode => `均值 ${r.stats[mode].mean.toFixed(4)}，跨种子方差 ${r.stats[mode].variance.toFixed(4)}`;
    by('rlVarianceSummary').textContent =
      `128 个固定种子，每批 N = ${r.n}。无基线时${describe('zero')}。用状态价值作基线时${describe('value')}。`;
    svg.replaceChildren();
    for (const tick of [-2,-1,0,1,2]) {
      draw('line',{x1:x(tick),y1:12,x2:x(tick),y2:137,stroke:'#dbe5ee'});
      draw('text',{x:x(tick),y:151,'text-anchor':'middle','font-size':12},String(tick));
    }
    draw('line',{x1:x(r.analytic),y1:12,x2:x(r.analytic),y2:137,stroke:'#b84b32','stroke-width':2});
    ['zero','value'].forEach((mode,index)=>{
      draw('text',{x:12,y:25+index*68,'font-size':13},mode==='zero'?'无基线':'状态价值基线');
      r.results[mode].forEach((v,i)=>draw('circle',{
        cx:x(v),cy:47+index*68+(i%7-3)*2,r:2,fill:index?'#20815b':'#3976b8',opacity:.55
      }));
    });
    draw('text',{x:40,y:173,'font-size':12},'固定横轴 [−2.2, 2.2]　红线为解析梯度 −0.05，点为每批估计');
  }
  by('rlVarianceN').addEventListener('change',run);
  run();
}
if(by('ppoGaeLambda')){const run=()=>{const lambda=Number(by('ppoGaeLambda').value),values=gae([0,1],[.4,.6],.9,lambda);by('ppoGaeResult').textContent=`λ=${lambda}：Â₀=${values[0].toFixed(3)}，Â₁=${values[1].toFixed(3)}。旧V与轨迹固定；这里不更新critic。`;};by('ppoGaeLambda').addEventListener('change',run);run();}
if(by('grTokenLength')){const run=()=>{const r=reduction(Number(by('grTokenLength').value));by('grReductionResult').textContent=`两条响应长度 ${r.lengths.join(' / ')}；先逐响应均值再平均：loss=${r.responseMean.toFixed(3)}；全局Token平均：loss=${r.tokenMean.toFixed(3)}。分母改变，目标可改变符号；不是模型质量分数。`;};by('grTokenLength').addEventListener('change',run);run();}
})(typeof globalThis!=='undefined'?globalThis:this);
