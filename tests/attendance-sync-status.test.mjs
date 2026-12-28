import test from 'node:test';import assert from 'node:assert/strict';
import {attendanceSyncStatusApi} from '../lib/attendance-sync-status-api.js';
const request=cursors=>new Request('http://localhost/api/attendance-sync-status'+(cursors===undefined?'':'?cursors='+encodeURIComponent(cursors)));
test('attendance reconnect status uses authenticated company and per-device cursors without exposing credentials',async()=>{
 let query,params;const r=await attendanceSyncStatusApi(request('{"4":"123"}'),{id:8,role:'admin'},async(parts,...values)=>{query=parts.join('?');params=values;return [{id:4,name:'Reader',enabled:true,device_contact_at:new Date().toISOString(),last_seen_at:new Date().toISOString(),token_hash:'private',receiver_registered_hash:'private',cursor:'125',received:2,synced:2}];});
 assert.match(query,/d.admin_id=/);assert.match(query,/received_at<=d.last_seen_at/);assert.ok(params.includes(8));assert.ok(params.includes('{"4":"123"}'));
 assert.deepEqual(await r.json(),{devices:[{id:4,name:'Reader',connected:true,cursor:'125',received:2,synced:2}]});
});
test('invalid cursors and unauthorized roles never query devices',async()=>{const sql=()=>{throw Error('Unexpected query');};for(const value of ['[]','null','{"4":"-1"}','{"4":"9223372036854775808"}','bad'])assert.equal((await attendanceSyncStatusApi(request(value),{id:8,role:'admin'},sql)).status,400);assert.equal((await attendanceSyncStatusApi(request(),{id:9,role:'member'},sql)).status,403);});
