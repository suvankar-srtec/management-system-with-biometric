import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceInfoApi} from '../lib/device-info-api.js';
const request=new Request('https://app.test/api/device-info');
test('superadmin inventory merges detected, offline and released devices and supplies safe assignment choices',async()=>{
 const now=Date.parse('2026-12-29T09:00:00Z');const sql=async parts=>{const query=parts.join('?');if(query.includes('DISTINCT ON'))return [{serial:'RELEASED',name:'Released reader',address:'192.0.2.2'}];if(query.includes("WHERE role='admin'"))return [{id:8,name:'Owner',gym_name:'Company',public_id:'ad08',biometric_enabled:true}];return [{id:1,serial:'ASSIGNED',name:'Assigned reader',admin_id:8,company:'Company',branch:'Default branch'}];};
 const response=await deviceInfoApi(request,{id:1,role:'superadmin'},sql,{now,discover:async()=>[{serial:'ASSIGNED',lastContact:'2026-12-29T09:00:00Z'},{serial:'NEW',lastContact:'2026-12-29T08:59:50Z'},{serial:'OFFLINE',lastContact:'2026-12-28T09:00:00Z'}]});
 const body=await response.json();assert.equal(body.devices.length,1);assert.equal(body.availableDevices.length,3);assert.equal(body.availableDevices.find(row=>row.serial==='NEW').connectionStatus,'Connected');assert.equal(body.availableDevices.find(row=>row.serial==='OFFLINE').connectionStatus,'Offline');assert.equal(body.availableDevices.find(row=>row.serial==='RELEASED').requiresReset,true);assert.equal(body.admins[0].id,8);assert.equal(body.admins[0].biometricEnabled,true);assert.equal(body.receiverAvailable,true);assert.doesNotMatch(JSON.stringify(body),/organization_access|token_hash|password|ciphertext/);
});
test('admins never query global inventory or admin assignment choices',async()=>{
 let queries=0;const response=await deviceInfoApi(request,{id:8,role:'admin'},async()=>{queries++;return [];},{discover:async()=>{throw Error('Must not discover');}});assert.equal(queries,1);assert.deepEqual(await response.json(),{devices:[]});
});
test('device info is restricted to admins and superadmins without exposing receiver credentials',async()=>{
 for(const role of ['member','manager','supervisor','trainer'])assert.equal((await deviceInfoApi(request,{role},()=>{throw Error('Unexpected query');})).status,403);
 let values;const result=await deviceInfoApi(request,{role:'admin',id:13},async(parts,...args)=>{const text=parts.join('?');values=args;assert.match(text,/d.admin_id=/);assert.match(text,/l.admin_id=d.admin_id/);assert.doesNotMatch(text,/ciphertext|password/);return [{serial:'TEST',ip_address:'192.168.0.190'}];});
 assert.deepEqual(values,[false,13]);assert.equal(result.headers.get('Cache-Control'),'private, no-store');assert.equal((await result.json()).devices[0].serial,'TEST');
});
test('superadmin lists assigned devices across companies; mutation methods are refused',async()=>{
 await deviceInfoApi(request,{role:'superadmin',id:1},async(parts,...values)=>{assert.deepEqual(values,parts.join('?').includes('FROM biometric_devices d JOIN')?[true,1]:[]);return [];});
 const result=await deviceInfoApi(new Request(request.url,{method:'POST'}),{role:'admin'},()=>{throw Error('Unexpected query');});assert.equal(result.status,405);
});

test('admin device info includes its own device IP but excludes company metadata',async()=>{
 const row={id:1,name:'Reader',serial:'TEST',branch:'Main',enabled:true,ip_address:'192.168.0.191',company:'Company',last_seen_at:'2026-12-22'};
 const admin=await deviceInfoApi(request,{role:'admin',id:13},async()=>[row]);
 assert.deepEqual((await admin.json()).devices,[{id:1,name:'Reader',serial:'TEST',branch:'Main',enabled:true,connectionStatus:'Configuring cloud',ip_address:'192.168.0.191'}]);
 const owner=await deviceInfoApi(request,{role:'superadmin',id:1},async()=>[row]);assert.deepEqual((await owner.json()).devices,[{...row,connectionStatus:'Configuring cloud',detectedIp:null,connectionState:'unknown'}]);
});

test('detected IP follows assigned and available readers without replacing a saved LAN address',async()=>{
 const sql=async parts=>{const text=parts.join('?');if(text.includes('DISTINCT ON'))return [{serial:'OFFLINE',name:'Offline',address:'192.168.1.20'}];if(text.includes("WHERE role='admin'"))return [{id:8,name:'Owner',public_id:'ad08'}];return [{id:1,admin_id:8,serial:'ASSIGNED',ip_address:'192.168.1.10'}];};
 const response=await deviceInfoApi(request,{role:'superadmin',id:1},sql,{now:Date.parse('2026-12-29T10:00:00Z'),discover:async()=>[{serial:'ASSIGNED',lastContact:'2026-12-29T10:00:00Z',address:'192.0.2.5'},{serial:'OFFLINE',lastContact:'2026-12-28T10:00:00Z',address:'192.0.2.6'}]});
 const body=await response.json();assert.equal(body.devices[0].detectedIp,'192.0.2.5');assert.equal(body.devices[0].ip_address,'192.168.1.10');assert.equal(body.availableDevices[0].detectedIp,'192.0.2.6');assert.equal(body.availableDevices[0].address,'192.168.1.20');assert.equal(body.availableDevices[0].connectionStatus,'Offline');
});
