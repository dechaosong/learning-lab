'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const args=process.argv.slice(2);if(args[0]!=='--output'||args.length!==2)throw Error('usage: node experiment.cjs --output NEW_DIRECTORY');const output=path.resolve(args[1]);fs.mkdirSync(output);
const phases=[['full',0,['--output',path.join(output,'full')]],['crash',75,['--output',path.join(output,'resumed'),'--crash-after-mf200']],['resume',0,['--output',path.join(output,'resumed'),'--resume']],['reload-complete',0,['--output',path.join(output,'resumed'),'--resume']]],exits=[];
for(const [phase,expected,argv]of phases){const result=cp.spawnSync(process.execPath,[path.join(__dirname,'run.cjs'),...argv],{encoding:'utf8',timeout:30000});fs.writeFileSync(path.join(output,phase+'.log'),result.stdout+result.stderr);assert.equal(result.status,expected,result.stderr);exits.push({phase,exit:result.status});}
const load=n=>JSON.parse(fs.readFileSync(path.join(output,n,'report.json'))),full=load('full'),resumed=load('resumed');assert.deepEqual(full,resumed);
const report={schema:'p01-process-recovery/v1',passed:true,exits,whole_report_equal:true,scope:'new process resumes saved MF200 then rebuilds index/standardization and trains ranker; source/data/config checked; not power-loss/fsync guarantee'};
fs.writeFileSync(path.join(output,'recovery.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
