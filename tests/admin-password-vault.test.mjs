import test from 'node:test';
import assert from 'node:assert/strict';
import {sealAdminPassword,openAdminPassword} from '../lib/admin-password-vault.mjs';
import {adminPasswordApi} from '../lib/admin-password-api.js';
import {verifyPassword} from '../lib/password.mjs';
const root={id:1,public_id:'sp00',role:'superadmin',name:'Root'};
const request=body=>new Request('https://app.test/api/admin-password',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify(body)});
test('encrypted admin password copies retain exact text and are bound to account and current hash',()=>{
 process.env.ADMIN_PASSWORD_VAULT_KEY='ab'.repeat(32);
 try{
  const password='  Synthetic \u{1f600} password  ',encoded=sealAdminPassword(password,8,'hash');
  assert.equal(openAdminPassword(encoded,8,'hash'),password);
  assert.notEqual(encoded,sealAdminPassword(password,8,'hash'));
  assert.ok(!encoded.includes(password));
  assert.throws(()=>openAdminPassword(encoded,9,'hash'));
  assert.throws(()=>openAdminPassword(encoded,8,'changed hash'));
  assert.throws(()=>openAdminPassword(encoded.slice(0,-2)+(encoded.endsWith('ff')?'00':'ff'),8,'hash'));
 }finally{delete process.env.ADMIN_PASSWORD_VAULT_KEY;}
});
test('only main superadmin can reveal, and reads are audited without secret values',async()=>{
 process.env.ADMIN_PASSWORD_VAULT_KEY='ab'.repeat(32);
 try{
  for(const user of [null,{role:'admin',public_id:'ad01'},{role:'member'},{role:'employee'},{role:'superadmin',public_id:'sp01'}])assert.equal((await adminPasswordApi(request({id:8,action:'reveal'}),user,()=>{throw Error('Unauthorized query');})).status,403);
  let calls=0;
  const response=await adminPasswordApi(request({id:8,action:'reveal'}),root,async(parts,...values)=>{
   const query=parts.join('?');calls++;
   if(calls===1){assert.match(query,/u.password=v.password_hash/);assert.match(query,/u.role='admin' AND u.archived_at IS NULL/);return [{ciphertext:sealAdminPassword('Synthetic secret',8,'hash'),password_hash:'hash'}];}
   assert.match(query,/INSERT INTO audit_records/);assert.ok(!JSON.stringify(values).includes('Synthetic secret'));return [];
  });
  assert.equal(calls,2);assert.deepEqual(await response.json(),{password:'Synthetic secret'});assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.equal((await adminPasswordApi(request({id:8,action:'reveal'}),root,async()=>[])).status,409);
  assert.equal((await adminPasswordApi(request({id:8,action:'reveal',password:'extra'}),root,()=>{throw Error('Unexpected query');})).status,400);
 }finally{delete process.env.ADMIN_PASSWORD_VAULT_KEY;}
});
test('password reset commits encrypted copy with account change and session revocation',async()=>{
 process.env.ADMIN_PASSWORD_VAULT_KEY='ab'.repeat(32);
 try{
  const response=await adminPasswordApi(request({id:8,password:'Synthetic secret',confirmPassword:'Synthetic secret'}),root,async(parts,...values)=>{
   const query=parts.join('?');assert.match(query,/INSERT INTO admin_password_vault/);assert.match(query,/DELETE FROM sessions/);assert.match(query,/DELETE FROM phone_otp_challenges/);
   assert.equal(await verifyPassword('Synthetic secret',values[0]),true);assert.equal(values[1],8);assert.equal(openAdminPassword(values[3],8,values[0]),'Synthetic secret');assert.ok(!values.includes('Synthetic secret'));return [{id:8}];
  });assert.equal(response.status,200);
 }finally{delete process.env.ADMIN_PASSWORD_VAULT_KEY;}
});
