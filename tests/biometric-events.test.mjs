import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePunch,boundedJson} from '../lib/biometric-events.mjs';
test('attendance validates calendar dates and rejects malformed IDs and payload sizes',async()=>{
 const event={pin:'12',deviceTime:'2026-12-19 12:30:00',status:'0',verify:'1',workcode:'0'};
 assert.deepEqual(validatePunch(event),event);
 assert.throws(()=>validatePunch({...event,deviceTime:'2026-02-30 12:30:00'}));
 assert.throws(()=>validatePunch({...event,pin:'12\nUSER'}));
 assert.throws(()=>validatePunch({...event,status:0}));
 await assert.rejects(()=>boundedJson(new Request('http://localhost',{method:'POST',body:'x'.repeat(100)}),20));
});
