import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceInfoApi} from '../lib/device-info-api.js';
const request=new Request('https://app.test/api/device-info');
test('device info is restricted to admins and superadmins without exposing receiver credentials',async()=>{
 for(const role of ['member','manager','supervisor','trainer'])assert.equal((await deviceInfoApi(request,{role},()=>{throw Error('Unexpected query');})).status,403);
 let values;const result=await deviceInfoApi(request,{role:'admin',id:13},async(parts,...args)=>{const text=parts.join('?');values=args;assert.match(text,/d.admin_id=/);assert.match(text,/l.admin_id=d.admin_id/);assert.doesNotMatch(text,/ciphertext|password/);return [{serial:'TEST',ip_address:'192.168.0.190'}];});
 assert.deepEqual(values,[false,13]);assert.equal(result.headers.get('Cache-Control'),'private, no-store');assert.equal((await result.json()).devices[0].serial,'TEST');
});
test('superadmin lists assigned devices across companies; mutation methods are refused',async()=>{
 await deviceInfoApi(request,{role:'superadmin',id:1},async(parts,...values)=>{assert.deepEqual(values,parts.join('?').includes('DISTINCT ON')?[]:[true,1]);return [];});
 const result=await deviceInfoApi(new Request(request.url,{method:'POST'}),{role:'admin'},()=>{throw Error('Unexpected query');});assert.equal(result.status,405);
});

test('admin device info excludes IP and company while superadmin retains both',async()=>{
 const row={id:1,name:'Reader',serial:'TEST',branch:'Main',enabled:true,ip_address:'192.168.0.191',company:'Company',last_seen_at:'2026-12-22'};
 const admin=await deviceInfoApi(request,{role:'admin',id:13},async()=>[row]);
 assert.deepEqual((await admin.json()).devices,[{id:1,name:'Reader',serial:'TEST',branch:'Main',enabled:true,connectionStatus:'Configuring cloud'}]);
 const owner=await deviceInfoApi(request,{role:'superadmin',id:1},async()=>[row]);assert.deepEqual((await owner.json()).devices,[{...row,connectionStatus:'Configuring cloud'}]);
});
