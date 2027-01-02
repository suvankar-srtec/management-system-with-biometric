import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {remoteEnrollmentStore} from '../scripts/biometric-remote-commands.mjs';
import {validateRemoteJob,validateEnrollmentResults,claimRemoteEnrollment,syncRemoteEnrollments,remoteEnrollmentPending} from '../lib/biometric-remote-enrollment.mjs';
const job={id:1000000000,pin:'700001',expiresAt:new Date(Date.now()+60000).toISOString()};

test('pending approval distinguishes a temporary device lease from a cancelled or expired ticket',async()=>{
 for(const pending of [true,false])assert.equal(await remoteEnrollmentPending(async(parts,...values)=>{
  const query=parts.join('?');assert.deepEqual(values,[job.id,7]);assert.match(query,/t.expires_at>now\(\)/);assert.match(query,/j.dispatched_at IS NULL/);assert.match(query,/d.released_at IS NULL/);assert.match(query,/t.admin_id=d.admin_id AND t.location_id=d.location_id/);assert.doesNotMatch(query,/biometric_vault_jobs/);return [{pending}];
 },{id:7},job.id),pending);
});
test('remote job validation allows only reserved numeric IDs and bounded result metadata',()=>{
 assert.deepEqual(validateRemoteJob(job),job);
 for(const patch of [{id:1},{id:1900000000},{pin:'D101'},{pin:'700001\n'},{expiresAt:'bad'}])assert.throws(()=>validateRemoteJob({...job,...patch}));
 assert.throws(()=>validateEnrollmentResults([{id:job.id,returnCode:'0'}]));assert.throws(()=>validateEnrollmentResults(Array(21).fill({id:job.id,returnCode:0})));
});
test('remote enrollment dispatch is one-shot across restarts and other device results cannot verify it',()=>{
 const db=new DatabaseSync(':memory:');try{let store=remoteEnrollmentStore(db,'TEST');store.receive([job]);assert.equal(store.candidate().id,job.id);assert.equal(store.acknowledge(job.id,0),false);
 assert.equal(store.dispatch(job),'C:1000000000:ENROLL_FP PIN=700001\tFID=1\tRETRY=1\tOVERWRITE=2\n');store=remoteEnrollmentStore(db,'TEST');assert.equal(store.candidate(),null);assert.equal(store.dispatch(job),null);
 assert.equal(remoteEnrollmentStore(db,'OTHER').acknowledge(job.id,0),false);assert.equal(store.acknowledge(job.id,6),true);assert.deepEqual(store.results().map(row=>({...row})),[{id:job.id,returnCode:6}]);store.confirm([{id:job.id,returnCode:6}]);assert.deepEqual(store.results(),[]);
 }finally{db.close();}
});
test('cancelled approvals and expired enrollment jobs are never sent',()=>{
 const db=new DatabaseSync(':memory:');try{const store=remoteEnrollmentStore(db,'TEST');store.receive([job]);store.decline(job.id);assert.equal(store.candidate(),null);assert.deepEqual(store.results(),[]);store.receive([{...job,id:job.id+1,expiresAt:new Date(0).toISOString()}]);assert.equal(store.candidate(),null);assert.equal(store.results()[0].returnCode,-999);}finally{db.close();}
});
test('claim rechecks device capability, company/branch, active form and single dispatch',async()=>{
 const sql=async(strings,...values)=>{const text=strings.join('?');assert.deepEqual(values,[job.id,7]);for(const pattern of [/d.remote_enrollment_enabled/,/t.admin_id=d.admin_id/,/t.location_id=d.location_id/,/t.expires_at>now\(\)/,/j.dispatched_at IS NULL/])assert.match(text,pattern);return [];};assert.equal(await claimRemoteEnrollment(sql,{id:7},job.id),null);
});
test('only a dispatched, timely device success verifies the bound ticket',async()=>{
 let calls=0;const sql=async(strings,...values)=>{const text=strings.join('?');if(++calls===1){assert.match(text,/j.device_id=/);assert.equal(values.at(-1),7);assert.match(text,/j.dispatched_at IS NOT NULL/);assert.match(text,/j.expires_at>now\(\)/);assert.match(text,/f.return_code=0/);assert.match(text,/t.pin=f.pin/);}else assert.deepEqual(values,[7]);return [];};assert.deepEqual(await syncRemoteEnrollments(sql,{id:7},[{id:job.id,returnCode:0}]),[]);
});

test('website User IDs are preserved exactly in enrollment commands',()=>{
 const db=new DatabaseSync(':memory:');try{const store=remoteEnrollmentStore(db,'TEST'),websiteJob={...job,pin:'ME-DIDE-02'};store.receive([websiteJob]);assert.equal(store.dispatch(websiteJob),'C:1000000000:ENROLL_FP PIN=ME-DIDE-02\tFID=1\tRETRY=1\tOVERWRITE=2\n');for(const pin of ['MA-DIDE-01','EM-DIDE-01','TR-DIDE-01'])assert.equal(validateRemoteJob({...job,pin}).pin,pin);for(const pin of ['AD-DIDE-01','ME-DIDE-02\tFID=9','ME-DIDE-02\nDELETE'])assert.throws(()=>validateRemoteJob({...job,pin}));}finally{db.close();}
});

test('face support is rechecked for queued, pending, dispatched and verified requests',async()=>{
 const queries=[];
 const sql=async(parts)=>{queries.push(parts.join('?'));return [];};
 await claimRemoteEnrollment(sql,{id:7},job.id);
 await remoteEnrollmentPending(sql,{id:7},job.id);
 await syncRemoteEnrollments(sql,{id:7},[{id:job.id,returnCode:0,faceCaptured:true}]);
 assert.equal(queries.length,4);
 for(const query of queries){assert.match(query,/j.enrollment_method<>'face' OR COALESCE\(to_jsonb\(d\)->'capabilities'->'methods'->>'face','false'\)='true'/);assert.match(query,/member_expiry_guard/);}
});

test('Face continuation rechecks the exact active claimed ticket, device and organization',async()=>{
 const {continueFaceEnrollment}=await import('../lib/biometric-remote-enrollment.mjs');
 for(const allowed of [true,false]){
  const sql=async(parts,...values)=>{
   const query=parts.join('?');assert.deepEqual(values,[job.id,7]);
   for(const pattern of [/j.enrollment_method='face'/,/j.dispatched_at IS NOT NULL/,/j.return_code IS NULL/,/d.released_at IS NULL/,/t.used_at IS NULL/,/t.expires_at>now\(\)/,/t.admin_id=d.admin_id AND t.location_id=d.location_id/,/member_expiry_guard/,/biometric_vault_jobs/])assert.match(query,pattern);
   return allowed?[{...job,method:'face'}]:[];
  };
  assert.equal((await continueFaceEnrollment(sql,{id:7},job.id))?.method,allowed?'face':undefined);
 }
 await assert.rejects(continueFaceEnrollment(()=>{throw Error('Must not query');},{id:7},1),/Invalid enrollment continuation/);
});

test('expired failure results may be recorded but can never verify a ticket',async()=>{
 let calls=0;
 await syncRemoteEnrollments(async(parts)=>{
  if(++calls===1){const query=parts.join('?');assert.match(query,/r.code<>0 OR j.expires_at>now\(\) AND t.expires_at>now\(\)/);assert.match(query,/f.return_code=0/);assert.match(query,/r.code=0 AND r.face_captured/);assert.match(query,/j.device_id=/);}
  return [];
 },{id:7},[{id:job.id,returnCode:-999}]);
 assert.equal(calls,2);
});
