import test from 'node:test';
import assert from 'node:assert/strict';
import {biometricEnrollmentApi} from '../lib/biometric-enrollment-api.js';
import {enrollmentTokenHash} from '../lib/biometric-enrollment.mjs';
const request=body=>new Request('https://app.test/api/biometric-enrollment',{method:'POST',headers:{'Origin':'https://app.test','Content-Type':'application/json'},body:JSON.stringify(body)});
test('only company admins and assigned managers can enroll people',async()=>{
 for(const role of ['member','supervisor','superadmin'])assert.equal((await biometricEnrollmentApi(request({}),{role,id:1},()=>{throw Error('Must not query');})).status,403);
 assert.equal((await biometricEnrollmentApi(request({}),{role:'manager',id:1,created_by:8},()=>{throw Error('Must not query');})).status,403);
});
test('enrollment discovery returns names only and scopes managers to their assigned branch',async()=>{
 const sql=async(strings,...values)=>{const text=strings.join('?');assert.match(text,/d.admin_id=/);assert.match(text,/d.enabled=TRUE/);assert.deepEqual(values,[0,8,true,3,false,'Other branch']);assert.doesNotMatch(text,/token_hash|serial/);return [{id:4,name:'Entrance'}];};
 const response=await biometricEnrollmentApi(new Request('https://app.test/api/biometric-enrollment?locationId=99&locationName=Other%20branch'),{role:'manager',id:2,created_by:8,location_id:3},sql);assert.equal(response.status,200);assert.equal((await response.json()).required,true);
});
test('a start request cannot use another company device or an already mapped PIN',async()=>{
 const sql=async(strings,...values)=>{const text=strings.join('?');assert.match(text,/d.admin_id=/);assert.match(text,/NOT EXISTS\(SELECT 1 FROM biometric_mappings/);assert.ok(values.includes(8));return [];};
 assert.equal((await biometricEnrollmentApi(request({action:'start',deviceId:99,pin:'E104',kind:'staff'}),{id:8,role:'admin'},sql)).status,409);
});
test('verification requires a fresh fingerprint event, not a card or password scan',async()=>{
 let calls=0;const sql=async(strings,...values)=>{calls++;const text=strings.join('?');if(calls===1){assert.match(text,/e.verify='1'/);assert.match(text,/e.received_at>=t.created_at/);assert.match(text,/requested_by=/);assert.match(text,/NOT EXISTS\(SELECT 1 FROM biometric_mappings/);return [];}return [{verified_at:null,expires_at:new Date(Date.now()+60000).toISOString(),used_at:null,enabled:true}];};
 const response=await biometricEnrollmentApi(request({action:'status',token:'a'.repeat(64)}),{id:8,role:'admin'},sql);assert.equal((await response.json()).status,'waiting');
});
test('expired verification and cross-origin requests cannot be used',async()=>{
 const sql=async(strings)=>strings.join('?').includes('WITH candidate')?[]:[{verified_at:new Date(),expires_at:new Date(0),enabled:true}];
 assert.equal((await biometricEnrollmentApi(request({action:'status',token:'a'.repeat(64)}),{id:8,role:'admin'},sql)).status,409);
 const foreign=new Request('https://app.test/api/biometric-enrollment',{method:'POST',headers:{'Origin':'https://other.test'},body:'{}'});assert.equal((await biometricEnrollmentApi(foreign,{id:8,role:'admin'},()=>{throw Error('Must not query');})).status,403);
 assert.equal(enrollmentTokenHash(''),null);assert.throws(()=>enrollmentTokenHash('bad'));assert.notEqual(enrollmentTokenHash('a'.repeat(64)),'a'.repeat(64));
});

test('automatic enrollment uses a scoped exclusive device lease without a typed PIN',async()=>{
 const sql=async(strings,...values)=>{assert.match(strings.join('?'),/start_automatic_biometric_enrollment/);assert.deepEqual(values.slice(1,6),[4,8,2,'member',3]);return [{started:true}];};
 const response=await biometricEnrollmentApi(request({action:'automatic',deviceId:4,kind:'member',token:'b'.repeat(64)}),{id:2,role:'manager',created_by:8,location_id:3},sql);
 assert.equal(response.status,200);assert.equal((await response.json()).status,'waiting');
 const busy=await biometricEnrollmentApi(request({action:'automatic',deviceId:4,kind:'staff',token:'b'.repeat(64)}),{id:8,role:'admin'},async()=>[{started:false}]);assert.equal(busy.status,409);
});
test('automatic verification captures only unlinked fresh fingerprint IDs and respects other registrations',async()=>{
 let calls=0;const sql=async(strings)=>{const text=strings.join('?');if(++calls===1){assert.match(text,/t.pin='' OR e.pin=t.pin/);assert.match(text,/SET pin=candidate.pin/);assert.match(text,/m.pin=e.pin/);assert.match(text,/reserved.pin=e.pin/);assert.match(text,/ORDER BY e.id ASC/);assert.match(text,/e.verify='1'/);return [];}return [{verified_at:new Date(),expires_at:new Date(Date.now()+60000),enabled:true}];};
 assert.equal((await(await biometricEnrollmentApi(request({action:'status',token:'c'.repeat(64)}),{id:8,role:'admin'},sql)).json()).status,'verified');
});
test('closing a form releases only its own unused enrollment',async()=>{
 const sql=async(strings,...values)=>{assert.match(strings.join('?'),/expires_at=now()/);assert.match(strings.join('?'),/used_at IS NULL/);assert.deepEqual(values.slice(1),[2,8,false,3]);return [];};
 assert.equal((await biometricEnrollmentApi(request({action:'cancel',token:'c'.repeat(64)}),{id:2,role:'manager',created_by:8,location_id:3},sql)).status,200);
});

test('remote enrollment start is scoped and does not accept a client-selected device User ID',async()=>{
 const sql=async(strings,...values)=>{assert.match(strings.join('?'),/start_account_biometric_enrollment/);assert.deepEqual(values.slice(1),[4,8,2,'staff',3,'EM']);return [{started:{pin:'EM-TEST-01'}}];};
 assert.equal((await biometricEnrollmentApi(request({action:'remote',method:'fingerprint',deviceId:4,kind:'staff',token:'b'.repeat(64),pin:'D101'}),{id:2,role:'manager',created_by:8,location_id:3},sql)).status,200);
});
test('remote cancellation and failure cannot turn the verification tick green',async()=>{
 for(const return_code of [6,5,4,-1002]){let calls=0;const sql=async()=>++calls===1?[]:[{verified_at:null,expires_at:new Date(Date.now()+60000),enabled:true,remote_id:1000000000,command_expires_at:new Date(Date.now()+60000),return_code}];assert.equal((await biometricEnrollmentApi(request({action:'status',token:'c'.repeat(64)}),{id:8,role:'admin'},sql)).status,409);}
});

test('remote enrollment reserves the correct website ID prefix for each account type',async()=>{
 for(const [kind,prefix] of [['member','ME'],['staff','MA'],['staff','EM']]){const sql=async(strings,...values)=>{assert.match(strings.join('?'),/start_account_biometric_enrollment/);assert.equal(values.at(-1),prefix);return [{started:{pin:prefix+'-TEST-01'}}];};const response=await biometricEnrollmentApi(request({action:'remote',method:'fingerprint',deviceId:4,kind,accountPrefix:prefix,token:'b'.repeat(64)}),{id:8,role:'admin'},sql);assert.equal((await response.json()).userId,prefix+'-TEST-01');}
 for(const [kind,prefix] of [['member','MA'],['staff','ME'],['staff','AD']])assert.equal((await biometricEnrollmentApi(request({action:'remote',method:'fingerprint',deviceId:4,kind,accountPrefix:prefix,token:'b'.repeat(64)}),{id:8,role:'admin'},()=>{throw Error('Must not query');})).status,400);
});

test('old scan-only clients are directed to refresh for enrollment-capable devices',async()=>{const response=await biometricEnrollmentApi(request({action:'automatic',deviceId:4,kind:'member',token:'a'.repeat(64)}),{id:8,role:'admin'},async()=>[{started:false,remote_required:true}]);assert.equal(response.status,409);assert.match((await response.json()).error,/Refresh the page/);});

test('saved fingerprint discovery checks the member company and branch without returning templates',async()=>{
 const result=await biometricEnrollmentApi(new Request('https://app.test/api/biometric-enrollment?memberId=42&locationId=3'),{id:8,role:'admin'},async(parts,...values)=>{
  const query=parts.join('?');if(query.includes('biometric_vault_jobs')){assert.ok(values.includes(42));assert.match(query,/mapping.admin_id=/);return [];}assert.equal(values[0],42);assert.match(query,/m.admin_id=d.admin_id AND m.location_id=d.location_id/);assert.match(query,/m.archived_at IS NULL/);assert.doesNotMatch(query,/template|password|token_hash/);return [{id:4,linked_pin:'ME-TEST-42'}];
 });assert.equal((await result.json()).devices[0].linked_pin,'ME-TEST-42');
 assert.equal((await biometricEnrollmentApi(new Request('https://app.test/api/biometric-enrollment?memberId=abc'),{id:8,role:'admin'},()=>{throw Error('Unexpected query');})).status,400);
});

test('existing-member enrollment cannot be requested for staff or a nonnumeric member ID',async()=>{
 for(const body of [{kind:'staff',memberId:42},{kind:'member',memberId:'42'}])assert.equal((await biometricEnrollmentApi(request({action:'remote',method:'fingerprint',deviceId:4,token:'a'.repeat(64),...body}),{id:8,role:'admin'},()=>{throw Error('Unexpected query');})).status,400);
});

test('an in-flight Face request stops if the reader reports unsupported or unknown capability',async()=>{
 for(const face_support of ['false',null]){
  let calls=0;
  const sql=async()=>++calls===1?[]:[{verified_at:null,expires_at:new Date(Date.now()+60000),enabled:true,remote_id:1000000000,enrollment_method:'face',face_support,command_expires_at:new Date(Date.now()+60000)}];
  const response=await biometricEnrollmentApi(request({action:'status',token:'c'.repeat(64)}),{id:8,role:'admin'},sql);
  assert.equal(response.status,409);
  assert.equal((await response.json()).code,face_support==='false'?'FACE_UNSUPPORTED':'FACE_CAPABILITIES_UNKNOWN');
 }
});

test('remote enrollment rejects missing method before allocating any fingerprint job',async()=>{
 const response=await biometricEnrollmentApi(request({action:'remote',deviceId:4,kind:'member',token:'b'.repeat(64)}),{id:8,role:'admin'},()=>{throw Error('Must not allocate');});
 assert.equal(response.status,400);assert.equal((await response.json()).code,'ENROLLMENT_METHOD_REQUIRED');
});

test('existing member Face response confirms Face and queues no implicit fingerprint job',async()=>{
 const sql=(parts,...values)=>({query:parts.join('?'),values});
 sql.transaction=async queries=>{
  assert.match(queries[1].query,/INSERT INTO biometric_remote_jobs\(token_hash,device_id,pin,enrollment_method\)/);
  assert.ok(queries[1].values.includes('face'));
  return [[],[{pin:'ME-TEST-42'}]];
 };
 const response=await biometricEnrollmentApi(request({action:'remote',method:'face',deviceId:4,kind:'member',memberId:42,token:'b'.repeat(64)}),{id:8,role:'admin'},sql);
 assert.equal(response.status,200);assert.equal((await response.json()).method,'face');
});

test('a linked Face user remains enrolled even with zero fingerprint templates',async()=>{
 const response=await biometricEnrollmentApi(new Request('https://app.test/api/biometric-enrollment?memberId=42&locationId=3'),{id:8,role:'admin'},async parts=>{
  if(parts.join('?').includes('biometric_vault_jobs'))return [{device_id:4,operation:'backup',state:'complete',fingerprint_count:0,enrollment_method:null,face_attendance_seen:true,pending:false}];
  return [{id:4,linked_pin:'ME-TEST-42'}];
 });
 assert.equal((await response.json()).devices[0].linked_pin,'ME-TEST-42');
});
