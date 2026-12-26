import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startCloudSync} from '../scripts/biometric-cloud-sync.mjs';

test('temporary approval denial is retried without discarding enrollment or dispatching twice',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'biometric-retry-')),configPath=join(directory,'connection.json'),db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE punches(id INTEGER PRIMARY KEY,serial TEXT,pin TEXT,device_time TEXT,status TEXT,verify TEXT,workcode TEXT)');
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64)}));
 const job={id:1000000041,pin:'ME-TEST-01',expiresAt:new Date(Date.now()+60000).toISOString()};let claims=0;
 const cloud=startCloudSync(db,{serial:'TEST',configPath,interval:999999,fetcher:async(url,options)=>{
  const body=JSON.parse(options.body);if(body.enrollmentClaim){claims++;return Response.json({enrollmentCommand:claims===1?null:job});}
  return Response.json({stored:0,enrollmentCommands:[job]});
 }});
 try{await cloud.sync();assert.equal(await cloud.nextEnrollmentCommand(),null);assert.match(await cloud.nextEnrollmentCommand(),/ENROLL_FP PIN=ME-TEST-01/);assert.equal(claims,2);assert.equal(await cloud.nextEnrollmentCommand(),null);assert.equal(claims,2);}
 finally{cloud.stop();db.close();rmSync(directory,{recursive:true,force:true});}
});

test('a reader poll recovers an enrollment missed by the wake notification without waiting for the batch interval',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'biometric-wake-fallback-')),configPath=join(directory,'connection.json'),db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE punches(id INTEGER PRIMARY KEY,serial TEXT,pin TEXT,device_time TEXT,status TEXT,verify TEXT,workcode TEXT)');
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64)}));
 const job={id:1000000042,pin:'ME-TEST-02',expiresAt:new Date(Date.now()+60000).toISOString()};let queued=false,syncs=0;
 const cloud=startCloudSync(db,{serial:'TEST',configPath,interval:999999,fetcher:async(url,options)=>{
  const body=JSON.parse(options.body);if(body.enrollmentClaim)return Response.json({enrollmentCommand:job});syncs++;return Response.json({stored:0,enrollmentCommands:queued?[job]:[]});
 }});
 try{await cloud.sync();assert.equal(syncs,1);queued=true;assert.match(await cloud.nextEnrollmentCommand(),/ENROLL_FP PIN=ME-TEST-02/);assert.equal(syncs,2);}
 finally{cloud.stop();db.close();rmSync(directory,{recursive:true,force:true});}
});

test('a confirmed cancelled ticket is skipped so it cannot block the next enrollment',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'biometric-cancel-skip-')),configPath=join(directory,'connection.json'),db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE punches(id INTEGER PRIMARY KEY,serial TEXT,pin TEXT,device_time TEXT,status TEXT,verify TEXT,workcode TEXT)');
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64)}));
 const job={id:1000000043,pin:'ME-TEST-03',expiresAt:new Date(Date.now()+60000).toISOString()},next={...job,id:1000000044,pin:'ME-TEST-04'};
 const cloud=startCloudSync(db,{serial:'TEST',configPath,interval:999999,fetcher:async(url,options)=>{
  const body=JSON.parse(options.body);return Response.json(body.enrollmentClaim?(body.enrollmentClaim===job.id?{enrollmentCommand:null,enrollmentPending:false}:{enrollmentCommand:next}):{stored:0,enrollmentCommands:[job,next]});
 }});
 try{await cloud.sync();assert.equal(await cloud.nextEnrollmentCommand(),null);assert.match(await cloud.nextEnrollmentCommand(),/PIN=ME-TEST-04/);}
 finally{cloud.stop();db.close();rmSync(directory,{recursive:true,force:true});}
});
test('sync retains records on failure and marks only acknowledged batches; templates are excluded',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'biometric-cloud-'));
 const configPath=join(directory,'cloud-config.json'),db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE punches(id INTEGER PRIMARY KEY,serial TEXT,pin TEXT,device_time TEXT,status TEXT,verify TEXT,workcode TEXT);INSERT INTO punches VALUES(1,'TEST','7','2026-12-19 12:30:00','0','1','0')");
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64)}));
 let mode='fail',seen;
 const cloud=startCloudSync(db,{serial:'TEST',configPath,fetcher:async(url,options)=>{seen=JSON.parse(options.body);return mode==='fail'?new Response('',{status:503}):Response.json({stored:mode==='wrong'?0:1});}});
 try{
  await cloud.sync();assert.equal(cloud.status().pending,1);
  mode='wrong';await cloud.sync();assert.equal(cloud.status().pending,1);
  mode='ok';await cloud.sync();assert.equal(cloud.status().pending,0);
  assert.deepEqual(Object.keys(seen.events[0]).sort(),['deviceTime','pin','status','verify','workcode']);
 }finally{cloud.stop();db.close();if(resolve(directory).startsWith(resolve(tmpdir())+ (process.platform==='win32'?'\\':'/')))rmSync(directory,{recursive:true,force:true});}
});
