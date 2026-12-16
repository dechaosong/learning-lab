(function(root){'use strict';function parse(text){const ids=[...text.matchAll(/(?<![A-Za-z0-9])QH\d{2}(?![A-Za-z0-9])/g)].map(x=>x[0]);
// Include numeric separators and full-width signs locally; never normalize the request or price a suffix.
const amounts=[...text.matchAll(/(?<![A-Za-z\p{Nd}_.．])([+\-−＋－]?\s*\p{Nd}[A-Za-z\p{Nd}_.．+\-−＋－/／]*(?:(?:\s*[,，.．/／]\s*|\s+)\p{Nd}[A-Za-z\p{Nd}_.．+\-−＋－/／]*)*)\s*本/gu)].map(x=>x[1].trim());
if(new Set(ids).size>1||amounts.length>1)throw new Error('请求含多个书号或数量，需要澄清');
let quantity=null;
if(amounts.length){
 if(!/^[0-9]+$/.test(amounts[0]))throw new Error('数量写法不支持：请明确填写 1–10 的十进制整数本数，不能截取数值尾部');
 quantity=Number(amounts[0]);
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>10)throw new Error('数量超出范围：本练习只支持 1–10 本');
}
return {book_id:ids[0]||'UNKNOWN',quantity};}function propose(text){const fields=parse(text),catalog={QH01:3900,QH02:4600,QH03:null},price=catalog[fields.book_id],known=Number.isInteger(price)&&Number.isInteger(fields.quantity)&&fields.quantity>=1&&fields.quantity<=10;return {parsed:fields,candidate:{...fields,total_fen:known?price*fields.quantity:null,status:known?'quoted':'need_info'},execution_count:0};}const api={parse,propose};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FoundationApplication=api;if(typeof document==='undefined')return;const by=id=>document.getElementById(id);if(!by('afParse'))return;function run(){try{by('afParsed').textContent=JSON.stringify(propose(by('afQuestion').value),null,2);}catch(e){by('afParsed').textContent=e.message;}}by('afParse').addEventListener('click',run);by('afReset').addEventListener('click',()=>{by('afQuestion').value='请报价 QH02 3 本，只算书款。';run();});by('afQuestion').addEventListener('input',()=>{by('afParsed').textContent='输入已改变，先重新解析；旧结果不沿用。';});run();})(typeof globalThis!=='undefined'?globalThis:this);
