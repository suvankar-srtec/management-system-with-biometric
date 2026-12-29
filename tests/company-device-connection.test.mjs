import test from 'node:test';
import assert from 'node:assert/strict';
import {companyDevicesApi} from '../lib/company-devices-api.js';
const now=Date.parse('2026-12-29T12:00:00Z');
const request=admin=>new Request('https://app.test/api/company-devices?adminId='+admin+'&live=1');
test('admin live status uses recent receiver contact and returns only owned serials',async()=>{
 const sql=async(parts,...values)=>{assert.deepEqual(values,[8]);return parts.join('').includes('FROM users')?[{id:8}]:[{serial:'ONLINE'},{serial:'OFFLINE'},{serial:'NEVER'}];};
 const response=await companyDevicesApi(request(8),{role:'admin',id:8},sql,{now,discover:async()=>[{serial:'ONLINE',lastContact:new Date(now-3000).toISOString(),address:'192.0.2.1'},{serial:'OFFLINE',lastContact:new Date(now-16000).toISOString()},{serial:'OTHER-COMPANY',lastContact:new Date(now).toISOString()}]});
 assert.deepEqual(await response.json(),{receiverAvailable:true,devices:[{serial:'ONLINE',connectionState:'connected'},{serial:'OFFLINE',connectionState:'disconnected'},{serial:'NEVER',connectionState:'disconnected'}]});
});
test('admin receiver failures show unknown and cross-company access never reaches discovery',async()=>{
 let reads=0;const discover=async()=>{reads++;throw Error('Receiver unavailable');};const sql=async parts=>parts.join('').includes('FROM users')?[{id:8}]:[{serial:'OWNED'}];
 const response=await companyDevicesApi(request(8),{role:'admin',id:8},sql,{discover,now});assert.deepEqual(await response.json(),{receiverAvailable:false,devices:[{serial:'OWNED',connectionState:'unknown'}]});
 assert.equal((await companyDevicesApi(request(9),{role:'admin',id:8},()=>{throw Error('Unexpected read');},{discover,now})).status,403);assert.equal(reads,1);
});
