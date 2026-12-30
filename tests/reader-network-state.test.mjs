import test from 'node:test';
import assert from 'node:assert/strict';
import {readerNetworkState} from '../lib/biometric-connection-status.mjs';
import {deviceInfoApi} from '../lib/device-info-api.js';

test('reader contact expires at the heartbeat threshold and reconnects on a fresh contact',()=>{
 const now=Date.parse('2026-12-29T10:00:00Z');
 assert.equal(readerNetworkState(new Date(now-14999).toISOString(),now),'connected');
 assert.equal(readerNetworkState(new Date(now-15000).toISOString(),now),'disconnected');
 assert.equal(readerNetworkState(new Date(now).toISOString(),now),'connected');
 assert.equal(readerNetworkState(null,now),'disconnected');
 assert.equal(readerNetworkState('invalid',now),'disconnected');
 assert.equal(readerNetworkState(new Date(now+60001).toISOString(),now),'disconnected');
});
test('assigned and unassigned readers use physical contact independently of allocation readiness',async()=>{
 const now=Date.parse('2026-12-29T10:00:00Z'),request=new Request('https://app.test/api/device-info');
 const sql=async parts=>parts.join('?').includes('FROM biometric_devices d JOIN')?[{id:1,serial:'ASSIGNED',admin_id:8}]:[];
 const contacts=[{serial:'ASSIGNED',lastContact:new Date(now).toISOString()},{serial:'AVAILABLE',lastContact:new Date(now-180000).toISOString()}];
 const result=await deviceInfoApi(request,{id:1,role:'superadmin'},sql,{now,discover:async()=>contacts});const data=await result.json();
 assert.equal(data.devices[0].connectionStatus,'Configuring cloud');assert.equal(data.devices[0].connectionState,'connected');assert.equal(data.availableDevices[0].connectionState,'disconnected');
 contacts[1].lastContact=new Date(now).toISOString();const reconnected=await deviceInfoApi(request,{id:1,role:'superadmin'},sql,{now,discover:async()=>contacts});assert.equal((await reconnected.json()).availableDevices[0].connectionState,'connected');
});
test('an unavailable receiver is reported as unknown rather than a confirmed device disconnection',async()=>{
 const result=await deviceInfoApi(new Request('https://app.test/api/device-info'),{id:1,role:'superadmin'},async parts=>parts.join('?').includes('FROM biometric_devices d JOIN')?[{id:1,serial:'ASSIGNED',device_contact_at:new Date().toISOString()}]:[],{discover:async()=>{throw Error('Receiver down');}});
 const data=await result.json();assert.equal(data.receiverAvailable,false);assert.equal(data.devices[0].connectionState,'unknown');
});

test('fast live status reads only receiver contacts and never reloads database device or company lists',async()=>{
 const now=Date.parse('2026-12-29T10:00:00Z');const request=new Request('https://app.test/api/device-info?live=1');const noQueries=()=>{throw Error('Unexpected database query');};
 const response=await deviceInfoApi(request,{id:1,role:'superadmin'},noQueries,{now,discover:async()=>[{serial:'FAST',lastContact:new Date(now).toISOString(),address:'192.0.2.1',token:'PRIVATE'},{serial:'GONE',lastContact:new Date(now-16000).toISOString()}]});const body=await response.json();
 assert.deepEqual(body,{receiverAvailable:true,devices:[{serial:'FAST',lastContact:new Date(now).toISOString(),detectedIp:'192.0.2.1',connectionState:'connected'},{serial:'GONE',lastContact:new Date(now-16000).toISOString(),connectionState:'disconnected'}]});
 assert.equal((await deviceInfoApi(request,{id:8,role:'admin'},noQueries)).status,403);
 const failed=await deviceInfoApi(request,{id:1,role:'superadmin'},noQueries,{discover:async()=>{throw Error('PRIVATE');}});assert.deepEqual(await failed.json(),{receiverAvailable:false,devices:[]});
});
