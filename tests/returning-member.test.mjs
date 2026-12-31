import test from 'node:test';
import assert from 'node:assert/strict';
import {returningMemberApi} from '../lib/returning-member-api.js';
import {startExistingMemberEnrollment} from '../lib/existing-member-enrollment.mjs';
const request=(method,body)=>new Request('https://app.test/api/returning-member',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('mobile lookup normalizes the number, includes archives and preserves shared-number choices',async()=>{
 let query;const matches=[{id:1,name:'One',archived:true},{id:2,name:'Two',archived:false}];
 const result=await returningMemberApi(request('POST',{phone:'9876543210',country:'IN'}),{role:'admin',id:7},async(parts,...values)=>{query={text:parts.join('?'),values};return matches;});
 assert.deepEqual(await result.json(),{matches});assert.deepEqual(query.values,[7,'+919876543210',true,null]);
 assert.match(query.text,/m.archived_at IS NOT NULL AS archived/);assert.match(query.text,/mapping.member_id=m.id/);assert.match(query.text,/mapping.location_id=m.location_id/);
 assert.doesNotMatch(query.text,/password|token_hash|ciphertext|\.template\b|UPDATE|INSERT/i);
});
test('manager lookup and restore are restricted to the assigned company and branch',async()=>{
 const captured=[];const manager={role:'manager',id:9,created_by:7,location_id:3};const sql=async(parts,...values)=>{captured.push({text:parts.join('?'),values});return [{id:42,memberId:'ME-TEST-42',archived:true,requiresRenewal:false}];};
 await returningMemberApi(request('POST',{phone:'+919876543210',adminId:99,locationId:99}),manager,sql);
 assert.deepEqual(captured[0].values,[7,'+919876543210',false,3]);
 assert.equal((await returningMemberApi(request('PATCH',{id:42,phone:'+919876543210'}),manager,sql)).status,200);
 assert.deepEqual(captured[2].values,[42,7,'+919876543210',false,3,7]);assert.match(captured[2].text,/archived_at IS NOT NULL/);
 assert.match(captured[2].text,/valid_to>=/);
 assert.doesNotMatch(captured[2].text,/SET[^;]*?(valid_to=|valid_from=|public_id=)|INSERT INTO|DELETE FROM/);
});

test('expired returning members require payment without restoring their account or fingerprint',async()=>{
 for(const archived of [true,false]){
  let queries=0;const target={id:42,memberId:'ME-TEST-42',archived,requiresRenewal:true};
  const response=await returningMemberApi(request('PATCH',{id:42,phone:'+919876543210'}),{role:'admin',id:7},async(parts)=>{queries++;assert.doesNotMatch(parts.join(''),/UPDATE|INSERT|DELETE/);return [target];});
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{...target,renewalRequired:true,restoreAfterPayment:archived});assert.equal(queries,1);
 }
});

test('selecting an active existing member queues restoration of a saved fingerprint without re-enrollment',async()=>{
 const target={id:42,archived:false,requiresRenewal:false};let calls=0;
 const result=await returningMemberApi(request('PATCH',{id:42,phone:'+919876543210'}),{role:'admin',id:7},async(parts,...values)=>{calls++;if(calls===1)return [target];assert.match(parts.join('?'),/INSERT INTO biometric_vault_jobs/);assert.match(parts.join('?'),/biometric_restore_eligible/);assert.match(parts.join('?'),/fingerprint_count>0/);assert.ok(values.includes(42));return [];});
 assert.equal(result.status,200);assert.equal(calls,2);
});
test('restore does not create another member when the match changed or already restored',async()=>{
 assert.equal((await returningMemberApi(request('PATCH',{id:42,phone:'+919876543210'}),{role:'admin',id:7},async()=>[])).status,409);
});
test('unauthorized roles, invalid contact and invalid restoration IDs never write',async()=>{
 const sql=()=>{throw Error('Unexpected query');};
 for(const user of [{role:'member',id:42},{role:'supervisor',id:8},{role:'superadmin',id:1},{role:'manager',id:9,created_by:7}])assert.equal((await returningMemberApi(request('POST',{phone:'+919876543210'}),user,sql)).status,403);
 assert.equal((await returningMemberApi(request('POST',{phone:'abc'}),{role:'admin',id:7},sql)).status,400);
 assert.equal((await returningMemberApi(request('PATCH',{phone:'+919876543210',id:'42'}),{role:'admin',id:7},sql)).status,400);
});
test('existing member enrollment queues the saved public ID under the device lock without allocating another ID',async()=>{
 const queries=[];const sql=(parts,...values)=>{const query={text:parts.join('?'),values};queries.push(query);return query;};sql.transaction=async statements=>{assert.equal(statements.length,2);return [[],[{pin:'ME-TEST-42'}]];};
 assert.deepEqual(await startExistingMemberEnrollment(sql,{hash:'hash',deviceId:4,gym:7,actor:9,branch:3,memberId:42}),{pin:'ME-TEST-42'});
 assert.match(queries[0].text,/pg_advisory_xact_lock\(8941/);assert.match(queries[1].text,/m.public_id AS pin/);assert.match(queries[1].text,/m.archived_at IS NULL/);assert.match(queries[1].text,/d.admin_id=m.admin_id AND d.location_id=m.location_id/);
 assert.match(queries[1].text,/NOT EXISTS\(SELECT 1 FROM biometric_mappings/);assert.match(queries[1].text,/e.requested_by=\?/);
 assert.match(queries[1].text,/m.status='Active' AND m.valid_from<=/);assert.match(queries[1].text,/m.valid_to>=/);assert.match(queries[1].text,/OR m.status='Inactive' AND NOT EXISTS\(SELECT 1 FROM membership_assignments history WHERE history.member_id=m.id\)/);
 assert.match(queries[1].text,/gym_subscription_active\(m.admin_id\) AND gym_account_enabled\(m.admin_id\)/);
 assert.doesNotMatch(queries[1].text,/gym_new_account_id|INSERT INTO members|template/i);
});
