// Only course-owned keys travel. Project code is plain text and always opt-in.
// Never call clear(), evaluate a draft or concatenate snippets from two computers.
(function(root) {
  'use strict';
  const progress='learning-lab-progress-v1', review='learning-lab-review-v1';
  const saved='learning-lab-saved-terms-v1', position='learning-lab-position-v1';
  const size='learning-lab-reading-size-v1', history='learning-lab-llm-history-last-v1';
  const common=[progress,review,saved,position,size,history];
  const projects=[
    ['station','个人电台',3],['model','小语言模型',1],['mentor','学习计划助手',3]
  ].map(([id,title,extras])=>{
    const prefix='learning-lab-project-v1-'+id+'-';
    const fields=['last','passed','extraPassed', ...Array.from({length:9},(_,i)=>'code'+i),
      ...Array.from({length:extras},(_,i)=>'extraCode'+i)];
    if (extras===3) fields.push('extraBase');
    const valid=id==='model'? /^(p[1-9]|p10|graduate)$/ : /^(p[1-9]|x[1-3]|graduate)$/;
    return {id,title,extras,prefix,fields,valid};
  });
  const extensions=projects.map(({id,title})=>({
    id,title:title+'拓展',prefix:'learning-lab-extension-v1-'+id+'-',valid:/^task[12]$/,
    fields:['last','code0','code0-ok','code1','code1-ok']
  }));
  const groups=projects.concat(extensions,[
    ['radio','电台基础练习','samples snapshot neighbors embedding merge fit rerank metrics feedback'],
    ['agent','助手基础练习','choose context authorize inspect pair cite loop judge']
  ].map(([id,title,list])=>({
    title,prefix:'learning-lab-build-v1-'+id+'-',valid:id==='radio'?/^(step[1-9]|finish)$/:/^(step[1-8]|finish)$/,
    fields:['last',...list.split(' ').flatMap(x=>[x,x+'-ok'])]
  })));
  const format='learning-lab-records-v1';
  const maxBytes=8*1024*1024;
  const obj=x=>x!==null && typeof x==='object' && !Array.isArray(x);
  const text=(x,n)=>typeof x==='string' && x.length<=n;
  const item=x=>typeof x==='string' && /^[a-z0-9][\w.:-]{0,119}$/i.test(x) && !['constructor','prototype'].includes(x);
  const unit=x=>typeof x==='string' && /^(?:[A-IPM0]\.(?:\d\d|P\d)|0\.(?:llm-history|case-lab|trace-lab|build-agent|build-radio))$/.test(x);
  const fields=(x,names)=>obj(x) && Object.keys(x).every(k=>names.includes(k));
  const booleanMap=(x,valid)=>obj(x) && Object.entries(x).every(([k,v])=>valid(k) && typeof v==='boolean');
  const check=(condition,message='学习记录格式有误，请选择本课程导出的 JSON。')=>{ if(!condition) throw Error(message); };
  const route=x=>['','ml-rec','agent','systems','llmrec','llm'].includes(x);
  const part=x=>['','basic','extended'].includes(x);
  function validate(key,raw) {
    check(text(raw,maxBytes));
    if (key===size) return check(['15','17','19','21','24'].includes(raw));
    if (key===history) return check(item(raw));
    if (!common.includes(key)) {
      const group=groups.find(g=>key.startsWith(g.prefix) && g.fields.includes(key.slice(g.prefix.length)));
      check(group,'文件包含无法识别的字段，未导入任何数据。');
      const field=key.slice(group.prefix.length);
      if (field==='last') check(group.valid.test(raw));
      else if (field==='passed') check(/^[0-9]$/.test(raw));
      else if (field==='extraPassed') check(/^\d$/.test(raw) && Number(raw)<=group.extras);
      else if (field==='extraBase') check(['own','reference'].includes(raw));
      else if (field.endsWith('-ok')) check(/^[01]$/.test(raw));
      return;
    }
    const x=JSON.parse(raw);
    if(key===saved) return check(Array.isArray(x) && x.every(item));
    check(obj(x));
    if (key===position) {
      check(fields(x,['route','choices','visit']) && route(x.route || ''));
      if (x.choices) check(booleanMap(x.choices,k=>['generation','python','rec'].includes(k)));
      if (x.visit!=null) {
        const v=x.visit;
        check(fields(v,['route','code','part','section','heading']) && unit(v.code) && route(v.route||'') &&
          part(v.part||'') && (!v.section||item(v.section)) && text(v.heading??'',100));
      }
    } else if (key===progress) {
      for(const [code,v] of Object.entries(x)) {
        check(unit(code) && fields(v,['read','readParts','exercises']));
        if ('read' in v) check(typeof v.read==='boolean');
        if ('readParts' in v) check(booleanMap(v.readParts,k=>k==='basic'||k==='extended'));
        if ('exercises' in v) check(booleanMap(v.exercises,item));
      }
    } else {
      for(const [id,v] of Object.entries(x)) {
        const pieces=id.split('/');
        check(pieces.length===2 && unit(pieces[0]) && item(pieces[1]));
        check(fields(v,['title','part','hint','at','misses']) && text(v.title,128) && part(v.part) && text(v.hint,280) &&
          Number.isSafeInteger(v.at) && v.at>=0 && Number.isSafeInteger(v.misses) && v.misses>=1);
      }
    }
  }
  function snapshot(storage,drafts=false) {
    const records={};
    const keys=drafts?common.concat(groups.flatMap(g=>g.fields.map(k=>g.prefix+k))):common;
    for (const key of keys) {
      const raw=storage.getItem(key);
      if (raw===null) continue;
      validate(key,raw);
      records[key]=raw;
    }
    return {format,records};
  }
  function mergeProgress(local,other) {
    const merged={...local};
    for(const [code,b] of Object.entries(other)) {
      const a=local[code] || {};
      const result={...a,...b};
      if ('read' in a || 'read' in b) result.read=!!(a.read||b.read);
      if (a.readParts || b.readParts) {
        const read=part=>!!(result.read || a.readParts?.[part] || b.readParts?.[part]);
        result.readParts={basic:read('basic'),extended:read('extended')};
        result.read=result.readParts.basic && result.readParts.extended;
      }
      if(a.exercises || b.exercises) {
        const passed={...a.exercises};
        for (const [id,value] of Object.entries(b.exercises||{})) passed[id]=!!(passed[id] || value);
        result.exercises=passed;
      }
      merged[code]=result;
    }
    return merged;
  }
  function plan(storage,backup,drafts=false) {
    check(fields(backup,['format','records']) && backup.format===format && obj(backup.records));
    for (const [key,raw] of Object.entries(backup.records)) validate(key,raw);
    const before=snapshot(storage,drafts).records;
    const changes={},skipped=[],copied=[];
    for(const k of common) {
      const here=before[k],there=backup.records[k];
      if (there===undefined) continue;
      let value=here??there;
      if(here && [review,progress,saved].includes(k)) {
        const a=JSON.parse(here),b=JSON.parse(there);
        if(k===progress) value=JSON.stringify(mergeProgress(a,b));
        if(k===saved) value=JSON.stringify([...new Set([...a,...b])]);
        if(k===review) {
          for(const [id,v] of Object.entries(b)) if(!a[id] || a[id].at<v.at) a[id]=v;
          value=JSON.stringify(a);
        }
      }
      if (value!==here) changes[k]=value;
    }
    for (const group of groups) {
      const keys=group.fields.map(k=>group.prefix+k);
      if(!keys.some(k=>k in backup.records)) continue;
      const occupied=keys.some(key=>key!==group.prefix+'last' && key in before);
      if(!drafts || occupied) { skipped.push(group.title); continue; }
      for(const key of keys) if(key in backup.records && before[key]!==backup.records[key]) changes[key]=backup.records[key];
      copied.push(group.title);
    }
    return {changes,before,skipped,copied,drafts};
  }
  function commit(storage,request) {
    const {before,changes,drafts}=request;
    const read=()=>JSON.stringify(snapshot(storage,drafts).records);
    check(read()===JSON.stringify(before),'本机进度有变化，请重新选择备份再核对。');
    const applied=[];
    try {
      for(const [key,value] of Object.entries(changes)) {
        validate(key,value);
        storage.setItem(key,value);
        applied.push(key);
      }
    } catch (e) {
      for (const k of applied.reverse()) {
        if (k in before) storage.setItem(k,before[k]);
        else storage.removeItem(k);
      }
      throw Error('未能保存，已撤销本次写入。'+e.message);
    }
  }
  const api={progress,review,saved,size,position,history,projects,extensions,snapshot,plan,commit,maxBytes};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.LearningRecords=api;
})(globalThis);
