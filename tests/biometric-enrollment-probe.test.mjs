import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {enrollmentProbe} from '../scripts/biometric-enrollment-probe.mjs';
test('opt-in enrollment probe is scoped, one-shot, non-overwriting, expiring and stores no templates',()=>{
 const dir=mkdtempSync(join(tmpdir(),'enrollment-probe-')),path=join(dir,'probe.json');try{
  const write=patch=>writeFileSync(path,JSON.stringify({serial:'TEST',pin:'900731',id:1900000001,action:'enroll',expiresAt:Date.now()+60000,state:'queued',...patch}));
  write();const probe=enrollmentProbe(path,'TEST');assert.equal(enrollmentProbe(path,'OTHER').next(),null);
  assert.equal(probe.next(),'C:1900000001:ENROLL_FP PIN=900731\tFID=1\tRETRY=1\tOVERWRITE=2\n');assert.equal(probe.next(),null);
  assert.equal(probe.acknowledge(1900000001,6,'DATA'),false);assert.equal(probe.acknowledge(1900000001,6,'ENROLL_FP'),true);assert.equal(probe.status().returnCode,6);
  write({action:'query'});probe.next();probe.observe('USER PIN=900731\tName=Test\tPasswd=private\tTMP=sensitive');const saved=readFileSync(path,'utf8');assert.doesNotMatch(saved,/private|sensitive|TMP|Passwd/);assert.equal(probe.status().userFound,true);
  for(const patch of [{pin:'D101'},{pin:'900731\n'},{action:'DELETE'},{action:'create'},{expiresAt:0}]){write(patch);assert.equal(probe.next(),null);}
 }finally{rmSync(dir,{recursive:true,force:true});}
});
