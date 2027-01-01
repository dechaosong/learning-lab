'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),cp=require('node:child_process');

test('publication validates files, preserves all existing units and generates stable expansion references',()=>{
 const repo=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'learning-lab-project-catalog-'));
 try{
  for(const name of ['CURRICULUM_PLAN.md','LLM_CURRICULUM.md','assets/lesson.js','tools/build_catalog.py','docs/curriculum-v2/outline.json','bookstore.html','papers.html',
    'assets/interface.css','assets/interface.js','assets/lesson.css','assets/study.css','assets/study.js','assets/workshops.css','assets/bookstore.js','assets/papers.js',
    'assets/end-to-end-generative-rec.js','assets/sequence-recommendation.js']){
   const target=path.join(temp,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(repo,name),target);
  }
  const status=JSON.parse(fs.readFileSync(path.join(repo,'chapter-status.json'),'utf8'));
  for(const code of ['P.01','P.02','P.03'])delete status[code];
  for(const entry of Object.values(status))if(entry.status==='ready')fs.writeFileSync(path.join(temp,entry.href),'<script src="assets/curriculum.js"></script><script src="assets/lesson.js"></script>');
  const guide=path.join(temp,'learning-guide.html');
  fs.appendFileSync(guide,'<span id="publishedCount">0</span>');
  const checkCount=()=>assert.ok(fs.readFileSync(guide,'utf8').includes('<span id="publishedCount">'+
    Object.values(status).filter(s=>s.status==='ready').length+'</span>'));
  const save=()=>fs.writeFileSync(path.join(temp,'chapter-status.json'),JSON.stringify(status));
  const run=()=>cp.spawnSync('python3',['-X','utf8',path.join(temp,'tools/build_catalog.py')],{cwd:temp,encoding:'utf8'});
  const read=()=>{const c={};vm.runInNewContext(fs.readFileSync(path.join(temp,'assets/curriculum.js'),'utf8'),c);return JSON.parse(JSON.stringify(c.COURSE));};
  save();let buildResult=run();assert.equal(buildResult.status,0,buildResult.stderr);let course=read();
  checkCount();
  assert.deepEqual(course.projects.map(p=>p.code),['P.01','P.02','P.03']);assert.ok(course.projects.every(p=>p.status==='planned'&&!p.href));
  const designs=JSON.parse(fs.readFileSync(path.join(repo,'docs/curriculum-v2/outline.json'),'utf8'));
  const publishedCodes=[...course.modules.flatMap(m=>m.chapters),...course.guides,...course.mathematicsPages,...course.projects].map(c=>c.code);
  assert.equal(publishedCodes.length,new Set(publishedCodes).size);
  assert.deepEqual(new Set(publishedCodes),new Set(designs.map(c=>c.id)));
  assert.ok(course.modules.some(m=>m.code==='I'&&m.chapters.length));
  assert.ok(course.guides.some(c=>c.code==='0.03'));assert.ok(course.mathematicsPages.some(c=>c.code==='M.14'));
  const route=course.routes.llmSteps.map(step=>step.code);
  assert.ok(course.studyLinks['C.09'].some(item=>item.href==='bookstore.html#update'));
  assert.ok(course.studyLinks['C.16'].some(item=>item.href==='papers.html#paper-2512.24762'));
  assert.ok(course.studyLinks['F.08'].some(item=>item.href==='papers.html#paper-2612.01649'));
  assert.ok(route.indexOf('D.12')<route.indexOf('E.02'));
  assert.ok(route.indexOf('E.01')<route.indexOf('E.02'));
  assert.ok(route.indexOf('D.12')<route.indexOf('D.10'));
  assert.equal(route[route.indexOf('D.12')+1], 'D.13');
  assert(!route.includes('E.15'));
  assert(course.routes.llmAdvanced.some(step=>step.code==='E.15'));
  for (const [name, dependencies] of Object.entries({
    llmAdvanced: [['H.09','H.10']],
    mlRecSteps: [['B.02','C.05'],['B.03','C.07'],['B.09','C.07'],['D.07','C.09'],['C.15','C.16']],
    llmrecSteps: [['C.06','C.07'],['D.13','F.01'],['C.11','F.02'],['H.06','F.02'],
      ['G.01','F.04'],['E.10','F.08'],['G.10','F.10'],['E.13','F.11'],['F.11','C.16'],['C.16','P.01'],['G.14','P.03']],
    agentSteps: [['D.02','D.09'],['D.09','D.13'],['G.08','G.09'],['G.14','P.03']],
    systemsSteps: [['H.01','I.03'],['H.05','I.03'],['D.15','I.03'],['H.02','I.P1']]
  })) {
    const order=course.routes[name].map(step=>step.code);
    for(const [from,to] of dependencies) {
      assert(order.includes(from) && order.indexOf(from)<order.indexOf(to),name+' needs '+from+' before '+to);
    }
  }
  for(const entry of [...course.modules.flatMap(m=>m.chapters),...course.guides,...course.mathematicsPages]){
   const design=designs.find(d=>d.id===entry.code);
   assert.deepEqual(entry.practicePrerequisites,design.practice_prerequisites||[]);
  }
  const d=course.modules.find(m=>m.code==='D').chapters.map(c=>c.code);
  assert.equal(d.indexOf('D.P1'),d.indexOf('D.08')+1);assert.equal(d.indexOf('D.09'),d.indexOf('D.P1')+1);
  status['P.01']={status:'ready',href:'project-one.html'};status['P.02']={status:'building'};
  fs.writeFileSync(path.join(temp,'project-one.html'),'<script src="assets/curriculum.js"></script><script src="assets/lesson.js"></script>');
  save();
  buildResult=run();
  assert.notEqual(buildResult.status,0);
  assert.match(buildResult.stderr,/P\.01 links to small-recommender-project\.html, expected project-one\.html/);
  for (const name of ['bookstore.html', 'papers.html']) {
    const page = path.join(temp, name);
    const updated = fs.readFileSync(page,'utf8').replaceAll('small-recommender-project.html','project-one.html');
    fs.writeFileSync(page,updated);
  }
  buildResult=run();assert.equal(buildResult.status,0,buildResult.stderr);course=read();
  assert.equal(course.projects[0].href,'project-one.html');assert.equal(course.projects[1].status,'building');assert.equal(course.projects[2].status,'planned');
  checkCount();
  const projectRow=fs.readFileSync(path.join(repo,'CURRICULUM_PLAN.md'),'utf8').split('\n').find(line=>line.startsWith('| P.01 '));
  assert.ok(projectRow);assert.equal(course.projects[0].assessment,projectRow.split('|')[3].trim());
  const catalog=fs.readFileSync(path.join(temp,'assets/curriculum.js'),'utf8'),html=fs.readFileSync(path.join(temp,'project-one.html'),'utf8');
  assert.match(html,/curriculum\.js\?v=[a-f0-9]{12}/);assert.match(html,/lesson\.js\?v=[a-f0-9]{12}/);
  buildResult=run();assert.equal(buildResult.status,0,buildResult.stderr);assert.equal(fs.readFileSync(path.join(temp,'assets/curriculum.js'),'utf8'),catalog);assert.equal(fs.readFileSync(path.join(temp,'project-one.html'),'utf8'),html);
  // Chapter authors may run independently; metadata-only must leave their HTML untouched.
  fs.writeFileSync(path.join(temp,'project-one.html'),'<script src="assets/curriculum.js?v=deliberately-old"></script>');
  buildResult=cp.spawnSync('python3',[path.join(temp,'tools/build_catalog.py'),'--metadata-only'],{cwd:temp,encoding:'utf8'});
  assert.equal(buildResult.status,0,buildResult.stderr);
  assert.equal(fs.readFileSync(path.join(temp,'project-one.html'),'utf8'),'<script src="assets/curriculum.js?v=deliberately-old"></script>');
  status['P.03']={status:'ready',href:'missing-project.html'};save();buildResult=run();assert.notEqual(buildResult.status,0);assert.match(buildResult.stderr,/Missing ready project P\.03/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
