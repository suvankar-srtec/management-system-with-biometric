import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {remoteEnrollmentStore} from '../scripts/biometric-remote-commands.mjs';
import {biometricUploadEvidence} from '../scripts/biometric-upload-evidence.mjs';
const job=()=>({id:1000000021,pin:'ME-TEST-21',method:'face',expiresAt:new Date(Date.now()+60000).toISOString()});

test('Face camera command waits for profile acknowledgement and requires fresh Face evidence',()=>{
 const db=new DatabaseSync(':memory:');try{
  const j=job(),s=remoteEnrollmentStore(db,'TEST');s.receive([j]);
  assert.equal(s.dispatch(j),'C:1900000021:DATA UPDATE USERINFO PIN=ME-TEST-21\tName=ME-TEST-21\tPri=0\n');
  assert.equal(s.dispatch(j),null);assert.equal(s.faceCandidate(),null);assert.equal(s.dispatchFace(j),null);
  assert.equal(s.observeUpload([{pin:j.pin,type:9}]),false);
  assert.equal(s.acknowledge(j.id,0,'ENROLL_BIO'),false);
  assert.equal(s.acknowledge(1900000021,0,'DATA'),true);
  assert.equal(s.faceCandidate().id,j.id);
  assert.equal(s.dispatchFace(j),'C:1000000021:ENROLL_BIO TYPE=9\tPIN=ME-TEST-21\tCardNo=\tRETRY=3\tOVERWRITE=0\tMODE=1\n');
  assert.equal(s.dispatchFace(j),null);assert.equal(s.faceCandidate(),null);
  assert.equal(s.acknowledge(j.id,0,'ENROLL_FP'),false);
  assert.equal(remoteEnrollmentStore(db,'OTHER').acknowledge(j.id,0,'ENROLL_BIO'),false);
  assert.equal(s.acknowledge(j.id,0,'ENROLL_BIO'),true);assert.deepEqual(s.results(),[]);
  assert.equal(s.observeUpload([{pin:j.pin,type:1},{pin:'OTHER',type:9}]),false);
  assert.equal(s.observeUpload([{pin:j.pin,type:9}]),true);
  assert.deepEqual(s.results().map(r=>({...r})),[{id:j.id,returnCode:0,faceCaptured:true}]);
  assert.deepEqual(remoteEnrollmentStore(db,'TEST').results().map(r=>({...r})),[{id:j.id,returnCode:0,faceCaptured:true}]);
 }finally{db.close();}
});

test('failed setup, cancelled continuation and expired tickets cannot start Face capture',()=>{
 for(const reason of ['failed','cancelled','expired']){
  const db=new DatabaseSync(':memory:');try{
   const j=job(),s=remoteEnrollmentStore(db,'TEST');s.receive([j]);s.dispatch(j);
   s.acknowledge(1900000021,reason==='failed'?-1:0,'DATA');
   if(reason==='cancelled')s.cancelFace(j.id);
   if(reason==='expired')db.prepare('UPDATE remote_enrollment_commands SET expires_at=0').run();
   assert.equal(s.faceCandidate(),null);assert.equal(s.dispatchFace(j),null);
   assert.equal(s.acknowledge(j.id,0,'ENROLL_BIO'),false);
   assert.equal(s.observeUpload([{pin:j.pin,type:9}]),false);
  }finally{db.close();}
 }
});

test('upgrading an old combined Face queue never resends its camera command',()=>{
 const db=new DatabaseSync(':memory:');try{
  const j=job();
  db.exec("CREATE TABLE remote_enrollment_commands(id INTEGER PRIMARY KEY,serial TEXT,pin TEXT,expires_at INTEGER,sent_at INTEGER,return_code INTEGER,result_synced INTEGER DEFAULT 0,method TEXT,face_seen_at INTEGER,face_setup_id INTEGER,face_setup_code INTEGER)");
  db.prepare("INSERT INTO remote_enrollment_commands(id,serial,pin,expires_at,sent_at,method,face_setup_id,face_setup_code) VALUES(?,'TEST',?,?,?,'face',1900000021,0)").run(j.id,j.pin,Date.parse(j.expiresAt),Date.now());
  const s=remoteEnrollmentStore(db,'TEST');assert.equal(s.faceCandidate(),null);assert.equal(s.dispatchFace(j),null);
 }finally{db.close();}
});

test('upload evidence exposes only valid credential metadata',()=>{
 const payload=Buffer.from('BIODATA Pin=ME-TEST-21\tType=9\tValid=1\tTmp=YWJjZA==\tName=Private\nPin=ME-TEST-21 Type=9 Valid=1 Tmp=YWJjZA==\nPin=BAD Type=9 Valid=0 Tmp=YWJjZA==');
 assert.deepEqual(biometricUploadEvidence(payload),[{pin:'ME-TEST-21',type:9}]);
 assert.deepEqual(biometricUploadEvidence(Buffer.from('Pin=BAD Type=9 Valid=1')),[]);
 assert.deepEqual(biometricUploadEvidence('invalid'),[]);
});

test('Face capture uses the renewed deadline from camera-stage authorization',()=>{
 const db=new DatabaseSync(':memory:');try{
  const first=job(),s=remoteEnrollmentStore(db,'TEST');s.receive([first]);s.dispatch(first);s.acknowledge(1900000021,0,'DATA');
  const renewed={...first,expiresAt:new Date(Date.now()+120000).toISOString()};
  assert.ok(s.dispatchFace(renewed));
  const report=s.diagnostics()[0];assert.equal(report.expiresAt,Date.parse(renewed.expiresAt));assert.ok(report.faceCommandSentAt);assert.equal(report.setupReturnCode,0);
  assert.equal(JSON.stringify(report).includes(first.pin),false);
 }finally{db.close();}
});

test('legacy Face profile is per reader and each job stays bound to its selected capture type',()=>{
 const db=new DatabaseSync(':memory:');try{
  let selected=2;
  const j=job(),s=remoteEnrollmentStore(db,'LEGACY',{faceType:()=>selected}),other=remoteEnrollmentStore(db,'MODERN');
  s.receive([j]);s.dispatch(j);s.acknowledge(1900000021,0,'DATA');selected=9;
  assert.equal(s.dispatchFace(j),'C:1000000021:ENROLL_BIO TYPE=2\tPIN=ME-TEST-21\tCardNo=\tRETRY=3\tOVERWRITE=0\n');
  assert.equal(s.diagnostics()[0].faceType,2);
  assert.equal(s.observeUpload([{pin:j.pin,type:1},{pin:j.pin,type:9}]),false);
  assert.equal(s.acknowledge(j.id,0,'ENROLL_FP'),false);
  assert.equal(s.acknowledge(j.id,0,'ENROLL_BIO'),true);assert.deepEqual(s.results(),[]);
  assert.equal(s.observeUpload([{pin:j.pin,type:2}]),true);assert.equal(s.results()[0].faceCaptured,true);
  const modern={...j,id:j.id+1};other.receive([modern]);other.dispatch(modern);other.acknowledge(1900000022,0,'DATA');assert.match(other.dispatchFace(modern),/TYPE=9/);
 }finally{db.close();}
});
