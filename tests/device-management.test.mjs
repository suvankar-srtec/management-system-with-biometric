process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);
import test from 'node:test';
import assert from 'node:assert/strict';
import {companyDevicesApi} from '../lib/company-devices-api.js';
import {deviceInfoApi} from '../lib/device-info-api.js';
const request=(body,admin=8)=>new Request('https://app.test/api/company-devices?adminId='+admin,{method:'PATCH',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify(body)});
function branchSql({device=true,branch=true,saved=true,locationId=4}={}){
 const calls=[];const sql=async(parts,...values)=>{const text=parts.join('?');calls.push({text,values});if(text.includes('FROM users'))return [{id:8}];if(text.startsWith('SELECT id,serial'))return device?[{id:2,serial:'READER',location_id:3,token_hash:'a'.repeat(64)}]:[];if(text.startsWith('SELECT id FROM gym_locations'))return branch?[{id:locationId}]:[];return saved?[{id:2,location_id:locationId??3,enabled:locationId!==null}]:[];};return {sql,calls};
}
test('admins assign an owned device to a validated company branch and retain ownership/history',async()=>{
 const {sql,calls}=branchSql();const response=await companyDevicesApi(request({deviceId:2,locationId:4}),{id:8,role:'admin'},sql);assert.equal(response.status,200);assert.deepEqual((await response.json()).device,{id:2,location_id:4,enabled:true});
 const query=calls.at(-1).text;assert.match(query,/d.admin_id=/);assert.match(query,/FOR UPDATE OF d/);assert.match(query,/NOT EXISTS\(SELECT 1 FROM biometric_mappings/);assert.match(query,/biometric_enrollments t/);assert.match(query,/j.state='leased'/);assert.doesNotMatch(query,/SET admin_id|DELETE FROM|UPDATE attendance/);
});
test('unassigning a branch disables the device while retaining its branch history and company owner',async()=>{
 const {sql,calls}=branchSql({locationId:null});const response=await companyDevicesApi(request({deviceId:2,locationId:null}),{id:8,role:'admin'},sql);assert.equal(response.status,200);assert.deepEqual((await response.json()).device,{id:2,location_id:3,enabled:false});assert.deepEqual(response.deviceRelease,{serial:'READER',tokenHash:'a'.repeat(64)});assert.match(calls.at(-1).text,/COALESCE\(/);assert.doesNotMatch(calls.at(-1).text,/released_at=now|SET admin_id|DELETE FROM/);
});
test('branch management rejects foreign companies, foreign branches, missing devices and unsafe moves',async()=>{
 assert.equal((await companyDevicesApi(request({deviceId:2,locationId:4},99),{id:8,role:'admin'},()=>{throw Error('Unexpected query');})).status,403);
 for(const [options,status] of [[{branch:false},400],[{device:false},404],[{saved:false},409]]){const {sql,calls}=branchSql(options);assert.equal((await companyDevicesApi(request({deviceId:2,locationId:4}),{id:8,role:'admin'},sql)).status,status);if(status!==409)assert.equal(calls.some(call=>call.text.startsWith('WITH candidate')),false);}
 const {sql}=branchSql();assert.equal((await companyDevicesApi(request({deviceId:2,locationId:4,adminId:99}),{id:8,role:'admin'},sql)).status,400);
});
test('an admin can rename only an owned reader and cannot combine a rename with ownership changes',async()=>{
 const queries=[];const sql=async(parts,...values)=>{const text=parts.join('?');queries.push({text,values});return text.includes('FROM users')?[{id:8}]:[{id:2,name:'Front entrance'}];};
 assert.equal((await companyDevicesApi(request({deviceId:2,name:' Front entrance '}),{id:8,role:'admin'},sql)).status,200);assert.deepEqual(queries.at(-1).values,['Front entrance',2,8]);assert.match(queries.at(-1).text,/admin_id=/);assert.equal((await companyDevicesApi(request({deviceId:2,name:'X',serial:'OTHER'}),{id:8,role:'admin'},sql)).status,400);
});
test('superadmin can rename a detected unassigned reader without issuing device commands',async()=>{
 const make=(body,origin='https://app.test')=>new Request('https://app.test/api/device-info',{method:'PATCH',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});let renames=0;
 const options={rename:async(serial,name)=>{renames++;assert.equal(serial,'KNOWN');assert.equal(name,'Reception');return true;}};
 const response=await deviceInfoApi(make({serial:'KNOWN',name:' Reception '}),{id:1,role:'superadmin'},async()=>[],options);assert.deepEqual(await response.json(),{saved:true,name:'Reception'});assert.equal(renames,1);
 assert.equal((await deviceInfoApi(make({serial:'KNOWN',name:'Reception'}),{id:8,role:'admin'},()=>{throw Error('Unexpected query');},options)).status,403);
 assert.equal((await deviceInfoApi(make({serial:'KNOWN',name:'Reception'},'https://evil.test'),{id:1,role:'superadmin'},()=>{throw Error('Unexpected query');},options)).status,403);
 assert.equal((await deviceInfoApi(make({serial:'KNOWN',name:'\n'}),{id:1,role:'superadmin'},()=>{throw Error('Unexpected query');},options)).status,400);
});
