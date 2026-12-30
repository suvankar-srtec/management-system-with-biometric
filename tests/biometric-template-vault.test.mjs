import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {templateSnapshot,sealTemplate,openTemplate,vaultContext,snapshotDigest} from '../lib/biometric-template-vault.mjs';
import {startTemplateWorker} from '../scripts/biometric-template-worker.mjs';
const snapshot={format:'zk-finger-vx10',serial:'TEST',pin:'ME-TEST-01',profile:{name:'Test Person',password:'',card:'0',privilege:0,enabled:true},fingers:[{index:1,flag:1,length:4,template:'dGVzdA=='}]};
const job={id:1,serial:'TEST',pin:snapshot.pin,operation:'remove',leaseToken:'b'.repeat(64),backupSaved:false};

test('expiry guard refuses removal when the reader does not export a recoverable fingerprint',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'expiry-backup-')),configPath=join(folder,'config.json'),actions=[],requests=[];
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64),deviceAdms:{enabled:true}}));
 const worker=startTemplateWorker({serial:'TEST',configPath,interval:999999,sdk:async input=>{actions.push(input.action);assert.equal(input.allowInactiveMember,true);return {exists:true,snapshot:{...snapshot,fingers:[]}};},fetcher:async(url,options)=>{const body=JSON.parse(options.body);requests.push(body.action);return Response.json(body.action==='claim'?{job:{...job,expiryGuard:true}}:{retryQueued:true});}});
 try{await worker.sync();assert.deepEqual(actions,['export']);assert.deepEqual(requests,['claim','failed']);assert.equal(worker.status().lastError,'EXPIRY_BACKUP_FINGERPRINT_REQUIRED');}finally{worker.stop();rmSync(folder,{recursive:true,force:true});}
});
test('cloud queue drains the next transfer immediately without waiting for the periodic timer',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'worker-drain-')),configPath=join(folder,'config.json');writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64),deviceAdms:{enabled:true}}));let claims=0,completed=0;
 const worker=startTemplateWorker({serial:'TEST',configPath,interval:999999,drain:true,sdk:async()=>({ok:true,restored:true}),fetcher:async(url,options)=>{const body=JSON.parse(options.body);if(body.action==='claim'){claims++;return Response.json({job:claims<=2?{...job,id:claims,operation:'restore',snapshot}:null});}if(body.action==='complete'){completed++;return Response.json({completed:true});}return Response.json({renewed:true});}});
 try{await worker.sync();for(let i=0;i<50&&claims<3;i++)await new Promise(resolve=>setTimeout(resolve,5));assert.equal(completed,2);assert.equal(claims,3);}finally{worker.stop();rmSync(folder,{recursive:true,force:true});}
});
test('template backup is authenticated encrypted hexadecimal text and round-trips under its own account context',()=>{
 const key=Buffer.alloc(32,7),context=vaultContext({admin_id:8,device_id:4,pin:snapshot.pin,subject_kind:'member',subject_id:42}),normalized=templateSnapshot(snapshot,snapshot);
 const encoded=sealTemplate(normalized,context,key);assert.match(encoded,/^[a-f0-9]+$/);assert.ok(!encoded.includes(snapshot.fingers[0].template));
 assert.deepEqual(openTemplate(encoded,context,key),normalized);assert.throws(()=>openTemplate(encoded,context+'other-account',key));
 assert.notEqual(sealTemplate(normalized,context,key),encoded);
});
test('snapshot validation rejects privileged users, duplicate fingers, wrong device and oversized templates',()=>{
 for(const bad of [{...snapshot,serial:'FOREIGN'},{...snapshot,profile:{...snapshot.profile,privilege:3}},{...snapshot,fingers:[...snapshot.fingers,...snapshot.fingers]},{...snapshot,fingers:[{...snapshot.fingers[0],template:'a'.repeat(65537)}]}])assert.throws(()=>templateSnapshot(bad,snapshot));
});
function fixture({ack=true,op='remove',sdkFailure=null,adms=false,absent=false,renewed=true,removeConfirmed=true,manualCopy=false}={}){
 const folder=mkdtempSync(join(tmpdir(),'template-worker-')),configPath=join(folder,'config.json');
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64),deviceSdk:{enabled:!adms,host:'192.168.0.190',port:4370},...(adms?{deviceAdms:{enabled:true}}:{})}));
 const steps=[];let complete=false;
 const worker=startTemplateWorker({serial:'TEST',configPath,interval:999999,sdk:async input=>{steps.push('sdk:'+input.action);if(sdkFailure)throw Error(sdkFailure);return input.action==='export'?{ok:true,exists:!absent,snapshot}:input.action==='remove'?{ok:true,removed:removeConfirmed}:{ok:true,restored:true};},fetcher:async(url,options)=>{
  assert.equal(url.pathname,'/api/biometric-vault');const body=JSON.parse(options.body);steps.push('cloud:'+body.action);
  if(body.action==='claim'){if(adms){assert.equal(body.restoreOnly,true);assert.equal(body.archivedRemoval,true);}return Response.json({job:{...job,operation:op,manualCopy,...(op==='restore'?{snapshot}: {})}});}
  if(body.action==='renew')return Response.json({renewed});
  if(body.action==='backup')return Response.json({backupVerified:ack,digest:ack?snapshotDigest(snapshot):'wrong'});
  if(body.action==='complete'){if(absent)assert.equal(body.absent,true);complete=true;return Response.json({completed:true});}
  return Response.json({retryQueued:true});
 }});
 return {worker,steps,complete:()=>complete,close(){worker.stop();rmSync(folder,{recursive:true,force:true});}};
}

