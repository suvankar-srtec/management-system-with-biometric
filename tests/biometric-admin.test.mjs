process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);
import test from 'node:test';
import assert from 'node:assert/strict';
import {biometricAdminApi} from '../lib/biometric-admin-api.js';
const post=body=>new Request('https://app.example/api/biometric-admin',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://app.example'},body:JSON.stringify(body)});
test('device registration enables remote enrollment without a separate setup step',async()=>{
 const response=await biometricAdminApi(post({action:'create',adminId:8,locationId:3,serial:'TEST',name:'Test'}),{id:1,role:'superadmin'},async parts=>{const query=parts.join('?');if(query.startsWith('SELECT organization_access'))return [{organization_access:null}];assert.match(query,/receiver_config_ciphertext,remote_enrollment_enabled\)/);assert.match(query,/TRUE FROM users/);return [{id:4,serial:'TEST'}];});assert.equal(response.status,201);
});
test('members, managers and staff cannot manage devices',async()=>{
 for(const role of ['admin','member','manager','supervisor'])assert.equal((await biometricAdminApi(post({action:'create'}),{id:8,role},()=>{throw new Error('Must not query');})).status,403);
});
test('organization admin cannot register a device in another organization',async()=>{
 assert.equal((await biometricAdminApi(post({action:'create',adminId:99,locationId:3,serial:'TEST',name:'Test'}),{id:8,role:'admin'},()=>{throw new Error('Must not query');})).status,403);
});
test('foreign device is rejected before changing mappings or credentials',async()=>{
 let calls=0;
 const sql=async(strings,...values)=>{calls++;assert.match(strings.join('?'),/admin_id=/);assert.deepEqual(values,[99,true,1]);return [];};
 assert.equal((await biometricAdminApi(post({action:'map',deviceId:99,pin:'7',personId:5,kind:'member'}),{id:1,role:'superadmin'},sql)).status,404);
 assert.equal(calls,1);
});
test('mapping creation validates target organization, branch and account type in the write',async()=>{
 let calls=0;
 const sql=async(strings,...values)=>{calls++;const query=strings.join('?');if(calls===1)return [{id:4,serial:'TEST',admin_id:8,location_id:3}];
  assert.match(query,/INSERT INTO biometric_mappings/);assert.match(query,/members WHERE/);assert.match(query,/users WHERE/);assert.match(query,/location_id=/);assert.match(query,/archived_at IS NULL/);assert.match(query,/created_by=/);assert.ok(values.includes(3));return [];};
 const result=await biometricAdminApi(post({action:'map',deviceId:4,pin:'7',personId:999,kind:'staff'}),{id:1,role:'superadmin'},sql);
 assert.equal(result.status,404);assert.equal(calls,2);
});
test('cross-origin writes cannot change devices',async()=>{
 const request=new Request('https://app.example/api/biometric-admin',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://other.example'},body:'{}'});
 assert.equal((await biometricAdminApi(request,{id:8,role:'admin'},()=>{throw new Error('Must not query');})).status,403);
});

test('one device lists every company user type while retaining branch and ownership filters',async()=>{
 const people=[['Company admin','staff'],['Manager','staff'],['Supervisor','staff'],['Trainer','staff'],['Member','member']].map(([role_name,kind],index)=>({id:index+1,name:role_name,role_name,kind}));
 const sql=async(strings,...values)=>{const query=strings.join('?');
  if(query.includes("FROM users WHERE role='admin'"))return [{id:8}];
  if(query.includes('SELECT l.id,l.name'))return [{id:3,admin_id:8}];
  if(query.includes('SELECT id,serial,name'))return [{id:4,admin_id:8,location_id:3}];
  if(query.includes(' AS role_name')){
   assert.match(query,/u.role='admin' AND u.id=\?/);assert.match(query,/u.location_id IS NULL OR u.location_id=\?/);
   assert.match(query,/u.created_by=\? AND u.location_id=\?/);assert.match(query,/COALESCE\(er.name/);assert.ok(values.includes(8));assert.ok(values.includes(3));return people;
  }
  return [];
 };
 const response=await biometricAdminApi(new Request('https://app.example/api/biometric-admin?device=4'),{id:1,role:'superadmin'},sql);
 assert.equal(response.status,200);assert.deepEqual((await response.json()).people,people);
});

test('company admin link is explicitly limited to the device owner and its branch',async()=>{
 let queries=0;const sql=async(strings,...values)=>{
  const query=strings.join('?');queries++;
  if(queries===1)return [{id:4,admin_id:8,location_id:3}];
  if(query.includes('INSERT INTO biometric_mappings')){
   assert.match(query,/role='admin' AND id=\?/);assert.match(query,/location_id IS NULL OR location_id=\?/);assert.match(query,/role IN \('manager','supervisor'\) AND created_by=\? AND location_id=\?/);
   assert.ok(values.includes(8));assert.ok(values.includes(3));return [{pin:'OWNER'}];
  }
  return [];
 };
 const response=await biometricAdminApi(post({action:'map',deviceId:4,pin:'OWNER',personId:8,kind:'staff'}),{id:1,role:'superadmin'},sql);
 assert.equal(response.status,200);assert.equal((await response.json()).saved,true);
});

test('company-specific embedded setup rejects foreign and malformed company selectors',async()=>{
 const sql=()=>{throw Error('Must not query');};
 assert.equal((await biometricAdminApi(new Request('https://app.example/api/biometric-admin?adminId=99'),{id:8,role:'admin'},sql)).status,403);
 assert.equal((await biometricAdminApi(new Request('https://app.example/api/biometric-admin?adminId=bad'),{id:8,role:'superadmin'},sql)).status,400);
});
