import test from 'node:test';
import assert from 'node:assert/strict';
import {biometricVaultApi} from '../lib/biometric-vault-api.js';
import {snapshotDigest} from '../lib/biometric-template-vault.mjs';
const key=process.env.BIOMETRIC_BACKUP_KEY;process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);
test.after(()=>{if(key===undefined)delete process.env.BIOMETRIC_BACKUP_KEY;else process.env.BIOMETRIC_BACKUP_KEY=key;});
const device={id:4,serial:'TEST',admin_id:8,location_id:3},job={id:1,device_id:4,pin:'ME-TEST-01',admin_id:8,location_id:3,subject_kind:'member',subject_id:42,operation:'remove',backup_saved:false};
const snapshot={format:'zk-finger-vx10',serial:'TEST',pin:'ME-TEST-01',profile:{name:'Test',password:'',card:'0',privilege:0,enabled:true},fingers:[{index:1,flag:1,length:4,template:'dGVzdA=='}]};
const request=body=>new Request('https://app.test/api/biometric-vault',{method:'POST',body:JSON.stringify(body)});

test('cloud restore claims retire stale state changes and enforce current membership eligibility',async()=>{
 let query;const result=await biometricVaultApi(request({action:'claim',restoreOnly:true}),device,async(parts,...values)=>{query=parts.join('?');return [];});
 assert.equal(result.status,200);assert.match(query,/SUPERSEDED_BY_NEWER_STATE/);assert.match(query,/biometric_restore_eligible/);assert.match(query,/q.operation='restore'/);assert.match(query,/prior.id NOT IN\(SELECT id FROM superseded\)/);
 const blocked=await biometricVaultApi(request({action:'claim',restoreOnly:true}),{...device,enabled:false},()=>{throw Error('Unexpected claim');});assert.deepEqual(await blocked.json(),{job:null});
});

test('restoration leases can be renewed only by their credentialed live owner',async()=>{
 let count=0;const result=await biometricVaultApi(request({action:'renew',id:1,leaseToken:'b'.repeat(64)}),device,async(parts)=>{count++;if(count===1){assert.match(parts.join('?'),/biometric_restore_eligible/);return [{...job,operation:'restore'}];}assert.match(parts.join('?'),/lease_until=now\(\)\+interval '2 minutes'/);return [{id:1}];});assert.deepEqual(await result.json(),{renewed:true});
});
test('device cannot acknowledge removal before a confirmed encrypted backup',async()=>{
 let calls=0;const result=await biometricVaultApi(request({action:'complete',id:1,leaseToken:'b'.repeat(64),verified:true}),device,async()=>{calls++;return [job];});
 assert.equal(result.status,409);assert.equal(calls,1);
});
test('expired or foreign lifecycle lease cannot upload or remove anything',async()=>{
 const result=await biometricVaultApi(request({action:'backup',id:1,leaseToken:'b'.repeat(64),snapshot}),device,async(parts,...values)=>{assert.ok(values.includes(device.id));assert.match(parts.join('?'),/lease_until>now\(\)/);return [];});assert.equal(result.status,409);
});
test('backup stores ciphertext only and confirms its decrypted read-back',async()=>{
 let ciphertext;const sql=(parts,...values)=>{const text=parts.join('?');if(text.startsWith('SELECT q.*'))return Promise.resolve([job]);return {text,values};};
 sql.transaction=async queries=>{assert.equal(queries.length,2);assert.ok(queries[0].values.every(v=>typeof v!=='string'||!v.includes(snapshot.fingers[0].template)));ciphertext=queries[0].values.find(v=>typeof v==='string'&&v.length>100&&/^[a-f0-9]+$/.test(v));assert.ok(ciphertext);return [[{ciphertext}],[{id:1}]];};
 const result=await biometricVaultApi(request({action:'backup',id:1,leaseToken:'b'.repeat(64),snapshot}),device,sql);assert.equal(result.status,200);assert.deepEqual(await result.json(),{backupVerified:true,digest:snapshotDigest(snapshot),fingerprintCount:1});assert.match(ciphertext,/^[a-f0-9]+$/);
});
test('a failed backup transaction never grants deletion permission',async()=>{
 const sql=(parts)=>parts.join('?').startsWith('SELECT q.*')?Promise.resolve([job]):{};sql.transaction=async()=>[[],[]];
 const result=await biometricVaultApi(request({action:'backup',id:1,leaseToken:'b'.repeat(64),snapshot}),device,sql);assert.equal(result.status,409);assert.notEqual((await result.json()).backupVerified,true);
});
test('restore completion must match the saved fingerprint digest',async()=>{
 let calls=0;const result=await biometricVaultApi(request({action:'complete',id:1,leaseToken:'b'.repeat(64),verified:true,digest:'wrong'}),device,async()=>++calls===1?[{...job,operation:'restore'}]:[{digest:'expected'}]);assert.equal(result.status,409);assert.equal(calls,2);
});
