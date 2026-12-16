(function (root) {
  'use strict';
  // 原创教学数据：x 为人工语义特征，b 为固定行为模型分数，均非真实 LLM 输出。
  const ITEMS = Object.freeze([
    {id:'A',title:'星空旅行',x:[.9,.1],b:.7,code:['0','0']},
    {id:'B',title:'科普漫画',x:[.6,.4],b:.8,code:['0','1']},
    {id:'C',title:'深空观察',x:[1,0],b:.8,code:['1','0']},
    {id:'D',title:'山城故事',x:[.1,.9],b:.1,code:['1','1']},
    {id:'E',title:'花园随笔',x:[.05,.95],b:.15,code:['1','2']}
  ].map(item=>Object.freeze({...item,x:Object.freeze(item.x),code:Object.freeze(item.code)})));
  const DEFAULTS = Object.freeze({query:'science',alpha:.5,temperature:.35,pool:'all',beamWidth:1});
  const QUERIES = Object.freeze({science:Object.freeze([1,0]),story:Object.freeze([0,1])});
  const compareText = (a,b)=>a<b?-1:a>b?1:0;
  // 每个比较量先取小数点后 12 位的整数键，再按物品 ID（内部节点按编码）升序。
  const key = value=>Math.round(value*1e12);
  const codeKey = code=>code.join('/');
  function numeric(raw,name,min,max,integer) {
    if(typeof raw==='string') {
      if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()))throw new Error(name+'必须是有限十进制数值');
      raw=Number(raw.trim());
    }
    if(typeof raw!=='number'||!Number.isFinite(raw)||raw<min||raw>max||integer&&!Number.isInteger(raw))throw new Error(name+'必须在 '+min+'–'+max+(integer?' 的整数范围内':' 范围内'));
    return raw;
  }
  function config(raw={}) {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('配置必须是对象');
    if(Object.keys(raw).some(k=>!Object.hasOwn(DEFAULTS,k)))throw new Error('配置包含未知字段');
    const c={...DEFAULTS,...raw};
    if(!Object.hasOwn(QUERIES,c.query))throw new Error('查询必须为 science 或 story');
    if(!['all','withoutC','empty'].includes(c.pool))throw new Error('候选池必须为 all、withoutC 或 empty');
    c.alpha=numeric(c.alpha,'融合系数',0,1,false);
    c.temperature=numeric(c.temperature,'温度',.05,2,false);
    c.beamWidth=numeric(c.beamWidth,'Beam 宽度',1,5,true);
    return c;
  }
  function validateCatalog(items) {
    if(!Array.isArray(items))throw new Error('物品目录必须是数组');
    const ids=new Set(),codes=new Set();
    for(const item of items) {
      if(!item||typeof item!=='object'||typeof item.id!=='string'||!item.id.trim()||typeof item.title!=='string'||!item.title.trim())throw new Error('物品必须有非空 ID 和标题');
      if(ids.has(item.id))throw new Error('重复物品 ID：'+item.id);
      ids.add(item.id);
      if(!Array.isArray(item.x)||item.x.length!==2||[0,1].some(i=>typeof item.x[i]!=='number'||!Number.isFinite(item.x[i])||item.x[i]<0||item.x[i]>1))throw new Error('人工语义向量必须含两个 0–1 有限数值');
      if(typeof item.b!=='number'||!Number.isFinite(item.b)||item.b<0||item.b>1)throw new Error('行为分数必须是 0–1 有限数值');
      if(!Array.isArray(item.code)||item.code.length!==2||[0,1].some(i=>typeof item.code[i]!=='string'||!/^(0|[1-9]\d*)$/.test(item.code[i])))throw new Error('物品编码必须包含两个非负整数 Token 字符串');
      const encoded=codeKey(item.code);
      if(codes.has(encoded))throw new Error('重复物品编码：'+encoded+'；编码无法唯一映射物品');
      codes.add(encoded);
    }
    return true;
  }
  function ranked(rows,field) {
    return rows.slice().sort((a,b)=>key(b[field])-key(a[field])||compareText(a.id,b.id)).map(r=>r.id);
  }
  function makeTree(rows) {
    const nodes=[{prefix:[],mass:rows.length?1:null,itemId:null,children:[]}];
    for(let depth=1;depth<=2;depth++) {
      const parents=nodes.filter(n=>n.prefix.length===depth-1);
      for(const parent of parents) {
        const matching=rows.filter(r=>parent.prefix.every((v,i)=>r.code[i]===v));
        const tokens=[...new Set(matching.map(r=>r.code[depth-1]))].sort(compareText);
        for(const token of tokens) {
          const leaves=matching.filter(r=>r.code[depth-1]===token);
          const mass=leaves.reduce((s,r)=>s+r.p,0),prefix=parent.prefix.concat(token),itemId=depth===2?leaves[0].id:null;
          parent.children.push({token,prefix:prefix.slice(),mass,conditional:mass/parent.mass,itemId});
          nodes.push({prefix,mass,itemId,children:[]});
        }
      }
    }
    return nodes;
  }
  const nodeAt=(nodes,prefix)=>nodes.find(n=>n.prefix.length===prefix.length&&n.prefix.every((t,i)=>t===prefix[i]));
  const optionIdentity=option=>option.itemId===null?codeKey(option.prefix):option.itemId;
  function compareSearch(a,b) {
    // 三种搜索共享联合概率键；先做 log 或条件归一化再舍入会改变近并列关系。
    const probability=option=>option.mass===undefined?option.prob:option.mass;
    return key(probability(b))-key(probability(a))||compareText(optionIdentity(a),optionIdentity(b));
  }
  function greedyDecode(nodes,rows) {
    const result={steps:[],itemId:null,code:null,prob:null,logprob:null,expandedEdges:0};
    if(!rows.length)return result;
    let prefix=[];
    for(let depth=1;depth<=2;depth++) {
      const options=nodeAt(nodes,prefix).children.map(o=>({...o,prefix:o.prefix.slice()})).sort(compareSearch);
      const selected=options[0];
      result.steps.push({depth,prefix:prefix.slice(),options,selected});
      result.expandedEdges+=options.length;
      prefix=selected.prefix.slice();
    }
    const leaf=nodeAt(nodes,prefix);
    return {...result,itemId:leaf.itemId,code:prefix,prob:leaf.mass,logprob:Math.log(leaf.mass)};
  }
  function beamDecode(nodes,rows,width) {
    const result={width,steps:[],winner:null,expandedEdges:0};
    if(!rows.length)return result;
    let retained=[{prefix:[],prob:1,logprob:0,itemId:null}];
    for(let depth=1;depth<=2;depth++) {
      const candidates=[];
      for(const path of retained)for(const edge of nodeAt(nodes,path.prefix).children) {
        // logprob 是沿路径的条件对数概率之和；prob 直接读节点质量，避免额外乘法舍入。
        candidates.push({...edge,prefix:edge.prefix.slice(),prob:edge.mass,logprob:path.logprob+Math.log(edge.conditional)});
      }
      candidates.sort(compareSearch);
      retained=candidates.slice(0,width);
      result.steps.push({depth,candidates,retained:retained.slice()});
      result.expandedEdges+=candidates.length;
    }
    const winner=retained[0];
    result.winner={itemId:winner.itemId,code:winner.prefix.slice(),prob:winner.prob,logprob:winner.logprob};
    return result;
  }
  function analyze(raw={},items=ITEMS) {
    const c=config(raw);
    // 先验证完整目录；筛池不能隐藏重复编码或非法记录。
    validateCatalog(items);
    const q=QUERIES[c.query];
    const rows=items.filter(item=>c.pool==='all'||c.pool==='withoutC'&&item.id!=='C').map(item=>{
      const semantic=q[0]*item.x[0]+q[1]*item.x[1];
      return {...item,x:item.x.slice(),code:item.code.slice(),semantic,score:(1-c.alpha)*item.b+c.alpha*semantic};
    });
    if(rows.length) {
      const max=rows.reduce((value,row)=>Math.max(value,row.score),-Infinity);
      const weights=rows.map(r=>Math.exp((r.score-max)/c.temperature)),total=weights.reduce((a,b)=>a+b,0);
      rows.forEach((r,i)=>{r.p=weights[i]/total;});
    }
    const rankings={behavior:ranked(rows,'b'),semantic:ranked(rows,'semantic'),fused:ranked(rows,'score')};
    const treeNodes=makeTree(rows),greedy=greedyDecode(treeNodes,rows),beam=beamDecode(treeNodes,rows,c.beamWidth);
    const enumerated=rows.map(r=>({itemId:r.id,code:r.code.slice(),prefix:r.code.slice(),prob:r.p,logprob:Math.log(r.p)})).sort(compareSearch);
    const best=enumerated[0];
    const globalWinner=best?{itemId:best.itemId,code:best.code.slice(),prob:best.prob,logprob:best.logprob}:null;
    return {config:c,rows,rankings,treeNodes,greedy,beam,globalWinner};
  }
  function checkCode(rows,raw,catalog=ITEMS) {
    validateCatalog(rows);
    validateCatalog(catalog);
    if(rows.some(r=>typeof r.p!=='number'||!Number.isFinite(r.p)||r.p<=0||r.p>1))throw new Error('候选概率必须在 (0,1]');
    const result=(valid,reason,message,row,code)=>({valid,reason,message,itemId:row?row.id:null,code:code||null,prob:row?row.p:null});
    if(typeof raw!=='string'||!/^\s*(0|[1-9]\d*)\s*\/\s*(0|[1-9]\d*)\s*$/.test(raw))return result(false,'format','请输入完整的两个 Token，例如 1/0；前缀不是完整物品 ID。');
    const code=raw.trim().split('/').map(t=>t.trim());
    if(!rows.length)return result(false,'empty-pool','当前候选池为空，没有可映射物品，概率未定义。',null,code);
    const row=rows.find(r=>codeKey(r.code)===codeKey(code));
    if(row)return result(true,'ok','编码唯一映射到当前候选池中的 '+row.id+' '+row.title+'。',row,code);
    const exists=catalog.some(r=>codeKey(r.code)===codeKey(code));
    return result(false,exists?'not-in-pool':'unmapped',exists?'该编码对应物品未进入当前候选池。':'该完整编码不存在物品映射；不能据此造出新物品。',null,code);
  }
  const api={ITEMS,DEFAULTS,QUERIES,config,analyze,validateCatalog,checkCode};
  root.LLMRecCore=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