test('automatic ADMS restoration uses the normal job queue with the Windows SDK disabled',async()=>{
 const f=fixture({op:'restore',adms:true});try{await f.worker.sync();assert.equal(f.complete(),true);assert.deepEqual(f.steps,['cloud:claim','sdk:restore','cloud:complete']);}finally{f.close();}
});
test('device deletion happens only after cloud backup confirmation and ends with device confirmation',async()=>{
 const f=fixture();try{await f.worker.sync();assert.deepEqual(f.steps,['cloud:claim','sdk:export','cloud:backup','sdk:remove','cloud:complete']);assert.equal(f.complete(),true);}finally{f.close();}
});

test('cloud deletion confirms backup and renews its lease before removing the terminal user',async()=>{
 const f=fixture({adms:true});try{await f.worker.sync();assert.deepEqual(f.steps,['cloud:claim','sdk:export','cloud:backup','cloud:renew','sdk:remove','cloud:complete']);assert.equal(f.complete(),true);}finally{f.close();}
});

test('cloud deletion never removes a fingerprint when backup confirmation fails',async()=>{
 const f=fixture({adms:true,ack:false});try{await f.worker.sync();assert.equal(f.steps.includes('sdk:remove'),false);assert.equal(f.complete(),false);}finally{f.close();}
});

test('an already absent device user completes removal without inventing a fingerprint backup',async()=>{
 const f=fixture({adms:true,absent:true});try{await f.worker.sync();assert.deepEqual(f.steps,['cloud:claim','sdk:export','cloud:complete']);assert.equal(f.complete(),true);}finally{f.close();}
});

test('lost leases and unconfirmed device deletions never report successful completion',async()=>{
 for(const options of [{renewed:false},{removeConfirmed:false}]){const f=fixture({adms:true,...options});try{await f.worker.sync();assert.equal(f.complete(),false);if(options.renewed===false)assert.equal(f.steps.includes('sdk:remove'),false);}finally{f.close();}}
});
test('unconfirmed backup never calls native deletion',async()=>{
 const f=fixture({ack:false});try{await f.worker.sync();assert.equal(f.steps.includes('sdk:remove'),false);assert.equal(f.complete(),false);assert.equal(f.worker.status().lastError,'BACKUP_NOT_CONFIRMED');}finally{f.close();}
});
test('restore uploads the saved template before reporting success and does not enroll a new ID',async()=>{
 const f=fixture({op:'restore'});try{await f.worker.sync();assert.deepEqual(f.steps,['cloud:claim','sdk:restore','cloud:complete']);assert.equal(f.complete(),true);}finally{f.close();}
});
test('initial enrollment backup stores the fingerprint without deleting or rewriting the device user',async()=>{
 const f=fixture({op:'backup'});try{await f.worker.sync();assert.deepEqual(f.steps,['cloud:claim','sdk:export','cloud:backup','cloud:complete']);assert.equal(f.complete(),true);}finally{f.close();}
});
test('native failure stays pending and exposes only a bounded diagnostic code',async()=>{
 const f=fixture({sdkFailure:'raw private payload'});try{await f.worker.sync();assert.equal(f.complete(),false);assert.equal(f.worker.status().lastError,'LIFECYCLE_UNAVAILABLE');assert.equal(f.steps.at(-1),'cloud:failed');}finally{f.close();}
});

test('cloud backups run only for an explicit manual copy and never delete the source',async()=>{
 const f=fixture({adms:true,op:'backup',manualCopy:true});try{await f.worker.sync();assert.equal(f.complete(),true);assert.deepEqual(f.steps,['cloud:claim','sdk:export','cloud:backup','cloud:renew','cloud:complete']);}finally{f.close();}
 const blocked=fixture({adms:true,op:'backup'});try{await blocked.worker.sync();assert.equal(blocked.complete(),false);assert.equal(blocked.steps.includes('sdk:export'),false);}finally{blocked.close();}
});
