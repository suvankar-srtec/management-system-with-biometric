import test from 'node:test';
import assert from 'node:assert/strict';
import {adminPasswordApi} from '../lib/admin-password-api.js';
import {verifyPassword} from '../lib/password.mjs';
const root={id:1,public_id:'sp00',role:'superadmin'};
const body={id:8,password:'Test-only-password-93',confirmPassword:'Test-only-password-93'};
const request=(data=body,options={})=>new Request('https://app.test/api/admin-password',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json',...options.headers},body:JSON.stringify(data)});
test('password reveal requests are rejected without reading stored credentials',async()=>{
 const response=await adminPasswordApi(request({id:8,action:'reveal'}),root,()=>{throw Error('Must not query');});
 assert.equal(response.status,400);
});
test('only the main superadmin can set admin passwords',async()=>{
 for(const user of [null,{role:'admin',public_id:'ad12'},{role:'manager'},{role:'supervisor'},{role:'member'},{role:'superadmin',public_id:'sp01'}]){
  const response=await adminPasswordApi(request(),user,()=>{throw Error('Must not query');});assert.equal(response.status,403);
 }
});
test('password write uses a salted hash and invalidates only the selected active admin credentials',async()=>{
 let stored,calls=0;
 const response=await adminPasswordApi(request(),root,async(parts,...values)=>{
  calls++;const query=parts.join('?');stored=values[0];
  assert.equal(values[1],8);assert.notEqual(stored,body.password);assert.match(stored,/^[a-f0-9]{32}:[a-f0-9]{128}$/);
  assert.match(query,/role='admin' AND archived_at IS NULL/);assert.match(query,/password_ready=TRUE/);
  assert.match(query,/DELETE FROM sessions WHERE user_id IN\(SELECT id FROM updated\)/);
  assert.match(query,/DELETE FROM phone_otp_challenges WHERE user_id IN\(SELECT id FROM updated\)/);
  return [{id:8}];
 });
 assert.equal(calls,1);assert.equal(response.status,200);assert.deepEqual(await response.json(),{saved:true,id:8});
 assert.equal(await verifyPassword(body.password,stored),true);assert.equal(await verifyPassword('wrong-password',stored),false);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('foreign origins and non-JSON posts are rejected before any password update',async()=>{
 for(const headers of [{origin:'https://foreign.test'},{'content-type':'text/plain'},{'sec-fetch-site':'cross-site'}])assert.equal((await adminPasswordApi(request(body,{headers}),root,()=>{throw Error('Must not query');})).status,403);
 assert.equal((await adminPasswordApi(new Request('https://app.test/api/admin-password'),root,()=>{throw Error('Must not query');})).status,405);
});
test('empty, non-text and mismatched passwords cannot change an account',async()=>{
 for(const data of [{...body,password:'',confirmPassword:''},{...body,password:123},{...body,confirmPassword:'different'},{...body,id:0},{...body,id:'8'},null])assert.equal((await adminPasswordApi(request(data),root,()=>{throw Error('Must not query');})).status,400);
});
test('passwords have no minimum length, 128-character cap or composition requirement',async()=>{
 for(const password of ['1','short','x'.repeat(129),' '.repeat(3),'test pass 😃']){
  let stored;const response=await adminPasswordApi(request({...body,password,confirmPassword:password}),root,async(parts,...values)=>{stored=values[0];return [{id:8}];});
  assert.equal(response.status,200);assert.equal(await verifyPassword(password,stored),true);
 }
});
test('superadmin, staff, archived or missing targets return not found without exposing account data',async()=>{
 const response=await adminPasswordApi(request(),root,async()=>[]);assert.equal(response.status,404);assert.deepEqual(await response.json(),{error:'Administrator not found'});
});
test('malformed and excessively large requests cannot update passwords',async()=>{
 for(const text of ['not-json',JSON.stringify({...body,password:'x'.repeat(5000)})]){
  const req=new Request('https://app.test/api/admin-password',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:text});
  assert.equal((await adminPasswordApi(req,root,()=>{throw Error('Must not query');})).status,400);
 }
});
