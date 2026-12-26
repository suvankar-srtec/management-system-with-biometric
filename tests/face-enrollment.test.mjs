import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {remoteEnrollmentStore} from '../scripts/biometric-remote-commands.mjs';
import {biometricUploadEvidence} from '../scripts/biometric-upload-evidence.mjs';

const job=()=>({id:1000000021,pin:'ME-TEST-21',method:'face',expiresAt:new Date(Date.now()+60000).toISOString()});
test('face registration requires profile acknowledgement, face acknowledgement and fresh face upload',()=>{
 const db=new DatabaseSync(':memory:');try{
  const j=job(),s=remoteEnrollmentStore(db,'TEST');s.receive([j]);
  assert.match(s.dispatch(j),/DATA UPDATE USERINFO.*\nC:1000000021:ENROLL_BIO type=9\tno=0\tpin=ME-TEST-21\tcardno=\tretry=3\toverwrite=0\tmode=1\n/);
  assert.equal(s.dispatch(j),null);
  assert.equal(s.acknowledge(j.id,0,'ENROLL_FP'),false);
  assert.equal(remoteEnrollmentStore(db,'OTHER').acknowledge(j.id,0,'ENROLL_BIO'),false);
  assert.equal(s.acknowledge(j.id,0,'ENROLL_BIO'),true);assert.deepEqual(s.results(),[]);
  assert.equal(s.observeUpload([{pin:j.pin,type:1},{pin:'OTHER',type:9}]),false);
  assert.equal(s.observeUpload([{pin:j.pin,type:9}]),true);assert.deepEqual(s.results(),[]);
  assert.equal(s.acknowledge(1900000021,0,'DATA'),true);
  assert.deepEqual(s.results().map(r=>({...r})),[{id:j.id,returnCode:0,faceCaptured:true}]);
  assert.deepEqual(remoteEnrollmentStore(db,'TEST').results().map(r=>({...r})),[{id:j.id,returnCode:0,faceCaptured:true}]);
 }finally{db.close();}
});
test('failed profile setup and expired face requests cannot report success',()=>{
 const db=new DatabaseSync(':memory:');try{
  const j=job(),s=remoteEnrollmentStore(db,'TEST');s.receive([j]);s.dispatch(j);
  s.acknowledge(1900000021,-1,'DATA');assert.equal(s.acknowledge(j.id,0,'ENROLL_BIO'),false);
  assert.equal(s.results()[0].returnCode,-1100);
  const expired={...j,id:j.id+1,expiresAt:new Date(0).toISOString()};s.receive([expired]);s.candidate();
  assert.equal(s.results().find(r=>r.id===expired.id).returnCode,-999);
 }finally{db.close();}
});
test('upload evidence exposes only valid credential metadata',()=>{
 const payload=Buffer.from('BIODATA Pin=ME-TEST-21\tType=9\tValid=1\tTmp=YWJjZA==\tName=Private\nPin=ME-TEST-21 Type=9 Valid=1 Tmp=YWJjZA==\nPin=BAD Type=9 Valid=0 Tmp=YWJjZA==');
 assert.deepEqual(biometricUploadEvidence(payload),[{pin:'ME-TEST-21',type:9}]);
 assert.deepEqual(biometricUploadEvidence(Buffer.from('Pin=BAD Type=9 Valid=1')),[]);
 assert.deepEqual(biometricUploadEvidence('invalid'),[]);
});
