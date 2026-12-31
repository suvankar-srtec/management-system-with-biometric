import test from 'node:test';import assert from 'node:assert/strict';
import {enrollmentProgress} from '../lib/enrollment-progress.mjs';
const now=Date.parse('2026-12-26T10:00:00Z'),ticket={remote_id:1000000000,receiver_ready:true,command_created_at:new Date(now-3000).toISOString(),device_contact_at:new Date(now-2000).toISOString()};
test('queued enrollment is distinguished from actual dispatch and successful verification',()=>{
 assert.equal(enrollmentProgress(ticket,now).status,'waiting');assert.match(enrollmentProgress(ticket,now).message,/queued/);
 assert.deepEqual(enrollmentProgress({...ticket,dispatched_at:new Date(now).toISOString()},now),{status:'enrolling'});
 assert.deepEqual(enrollmentProgress({...ticket,verified_at:new Date(now).toISOString()},now),{status:'verified'});
});
test('delayed collection, offline reader and incomplete cloud setup have explicit messages',()=>{
 const delayed={...ticket,command_created_at:new Date(now-16000).toISOString()};assert.match(enrollmentProgress(delayed,now).issue,/not started/);
 assert.match(enrollmentProgress({...ticket,device_contact_at:new Date(now-121000).toISOString()},now).issue,/offline/);
 assert.match(enrollmentProgress({...delayed,receiver_ready:false},now).issue,/Cloud setup/);
});
test('missing metadata does not invent a device failure or verification',()=>{assert.deepEqual(enrollmentProgress({},now),{status:'waiting'});assert.equal(enrollmentProgress({remote_id:1},now).issue,undefined);});
test('delayed face registration never reports a fingerprint verification',()=>{
 const result=enrollmentProgress({...ticket,enrollment_method:'face',command_created_at:new Date(now-16000).toISOString()},now);
 assert.match(result.issue,/no face capture has been verified/);assert.doesNotMatch(result.issue,/fingerprint/);
});
