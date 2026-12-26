import test from 'node:test';
import assert from 'node:assert/strict';
import {companyPasswordApi} from '../lib/company-password-api.js';
import {verifyPassword} from '../lib/password.mjs';
import {defaultOrganizationAccess} from '../lib/organization-access.mjs';
const admin={id:8,role:'admin'};
const body={id:23,kind:'staff',password:'1',confirmPassword:'1'};
const request=(data=body,headers={})=>new Request('https://app.test/api/company-password',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json',...headers},body:JSON.stringify(data)});
const never=()=>{throw Error('Must not query');};
test('only company admins can manage these account passwords',async()=>{
 for(const user of [null,{id:1,role:'superadmin'},{id:2,role:'manager'},{id:3,role:'supervisor'},{id:4,role:'member'}])assert.equal((await companyPasswordApi(request(),user,never)).status,403);
});
test('staff update is atomically company-scoped, limited to subordinate roles and revokes reset links and sessions',async()=>{
 let stored;
 const response=await companyPasswordApi(request(),admin,async(parts,...values)=>{
  const sql=parts.join('?');stored=values[0];assert.deepEqual(values.slice(1),[23,8,true,true]);
  assert.match(sql,/created_by=\? AND archived_at IS NULL/);assert.match(sql,/role='manager' AND \? OR role='supervisor' AND \?/);
  assert.match(sql,/DELETE FROM sessions WHERE user_id IN\(SELECT id FROM updated\)/);assert.match(sql,/DELETE FROM phone_otp_challenges/);return [{id:23}];
 });
 assert.equal(response.status,200);assert.equal(await verifyPassword('1',stored),true);assert.notEqual(stored,'1');assert.deepEqual(await response.json(),{saved:true,id:23});
});
test('members use their own password, session and OTP tables with company scoping',async()=>{
 const response=await companyPasswordApi(request({...body,kind:'member'}),admin,async(parts,...values)=>{
  assert.deepEqual(values.slice(1),[23,8]);const sql=parts.join('?');assert.match(sql,/UPDATE members/);assert.match(sql,/admin_id=\?/);assert.match(sql,/DELETE FROM member_sessions/);assert.match(sql,/DELETE FROM member_otp_challenges/);return [{id:23}];
 });assert.equal(response.status,200);
});
test('foreign-company, archived and privileged targets are not found without exposing account data',async()=>{
 for(const kind of ['member','staff']){const response=await companyPasswordApi(request({...body,kind}),admin,async()=>[]);assert.equal(response.status,404);assert.deepEqual(await response.json(),{error:'Account not found in your company'});}
});
test('role feature permissions constrain staff targets inside the write',async()=>{
 const organization_access=defaultOrganizationAccess();organization_access.roles.admin.features=['employees'];
 await companyPasswordApi(request(),{...admin,organization_access},async(parts,...values)=>{assert.deepEqual(values.slice(1),[23,8,false,true]);return [];});
 assert.equal((await companyPasswordApi(request({...body,kind:'member'}),{...admin,organization_access},never)).status,403);
});
test('origin, body and confirmation validation run before password writes',async()=>{
 for(const headers of [{origin:'https://foreign.test'},{'sec-fetch-site':'cross-site'},{'content-type':'text/plain'}])assert.equal((await companyPasswordApi(request(body,headers),admin,never)).status,403);
 for(const data of [null,{...body,kind:'admin'},{...body,id:'23'},{...body,password:''},{...body,confirmPassword:'other'}])assert.equal((await companyPasswordApi(request(data),admin,never)).status,400);
});
