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
 const sql=async(strings,...values)=>{const text=strings.join('?');assert.match(text,/d.admin_id=/);assert.match(text,/d.enabled=TRUE/);assert.deepEqual(values,[8,true,3,false,'Other branch']);assert.doesNotMatch(text,/token_hash|serial/);return [{id:4,name:'Entrance'}];};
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
