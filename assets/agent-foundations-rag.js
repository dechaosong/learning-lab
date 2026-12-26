(function(root){'use strict';
function fusion(a,b,k=60){if(!Number.isFinite(k)||k<0)throw new Error('invalid k');const scores={};[a,b].forEach(list=>list.forEach((id,i)=>{scores[id]=(scores[id]||0)+1/(k+i+1);}));return Object.entries(scores).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));}
function inspect(mode){
  const candidates=mode==='missing'?['old','pickup']:['old','current'];
  const reranked=[candidates[1],candidates[0]];
  const canAnswer=rows=>rows.includes('current');
  return {initial:candidates,reranked,current_evidence_recalled:canAnswer(candidates),can_answer:canAnswer(reranked),
    reading:{top1:canAnswer(candidates.slice(0,1)),top2_all:canAnswer(candidates),top2_rerank_read1:canAnswer(reranked.slice(0,1))},
    reason:mode==='missing'?'重排不添加候选；当前条款缺失，必须拒答或重新检索。':'当前完整条款已在候选中，重排可以把它移到前面。'};
}
const api={fusion,inspect};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FoundationRag=api;
if(typeof document==='undefined')return;const by=id=>document.getElementById(id);function run(){
  const result=inspect(by('afRagMode').value),reading=result.reading,label=ok=>ok?'可回答':'拒答';
  by('afRagReading').textContent='只读首块 → '+label(reading.top1)+' · 原序读两块 → '+label(reading.top2_all)+' · 重排后只读首块 → '+label(reading.top2_rerank_read1);
  by('afRagResult').textContent=JSON.stringify(result,null,2);
}
by('afRagMode').addEventListener('change',run);by('afRagReset').addEventListener('click',()=>{by('afRagMode').value='missing';run();});run();})(typeof globalThis!=='undefined'?globalThis:this);
