import test from 'node:test';
import assert from 'node:assert/strict';
import {biometricAdminApi} from '../lib/biometric-admin-api.js';
const post=body=>new Request('https://app.example/api/biometric-admin',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://app.example'},body:JSON.stringify(body)});
test('members, managers and staff cannot manage devices',async()=>{
 for(const role of ['member','manager','supervisor'])assert.equal((await biometricAdminApi(post({action:'create'}),{id:8,role},()=>{throw new Error('Must not query');})).status,403);
});
test('organization admin cannot register a device in another organization',async()=>{
 assert.equal((await biometricAdminApi(post({action:'create',adminId:99,locationId:3,serial:'TEST',name:'Test'}),{id:8,role:'admin'},()=>{throw new Error('Must not query');})).status,400);
});
test('foreign device is rejected before changing mappings or credentials',async()=>{
 let calls=0;
 const sql=async(strings,...values)=>{calls++;assert.match(strings.join('?'),/admin_id=/);assert.deepEqual(values,[99,false,8]);return [];};
 assert.equal((await biometricAdminApi(post({action:'map',deviceId:99,pin:'7',personId:5,kind:'member'}),{id:8,role:'admin'},sql)).status,404);
 assert.equal(calls,1);
});
test('mapping creation validates target organization, branch and account type in the write',async()=>{
 let calls=0;
 const sql=async(strings,...values)=>{calls++;const query=strings.join('?');if(calls===1)return [{id:4,serial:'TEST',admin_id:8,location_id:3}];
  assert.match(query,/INSERT INTO biometric_mappings/);assert.match(query,/members WHERE/);assert.match(query,/users WHERE/);assert.match(query,/location_id=/);assert.match(query,/archived_at IS NULL/);assert.match(query,/created_by=/);assert.ok(values.includes(3));return [];};
 const result=await biometricAdminApi(post({action:'map',deviceId:4,pin:'7',personId:999,kind:'staff'}),{id:8,role:'admin'},sql);
 assert.equal(result.status,404);assert.equal(calls,2);
});
test('cross-origin writes cannot change devices',async()=>{
 const request=new Request('https://app.example/api/biometric-admin',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://other.example'},body:'{}'});
 assert.equal((await biometricAdminApi(request,{id:8,role:'admin'},()=>{throw new Error('Must not query');})).status,403);
});
