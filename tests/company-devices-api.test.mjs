process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);
import test from 'node:test';
import assert from 'node:assert/strict';
import {companyDevicesApi} from '../lib/company-devices-api.js';
const request=(method='GET',body,adminId=8)=>new Request('https://app.test/api/company-devices?adminId='+adminId,{method,headers:{origin:'https://app.test','content-type':'application/json'},...(body&&method!=='GET'?{body:JSON.stringify(body)}:{})});
test('an admin receives IP metadata only for its assigned devices',async()=>{
 const result=await companyDevicesApi(request(),{role:'admin',id:8},async(parts,...values)=>{const query=parts.join('?');assert.ok(values.includes(8));if(query.includes('FROM users'))return [{id:8}];if(query.includes('FROM biometric_devices'))return [{id:1,serial:'OWNED',ip_address:'192.168.1.50'}];return [];},{discover:async()=>[{serial:'OWNED',lastContact:new Date().toISOString(),address:'192.0.2.1'},{serial:'OTHER',lastContact:new Date().toISOString(),address:'192.0.2.2'}]});
 const data=await result.json();assert.equal(data.devices[0].ip_address,'192.168.1.50');assert.equal(data.devices[0].detectedIp,'192.0.2.1');assert.ok(!JSON.stringify(data).includes('OTHER'));assert.ok(!JSON.stringify(data).includes('192.0.2.2'));
});
test('company admins cannot read or assign devices to another company',async()=>{
 const sql=()=>{throw Error('Unexpected query');};
 for(const method of ['GET','POST'])assert.equal((await companyDevicesApi(request(method,{},99),{role:'admin',id:8},sql)).status,403);
 for(const role of ['member','manager','supervisor'])assert.equal((await companyDevicesApi(request(),{role,id:8},sql)).status,403);
});
test('the company device list returns every assigned device, without credentials',async()=>{
 const result=await companyDevicesApi(request(),{role:'admin',id:8},async(parts,...values)=>{const query=parts.join('?');assert.ok(values.includes(8));assert.doesNotMatch(query,/password|ciphertext/);if(query.includes('FROM users'))return [{id:8}];if(query.includes('FROM biometric_devices'))return [{id:1,serial:'FIRST'},{id:2,serial:'SECOND'}];return [{id:3,name:'Branch'}];});
 assert.equal((await result.json()).devices.length,2);
});
test('adding a second device inserts its own record without replacing existing devices',async()=>{
 const queries=[];const sql=(parts,...values)=>{const query=parts.join('?');if(query.includes('FROM users'))return Promise.resolve([{id:8}]);if(query.startsWith('SELECT id FROM gym_locations'))return Promise.resolve([{id:3}]);return {query,values};};
 sql.transaction=async items=>{queries.push(...items);return [[{id:2}],[]];};
 const response=await companyDevicesApi(request('POST',{name:'Side entrance',serial:'SECOND',locationId:3,enabled:true,ipAddress:'192.168.0.191'}),{role:'superadmin',id:1},sql);
 assert.equal(response.status,201);const body=await response.json();assert.equal(body.config.serial,'SECOND');assert.match(body.config.token,/^[a-f0-9]{64}$/);assert.match(queries[0].query,/INSERT INTO biometric_devices/);assert.doesNotMatch(queries.map(q=>q.query).join(' '),/DELETE FROM|SET serial=/);assert.ok(queries[1].values.includes('192.168.0.191'));
});
test('invalid IPs and requests from another origin cannot create devices',async()=>{
 let writes=0;const sql=async()=>{writes++;return [{id:8}];};
 assert.equal((await companyDevicesApi(request('POST',{name:'Device',serial:'SECOND',locationId:3,enabled:true,ipAddress:'not-an-ip'}),{role:'superadmin',id:1},sql)).status,400);
 const foreign=new Request('https://app.test/api/company-devices?adminId=8',{method:'POST',headers:{origin:'https://other.test','content-type':'application/json'},body:'{}'});
 assert.equal((await companyDevicesApi(foreign,{role:'superadmin',id:1},sql)).status,403);assert.equal(writes,2);
});

test('company admins cannot add devices and receive no assignment permission',async()=>{
 assert.equal((await companyDevicesApi(request('POST',{serial:'NEW'}),{role:'admin',id:8},()=>{throw Error('Unexpected query');})).status,403);
 const response=await companyDevicesApi(request(),{role:'admin',id:8},async parts=>parts.join('?').includes('FROM users')?[{id:8}]:[]);
 assert.deepEqual((await response.json()).permissions,{canAdd:false,canToggle:true,canAssignBranch:true});
});

test('admins can only toggle their own assigned readers without editing serials or assignments',async()=>{
 let calls=0;const sql=async(parts,...values)=>{calls++;const query=parts.join('?');if(query.includes('FROM users'))return [{id:8}];assert.match(query,/SET enabled=/);assert.match(query,/AND admin_id=/);assert.deepEqual(values,[false,4,8]);return [{id:4,enabled:false}];};
 const response=await companyDevicesApi(request('PATCH',{deviceId:4,enabled:false}),{role:'admin',id:8},sql);assert.deepEqual(await response.json(),{saved:true,device:{id:4,enabled:false}});assert.equal(calls,2);
 const rejected=await companyDevicesApi(request('PATCH',{deviceId:4,enabled:false,serial:'OTHER'}),{role:'admin',id:8},async()=>[{id:8}]);assert.equal(rejected.status,400);
 const missing=await companyDevicesApi(request('PATCH',{deviceId:99,enabled:false}),{role:'admin',id:8},async parts=>parts.join('?').includes('FROM users')?[{id:8}]:[]);assert.equal(missing.status,404);
});

test('deleting an assigned device releases it, cancels pending jobs and hides its connection hash',async()=>{
 let calls=0;const result=await companyDevicesApi(request('DELETE',{deviceId:4}),{role:'admin',id:8},async(parts,...values)=>{if(++calls===1)return [{id:8}];const query=parts.join('?');assert.match(query,/SET enabled=FALSE,released_at=now/);assert.match(query,/AND admin_id=/);assert.match(query,/DEVICE_RELEASED/);assert.match(query,/biometric_remote_jobs/);assert.doesNotMatch(query,/DELETE FROM/);assert.deepEqual(values,[4,8]);return [{id:4,serial:'RELEASED',token_hash:'a'.repeat(64)}];});
 assert.equal(result.status,200);assert.deepEqual(await result.json(),{released:true,device:{id:4,serial:'RELEASED'}});assert.deepEqual(result.deviceRelease,{serial:'RELEASED',tokenHash:'a'.repeat(64)});
 const foreign=await companyDevicesApi(request('DELETE',{deviceId:99}),{role:'admin',id:8},async parts=>parts.join('?').includes('FROM users')?[{id:8}]:[]);assert.equal(foreign.status,404);
 const invalid=await companyDevicesApi(request('DELETE',{deviceId:4,adminId:99}),{role:'admin',id:8},async()=>[{id:8}]);assert.equal(invalid.status,400);
});
