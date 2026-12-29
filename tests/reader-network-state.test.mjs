import test from 'node:test';
import assert from 'node:assert/strict';
import {readerNetworkState} from '../lib/biometric-connection-status.mjs';
import {deviceInfoApi} from '../lib/device-info-api.js';

test('reader contact expires at the heartbeat threshold and reconnects on a fresh contact',()=>{
 const now=Date.parse('2026-12-29T10:00:00Z');
 assert.equal(readerNetworkState(new Date(now-119999).toISOString(),now),'connected');
 assert.equal(readerNetworkState(new Date(now-120000).toISOString(),now),'disconnected');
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
