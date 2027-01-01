(function(root){
'use strict';
const vocabulary=['猫','追','狗'];
const sentences=[['猫','追','狗'],['狗','追','猫']];
function represent(tokens,mode='bag'){
 if(mode!=='bag'&&mode!=='bigram')throw Error('未知表示');
 const counts={};
 if(mode==='bag')tokens.forEach(word=>{counts[word]=(counts[word]||0)+1;});
 else tokens.slice(1).forEach((word,i)=>{const pair=tokens[i]+' → '+word;counts[pair]=(counts[pair]||0)+1;});
 return counts;
}
function compare(mode){
 const left=represent(sentences[0],mode),right=represent(sentences[1],mode);
 const keys=[...new Set([...Object.keys(left),...Object.keys(right)])].sort();
 return {left,right,same:keys.every(key=>(left[key]||0)===(right[key]||0))};
}
const api={represent,compare};root.NLPLineage=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);let reversed=false;
if ($('historyGuide') && new URLSearchParams(root.location.search).get('preview')==='1') $('historyGuide').search='?preview=1';
const box=(x,y,w,label,kind='')=>`<g class="nl-node ${kind}"><rect x="${x}" y="${y}" width="${w}" height="50" rx="9"/><text x="${x+w/2}" y="${y+31}" text-anchor="middle">${label}</text></g>`;
function render(){
 const mode=$('nlMode').value,words=sentences[Number(reversed)],counts=represent(words,mode),result=compare(mode);
 const tokenXs=[60,285,510],targetXs=[60,285,510];
 let parts=[`<title>当前句子${words.join('')}，${mode==='bag'?'合并进词频桶':'保留相邻转移'}的实际计数图</title><defs><marker id="nl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z"/></marker></defs><text x="20" y="24">输入顺序</text>`];
 words.forEach((word,i)=>parts.push(box(tokenXs[i],42,150,`${i+1} · ${word}`)));
 if(mode==='bag'){
  words.forEach((word,i)=>{const target=vocabulary.indexOf(word);parts.push(`<path class="nl-edge" d="M${tokenXs[i]+75} 95 C${tokenXs[i]+75} 135,${targetXs[target]+75} 159,${targetXs[target]+75} 194" marker-end="url(#nl-arrow)"/>`);});
  vocabulary.forEach((word,i)=>parts.push(box(targetXs[i],200,150,`${word} × ${counts[word]||0}`,'nl-result')));
  parts.push('<text x="360" y="292" text-anchor="middle">交换“猫”和“狗”：桶里的计数完全相同</text>');
 }else{
  parts.push('<path class="nl-edge" d="M210 67L280 67" marker-end="url(#nl-arrow)"/><path class="nl-edge" d="M435 67L505 67" marker-end="url(#nl-arrow)"/>');
  parts.push('<path class="nl-edge" d="M240 91L200 194" marker-end="url(#nl-arrow)"/><path class="nl-edge" d="M465 91L510 194" marker-end="url(#nl-arrow)"/>');
  parts.push(box(85,200,235,`${words[0]} → ${words[1]} × 1`,'nl-result'),box(395,200,235,`${words[1]} → ${words[2]} × 1`,'nl-result'));
  parts.push('<text x="360" y="292" text-anchor="middle">原句　猫 → 追、追 → 狗　　　换位　狗 → 追、追 → 猫</text>');
 }
 $('nlPath').innerHTML=parts.join('');
 $('nlSentence').textContent=words.join(' ');
 $('nlSwap').setAttribute('aria-pressed',String(reversed));
 $('nlConclusion').textContent=(result.same?'两句话得到相同表示，仅靠词频无法分辨“谁追谁”。':'两句话得到不同表示，相邻词对保留了局部语序。');
 $('nlCounts').textContent=JSON.stringify({original:result.left,reversed:result.right,same:result.same},null,2);
}
$('nlSwap').addEventListener('click',()=>{reversed=!reversed;render();});
$('nlMode').addEventListener('change',render);
$('nlReset').addEventListener('click',()=>{reversed=false;$('nlMode').value='bag';render();});render();
})(typeof globalThis!=='undefined'?globalThis:window);
