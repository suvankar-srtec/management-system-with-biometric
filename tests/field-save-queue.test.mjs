import test from 'node:test';
import assert from 'node:assert/strict';
import {createFieldSaveQueue} from '../lib/field-save-queue.mjs';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
test('field saves acknowledge only the confirmed value, serialize edits and flush the latest',async()=>{
 const requests=[],states=[],gates=[];const queue=createFieldSaveQueue({save:(field,value)=>{requests.push({field,value});const gate=deferred();gates.push(gate);return gate.promise;},onStatus:(field,status)=>states.push([field,status.state])});
 queue.prime('name','old');queue.stage('name','first');void queue.commit('name');assert.deepEqual(states.at(-1),['name','saving']);
 queue.stage('name','second');void queue.commit('name');assert.equal(requests.length,1);gates[0].resolve();await new Promise(r=>setImmediate(r));assert.equal(requests.length,2);assert.equal(states.some(([,state])=>state==='saved'),false);
 gates[1].resolve();assert.equal(await queue.flush(),true);assert.deepEqual(states.at(-1),['name','saved']);assert.equal(queue.savedAny,true);
});
test('reverting during a request queues the original value after its acknowledgement',async()=>{
 const calls=[],gate=deferred();const queue=createFieldSaveQueue({save:async(field,value)=>{calls.push(value);if(calls.length===1)await gate.promise;}});queue.prime('name','old');queue.stage('name','new');void queue.commit('name');queue.stage('name','old');void queue.commit('name');gate.resolve();assert.equal(await queue.flush(),true);assert.deepEqual(calls,['new','old']);
});
test('unchanged fields never save; failures prevent closing without automatic retries',async()=>{
 let calls=0,fail=true;const queue=createFieldSaveQueue({save:async()=>{calls++;if(fail)throw Error('Save failed');}});queue.prime('email','');await queue.commit('email');assert.equal(calls,0);queue.stage('email','test@example.test');await queue.commit('email');assert.equal(await queue.flush(),false);assert.equal(calls,1);fail=false;await queue.commit('email');assert.equal(await queue.flush(),true);assert.equal(calls,2);
});
test('disposal drops unstarted writes while allowing the current write to finish',async()=>{
 const calls=[],gate=deferred();const queue=createFieldSaveQueue({save:async(field)=>{calls.push(field);await gate.promise;}});for(const field of ['name','email']){queue.prime(field,'old');queue.stage(field,'new');void queue.commit(field);}queue.dispose();gate.resolve();await queue.flush();assert.deepEqual(calls,['name']);
});
