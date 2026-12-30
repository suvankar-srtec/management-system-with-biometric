import test from 'node:test';
import assert from 'node:assert/strict';
import {recordFieldApi} from '../lib/record-field-api.js';
import {defaultOrganizationAccess} from '../lib/organization-access.mjs';
const actor={id:8,role:'admin'},member={id:7,admin_id:8,location_id:1,name:'Member',gender:'Male',dob:'2000-01-01'};
function mock(target=member){const calls=[];const sql=async(parts,...values)=>{const query=parts.join('?');calls.push({query,values});if(/SELECT id,admin_id,location_id,name/.test(query)||/SELECT id,public_id,role/.test(query))return target?[target]:[];return [{id:target?.id}];};return {calls,sql};}
test('member phone may be cleared while malformed supplied numbers cannot be saved',async()=>{
 const empty=mock();assert.equal((await recordFieldApi({record:'member',id:7,field:'phone',value:{phone:'',country:'IN'}},actor,empty.sql)).status,200);
 assert.deepEqual(JSON.parse(empty.calls[1].values[0]),{phone:''});
 const invalid=mock();await assert.rejects(recordFieldApi({record:'member',id:7,field:'phone',value:{phone:'abc',country:'IN'}},actor,invalid.sql),/valid phone/);assert.equal(invalid.calls.length,1);
});
test('partial member saves merge only the specified field and preserve unrelated data',async()=>{
 const {sql,calls}=mock();const result=await recordFieldApi({record:'member',id:7,field:'motherName',value:'Changed Mother'},actor,sql);assert.equal(result.status,200);assert.equal((await result.json()).saved,true);const write=calls[1];assert.deepEqual(JSON.parse(write.values[0]),{mother_name:'Changed Mother'});assert.match(write.query,/jsonb_populate_record\(m,/);assert.match(write.query,/admin_id=\?/);assert.match(write.query,/location_id=\?/);assert.doesNotMatch(write.query,/membership_payments|UPDATE membership_assignments/);
});
test('cross-company and unauthorized role requests cannot write',async()=>{
 for(const role of ['member','supervisor']){const {sql,calls}=mock();const response=await recordFieldApi({record:'member',id:7,field:'name',value:'X'},{...actor,role},sql);assert.equal(response.status,403);assert.equal(calls.length,0);}
 const {sql,calls}=mock(null);assert.equal((await recordFieldApi({record:'member',id:7,field:'name',value:'X'},actor,sql)).status,404);assert.equal(calls.length,1);
});
test('unknown fields and immutable DOB/gender never write',async()=>{
 for(const [field,value,status] of [['status','Active',400],['admin_id',9,400],['dob','2001-01-01',409],['gender','Female',409]]){const {sql,calls}=mock();assert.equal((await recordFieldApi({record:'member',id:7,field,value},actor,sql)).status,status);assert.equal(calls.length,1);}
});
test('identity pair validates atomically and additional details register company keys',async()=>{
 const first=mock();await assert.rejects(recordFieldApi({record:'member',id:7,field:'identity',value:{type:'Aadhar',number:''}},actor,first.sql),/ID number/);assert.equal(first.calls.length,1);
 const second=mock();await recordFieldApi({record:'member',id:7,field:'identity',value:{type:'Aadhar',number:'1234'}},actor,second.sql);assert.deepEqual(JSON.parse(second.calls[1].values[0]),{identity_type:'Aadhar',identity_number:'1234'});
 const third=mock();await recordFieldApi({record:'member',id:7,field:'additionalInfo',value:[{key:'Height',value:'5.6'}]},actor,third.sql);assert.match(third.calls[1].query,/INSERT INTO gym_member_detail_keys/);assert.match(third.calls[1].query,/WHERE TRUE ON CONFLICT/);
});
test('ordinary staff edits do not revoke sessions; unauthorized scope changes fail before mutation',async()=>{
 const target={id:12,role:'supervisor',created_by:8,location_id:1};const first=mock(target);const result=await recordFieldApi({record:'user',id:12,field:'name',value:'Staff'},actor,first.sql);assert.equal(result.status,200);assert.deepEqual(JSON.parse(first.calls[1].values[0]),{name:'Staff'});const second=mock(target);assert.equal((await recordFieldApi({record:'user',id:12,field:'locationName',value:'Other'},{id:9,role:'manager',created_by:8,location_id:1},second.sql)).status,403);assert.equal(second.calls.length,1);
});
test('subscription field saves validate the combined dates and update only the requested column',async()=>{
 const calls=[];const sql=async(parts,...values)=>{const query=parts.join('?');calls.push({query,values});if(query.startsWith('SELECT id,public_id'))return [{id:8,role:'admin'}];if(query.startsWith('SELECT to_char'))return [{subscriptionFrom:'2026-01-01',subscriptionUntil:'2027-01-01',memberLimit:100,managerLimit:5}];return [];};
 const root={id:1,role:'superadmin',public_id:'sp00'};
 assert.equal((await recordFieldApi({record:'user',id:8,field:'memberLimit',value:'120'},root,sql)).status,200);
 const write=calls.at(-1);assert.match(write.query,/member_limit=CASE WHEN/);assert.match(write.query,/ELSE gym_subscriptions.manager_limit END/);assert.ok(write.values.includes(120));
 await assert.rejects(recordFieldApi({record:'user',id:8,field:'subscriptionUntil',value:'2025-01-01'},root,sql),/end date/);
});

test('department autosaves switch dashboard role, revoke sessions and preserve biometric IDs',async()=>{
 const target={id:12,public_id:'EM-FIDE-01',role:'supervisor',created_by:8,location_id:1};const {sql,calls}=mock(target);
 const response=await recordFieldApi({record:'user',id:12,field:'employeeRole',value:'manager'},actor,sql);assert.equal(response.status,200);
 const write=calls.at(-1);assert.deepEqual(JSON.parse(write.values[0]),{role:'manager',employee_role_id:null,manager_id:null});assert.match(write.query,/SET \(role,name/);assert.match(write.query,/DELETE FROM sessions/);assert.doesNotMatch(write.query,/SET public_id|UPDATE biometric_mappings/);
 const policy=defaultOrganizationAccess();policy.roles.manager.enabled=false;const denied=mock(target);assert.equal((await recordFieldApi({record:'user',id:12,field:'employeeRole',value:'manager'},{...actor,organizationAccess:policy},denied.sql)).status,403);assert.equal(denied.calls.length,1);
});

test('custom department autosaves use the stored company access and reject foreign departments',async()=>{
 for(const exists of [true,false]){const calls=[];const sql=async(parts,...values)=>{const query=parts.join('?');calls.push({query,values});if(query.startsWith('SELECT id,public_id'))return [{id:12,role:'supervisor',created_by:8,location_id:1}];if(query.includes('FROM employee_roles')){assert.deepEqual(values,[5,8]);return exists?[{id:5,name:'Shift lead',base_role:'manager'}]:[];}return [{id:12}];};
 const body={record:'user',id:12,field:'employeeRole',value:'department:5'};if(!exists){await assert.rejects(recordFieldApi(body,actor,sql),/department belonging/);assert.equal(calls.length,2);}else{assert.equal((await recordFieldApi(body,actor,sql)).status,200);assert.equal(JSON.parse(calls.at(-1).values[0]).role,'manager');}}
});
