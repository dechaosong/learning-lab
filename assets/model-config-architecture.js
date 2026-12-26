(function(root){'use strict';
const snapshot=typeof module==='object'&&module.exports?require('./model-config-snapshot.js'):root.ModelConfigSnapshot;
function ledger(c=snapshot.config,{batch=1,tokens=128,bytes=2}={}){
 for(const key of ['hidden_size','num_attention_heads','num_key_value_heads','intermediate_size','num_hidden_layers','vocab_size','max_position_embeddings'])if(!Number.isSafeInteger(c[key])||c[key]<=0)throw new RangeError('配置必须为正安全整数：'+key);
 for(const [key,x] of Object.entries({batch,tokens,bytes}))if(!Number.isSafeInteger(x)||x<=0)throw new RangeError('输入必须为正安全整数：'+key);
 const D=c.hidden_size,H=c.num_attention_heads,K=c.num_key_value_heads,F=c.intermediate_size,L=c.num_hidden_layers,V=c.vocab_size;
 if(D%H||H%K||tokens>c.max_position_embeddings)throw new RangeError('要求 D 能被 H 整除、H 能被 KV 头数整除，且 T 不超过配置长度。');
 if(typeof c.tie_word_embeddings!=='boolean')throw new RangeError('tie_word_embeddings 必须为布尔值');
 const d=D/H,kv=K*d;
 const attention=2*D*D+2*D*kv+D+2*kv,ffn=3*D*F,norm=2*D,perLayer=attention+ffn+norm,embedding=V*D,head=c.tie_word_embeddings?0:V*D,total=embedding+L*perLayer+D+head;
 if(!Number.isSafeInteger(total))throw new RangeError('参数计数超出安全整数范围');
 const cache=2n*BigInt(batch)*BigInt(L)*BigInt(tokens)*BigInt(K)*BigInt(d)*BigInt(bytes);
 return {D,H,K,F,L,V,d,group:H/K,attention,ffn,norm,perLayer,embedding,head,finalNorm:D,total,cacheBytes:cache.toString(),q:[batch,H,tokens,d],kv:[batch,K,tokens,d],scores:[batch,H,tokens,tokens],logits:[batch,tokens,V],weightBytes:(BigInt(total)*BigInt(bytes)).toString()};
}
if(typeof module==='object'&&module.exports)module.exports={ledger,snapshot};
if(typeof document!=='undefined'&&document.getElementById('configKV')){
 const $=x=>document.getElementById(x);let stage=0;
 function render(){try{const c={...snapshot.config,num_key_value_heads:Number($('configKV').value),tie_word_embeddings:$('configTie').checked},r=ledger(c,{batch:Number($('configBatch').value),tokens:Number($('configLength').value),bytes:2});
 const altered=c.num_key_value_heads!==2||!c.tie_word_embeddings;
 $('configStatus').textContent=(altered?'对比假设配置（非官方检查点结构）：':'官方固定结构（仅调整工作负载 B / T）：')+'共 14 个 Q 头，每 '+r.group+' 个 Q 头共享 1 组 KV。已展开 '+(stage+1)+'/4 项。'+(stage<3?'再点 '+(3-stage)+' 次“下一项”查看字节数。':'');
 const [, , length] = r.q;
 $('configShapes').innerHTML = `<svg viewBox="0 0 400 106" role="img" aria-label="整段查询有 T 行，单步只有一行">
   <rect x="30" y="6" width="76" height="76" fill="#dbeafe"/>
   <path d="M30 6V82H106Z" fill="#3871a3"/>
   <rect x="235" y="65" width="76" height="17" fill="#21816c"/>
   <g font-size="13" text-anchor="middle" fill="currentColor">
   <text x="80" y="100">整段 ${length} × ${length}</text>
   <text x="273" y="100">解码 1 × ${length}</text>
   <text x="273" y="36">含当前键，共 ${length} 列</text></g></svg>
   <p>每头的深色区域表示因果掩码下的可读范围；解码单行假定前面已有 ${length - 1} 个历史位置。</p>
   ${stage >= 1 ? '<p><mark>RMSNorm 896</mark> → 注意力与残差 → <mark>RMSNorm 896</mark> → 门控前馈与残差</p>' : ''}`;
 $('configResult').textContent=['1. 张量形状：Q '+JSON.stringify(r.q)+'；KV '+JSON.stringify(r.kv)+'；scores '+JSON.stringify(r.scores)+'；logits '+JSON.stringify(r.logits),'2. 单层参数：Attention '+r.attention.toLocaleString()+' + 门控 FFN '+r.ffn.toLocaleString()+' + 两个 RMSNorm '+r.norm+' = '+r.perLayer.toLocaleString(),'3. 唯一参数：embedding '+r.embedding.toLocaleString()+' + '+r.L+' 层 + finalNorm '+r.finalNorm+' + 独立 head '+r.head.toLocaleString()+' = '+r.total.toLocaleString(),'4. 理论字节（BF16）：权重 '+r.weightBytes+' bytes；未展开 KV 缓存 '+r.cacheBytes+' bytes（不含激活、临时缓冲与分配器开销）。'].slice(0,stage+1).join('\n');
 }catch(e){$('configShapes').textContent='';$('configStatus').textContent=e.message;$('configResult').textContent='无有效结果；请修复输入。';} $('configNext').disabled=stage===3;}
 ['configKV','configTie','configBatch','configLength'].forEach(id=>$(id).addEventListener('change',()=>{stage=0;render();}));$('configNext').addEventListener('click',()=>{stage=Math.min(3,stage+1);render();});$('configReset').addEventListener('click',()=>{$('configKV').value='2';$('configTie').checked=true;$('configBatch').value='1';$('configLength').value='128';stage=0;render();});render();
}
})(typeof globalThis!=='undefined'?globalThis:this);
