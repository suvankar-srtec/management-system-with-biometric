import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSyncApi} from '../lib/biometric-manual-sync-api.js';
import {finishManualCopy} from '../lib/biometric-manual-copy.mjs';
import {sealTemplate,openTemplate,vaultContext,snapshotDigest,templateSnapshot} from '../lib/biometric-template-vault.mjs';
const previous=process.env.BIOMETRIC_BACKUP_KEY;process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);test.after(()=>{if(previous===undefined)delete process.env.BIOMETRIC_BACKUP_KEY;else process.env.BIOMETRIC_BACKUP_KEY=previous;});
const devices=[{id:4,serial:'SOURCE',name:'Source',location_id:3,enabled:true},{id:5,serial:'TARGET',name:'Target',location_id:3,enabled:true},{id:6,serial:'OTHER',location_id:9,enabled:true}];
const request=(body,adminId=7)=>new Request('https://app.test/api/biometric-manual-sync?adminId='+adminId,{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify(body)});
test('manual copy cannot cross company or branch boundaries or include unselected inactive users',async()=>{
 const unexpected=()=>{throw Error('Unexpected query');};assert.equal((await manualSyncApi(request({},99),{role:'admin',id:7},unexpected)).status,403);assert.equal((await manualSyncApi(request({}),{role:'manager',id:7},unexpected)).status,403);
 for(const body of [{sourceDeviceId:4,targetDeviceId:6,pins:['ME-42']},{sourceDeviceId:4,targetDeviceId:4,pins:['ME-42']},{sourceDeviceId:4,targetDeviceId:5,pins:[]}])assert.equal((await manualSyncApi(request(body),{role:'admin',id:7},async()=>devices)).status,400);
 let count=0;assert.equal((await manualSyncApi(request({sourceDeviceId:4,targetDeviceId:5,pins:['ME-42']}),{role:'admin',id:7},async()=>++count===1?devices:[])).status,409);
});
test('manual selection queues only source backups and never deletes source users',async()=>{
 let count=0,queries;const sql=(parts,...values)=>{if(++count===1)return Promise.resolve(devices);if(count===2)return Promise.resolve([{pin:'ME-42',member_id:42,user_id:null}]);return {text:parts.join('?'),values};};
 sql.transaction=async rows=>{queries=rows;return [[{id:1}]];};
 const result=await manualSyncApi(request({sourceDeviceId:4,targetDeviceId:5,pins:['ME-42']}),{role:'admin',id:7},sql);assert.equal(result.status,202);assert.equal((await result.json()).queued,1);assert.equal(queries.length,1);assert.match(queries[0].text,/'backup'/);assert.match(queries[0].text,/copy_target_device_id/);assert.doesNotMatch(queries[0].text,/DELETE|\bremove\b|ciphertext/);assert.ok(queries[0].values.includes(42));
});
const job={id:1,device_id:4,copy_target_device_id:5,admin_id:7,location_id:3,subject_kind:'member',subject_id:42,pin:'ME-42'};
test('sync tracking validates IDs and retains company scope without reading people',async()=>{
 for(const ids of ['', '0','1,1','bad']){
  const result=await manualSyncApi(new Request('https://app.test/api/biometric-manual-sync?adminId=7&transferIds='+ids),{role:'admin',id:7},()=>{throw Error('Unexpected query');});
  assert.equal(result.status,400);
 }
 const calls=[];
 const result=await manualSyncApi(new Request('https://app.test/api/biometric-manual-sync?adminId=7&source=4&transferIds=1,2'),{role:'admin',id:7},async(parts,...values)=>{calls.push({text:parts.join('?'),values});return calls.length===1?devices:[{id:1,status:'Copied'}];});
 assert.equal(result.status,200);assert.equal(calls.length,2);
 assert.match(calls[1].text,/q.admin_id=/);assert.match(calls[1].text,/q.id=ANY/);assert.ok(calls[1].values.includes(7));assert.ok(calls[1].values.some(value=>Array.isArray(value)&&value.join(',')==='1,2'));
 assert.deepEqual((await result.json()).people,[]);
});
const snapshot=templateSnapshot({format:'zk-finger-vx10',serial:'SOURCE',pin:'ME-42',profile:{name:'Synthetic',password:'',card:'0',privilege:0,enabled:true},fingers:[{index:1,flag:1,length:4,template:'dGVz'}]},{serial:'SOURCE',pin:'ME-42'});
test('confirmed backups are rebound and encrypted for the selected destination without exposing templates in SQL',async()=>{
 let destinationCiphertext,query;const sql=async(parts,...values)=>{const text=parts.join('?');if(text.startsWith('SELECT id,serial'))return [{id:5,serial:'TARGET',admin_id:7,location_id:3}];if(text.startsWith('SELECT ciphertext'))return [{ciphertext:sealTemplate(snapshot,vaultContext(job)),digest:snapshotDigest(snapshot),mobile_snapshot:'synthetic'}];query=text;destinationCiphertext=values.find(value=>typeof value==='string'&&value.length>100&&/^[a-f0-9]+$/.test(value));assert.ok(values.every(value=>value!==snapshot.fingers[0].template));return [{id:1}];};
 assert.deepEqual(await finishManualCopy(sql,job,{serial:'SOURCE'},'b'.repeat(64)),{completed:true,copyQueued:true});
 const restored=openTemplate(destinationCiphertext,vaultContext({...job,device_id:5}));assert.equal(restored.serial,'TARGET');assert.equal(restored.profile.password,'');assert.equal(restored.profile.card,'0');assert.deepEqual(restored.fingers,snapshot.fingers);assert.match(query,/t.location_id=q.location_id/);assert.match(query,/q.lease_until>now/);assert.match(query,/fingerprint_count=0/);assert.doesNotMatch(query,/DELETE|operation='remove'/);
});
test('missing destination and missing source fingerprints never queue a restore',async()=>{
 await assert.rejects(finishManualCopy(async()=>[],job,{serial:'SOURCE'},'b'.repeat(64)),/TARGET_DEVICE_UNAVAILABLE/);
 let calls=0;await assert.rejects(finishManualCopy(async()=>++calls===1?[{id:5,serial:'TARGET'}]:[],job,{serial:'SOURCE'},'b'.repeat(64)),/SOURCE_BACKUP_UNAVAILABLE/);
});
