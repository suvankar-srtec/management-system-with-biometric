import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceDiscoveryApi} from '../lib/device-discovery-api.js';
import {discoverCloudDevices} from '../lib/biometric-cloud-discovery.mjs';
const request=new Request('https://app.test/api/device-discovery');
test('only superadmin can discover unassigned cloud devices',async()=>{
 for(const role of ['admin','manager','supervisor','member'])assert.equal((await deviceDiscoveryApi(request,{role},()=>{throw Error('Unexpected query');})).status,403);
 const result=await deviceDiscoveryApi(request,{role:'superadmin'},async()=>[{serial:'ASSIGNED'}],{discover:async()=>[{serial:'ASSIGNED',lastContact:'2026-12-22T10:00:00Z'},{serial:'NEW',lastContact:'2026-12-22T10:00:00Z'}]});
 assert.deepEqual(await result.json(),{devices:[{serial:'NEW',lastContact:'2026-12-22T10:00:00Z'}],assignedCount:1});assert.equal(result.headers.get('Cache-Control'),'private, no-store');
});
test('cloud discovery failures do not expose credentials or pretend the device is offline',async()=>{
 const result=await deviceDiscoveryApi(request,{role:'superadmin'},async()=>[],{discover:async()=>{throw Error('secret');}});assert.equal(result.status,503);assert.doesNotMatch(JSON.stringify(await result.json()),/secret/);
 await assert.rejects(discoverCloudDevices({url:'ws://insecure.test/restoration-wake',token:'a'.repeat(64)}),/not configured/);
});

test('released readers remain available to superadmin while offline and require reset confirmation',async()=>{
 const response=await deviceDiscoveryApi(request,{role:'superadmin'},async parts=>parts.join('?').includes('DISTINCT ON')?[{serial:'RELEASED',name:'Reader',address:'192.168.0.191'}]:[],{discover:async()=>{throw Error('Offline');}});
 assert.equal(response.status,200);assert.deepEqual((await response.json()).devices,[{serial:'RELEASED',name:'Reader',address:'192.168.0.191',requiresReset:true}]);
});
