import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {deviceDisplayName,validateNameUpdate,validateNameResults,syncDeviceNames} from '../lib/biometric-name-sync.mjs';
import {nameCommandStore} from '../scripts/biometric-name-commands.mjs';
test('device names are bounded UTF-8 and cannot inject commands or change access fields',()=>{
 assert.equal(deviceDisplayName('  Alice\tSmith\n '),'Alice Smith');
 assert.ok(Buffer.byteLength(deviceDisplayName('??????'.repeat(20)))<=24);
 for(const value of ['',null,'\n\t'])assert.throws(()=>deviceDisplayName(value));
 for(const value of [{id:0,pin:'D101',name:'A'},{id:1,pin:'D101\n',name:'A'},{id:1,pin:'D101',name:null}])assert.throws(()=>validateNameUpdate(value));
 assert.throws(()=>validateNameResults([{id:1,returnCode:'0'}]));
});
test('name commands persist, wait for device acknowledgements and never include credentials or fingerprint settings',()=>{
 const db=new DatabaseSync(':memory:');try{
  let store=nameCommandStore(db,'TEST');store.receive([{id:41,pin:'D101',name:'Alice Smith'}]);
  store=nameCommandStore(db,'TEST');const command=store.next();assert.equal(command,'C:41:DATA UPDATE USERINFO PIN=D101\tName=Alice Smith\n');assert.doesNotMatch(command,/Passwd|Pri=|Privilege|TMP|Card=|Grp=|TZ=/);
  assert.equal(store.next(),null);assert.equal(store.acknowledge(999,0),false);
  assert.equal(nameCommandStore(db,'OTHER').acknowledge(41,0),false);
  assert.equal(store.acknowledge(41,0),true);assert.equal(store.next(),null);
  assert.deepEqual(store.results().map(row=>({...row})),[{id:41,returnCode:0}]);
  store.receive([{id:41,pin:'D101',name:'Alice Smith'}]);assert.equal(store.next(),null);
  store.confirm([{id:41,returnCode:0}]);assert.deepEqual(store.results(),[]);
 }finally{db.close();}
});
test('unsupported or timed out commands report failure instead of showing a false success',()=>{
 const db=new DatabaseSync(':memory:');try{
  const store=nameCommandStore(db,'TEST');store.receive([{id:1,pin:'D101',name:'Alice'},{id:2,pin:'D102',name:'Bob'}]);
  store.next();assert.equal(store.acknowledge(1,-1002),true);
  store.next();db.exec('UPDATE name_commands SET attempts=5,sent_at=0 WHERE id=2');assert.equal(store.next(),null);
  assert.deepEqual(store.results().map(row=>({...row})),[{id:1,returnCode:-1002},{id:2,returnCode:-999}]);
 }finally{db.close();}
});

test('renamed people and explicitly requeued names resend without changing fingerprints or access',()=>{
 const db=new DatabaseSync(':memory:');try{
  const store=nameCommandStore(db,'TEST');
  store.receive([{id:41,pin:'D101',name:'Alice'}]);store.next();store.acknowledge(41,0);store.confirm([{id:41,returnCode:0}]);
  store.receive([{id:41,pin:'D101',name:'Alice Smith'}]);assert.equal(store.next(),'C:41:DATA UPDATE USERINFO PIN=D101\tName=Alice Smith\n');
  assert.equal(store.next(),null);store.acknowledge(41,0);store.confirm([{id:41,returnCode:0}]);
  store.receive([{id:41,pin:'D101',name:'Alice Smith'}]);assert.match(store.next(),/Name=Alice Smith/);
  assert.equal(nameCommandStore(db,'OTHER').next(),null);
 }finally{db.close();}
});
test('cloud results are scoped to the authenticated device and pending names to its company and branch',async()=>{
 let calls=0;const sql=async(strings,...values)=>{const query=strings.join('?');if(++calls===1){assert.match(query,/access_enabled IS DISTINCT FROM/);assert.deepEqual(values,[7,8,3]);return [];}if(calls===2){assert.match(query,/q.device_id=/);assert.equal(values.at(-1),7);return [];}assert.deepEqual(values,[7,8,3,true]);assert.match(query,/archived_at IS NULL/);return [{id:1,pin:'D101',name:'Alice'}];};
 assert.deepEqual(await syncDeviceNames(sql,{id:7,admin_id:8,location_id:3},[{id:1,returnCode:0}]),[{id:1,pin:'D101',name:'Alice'}]);
});

test('expired member commands disable verification without deleting templates and renewal supersedes stale commands',()=>{
 const db=new DatabaseSync(':memory:');try{let store=nameCommandStore(db,'TEST');store.receive([{id:41,pin:'ME-TEST-01',name:'Member',enabled:false}]);
 store=nameCommandStore(db,'TEST');assert.equal(store.next(),'C:41:DATA UPDATE USERINFO PIN=ME-TEST-01\tName=Member\tPri=1\n');
 store.receive([{id:42,pin:'ME-TEST-01',name:'Member',enabled:true}]);assert.equal(store.next(),'C:42:DATA UPDATE USERINFO PIN=ME-TEST-01\tName=Member\tPri=0\n');assert.equal(store.acknowledge(41,0),false);assert.equal(store.acknowledge(42,0),true);
 assert.deepEqual(store.results().map(row=>({...row})),[{id:42,returnCode:0}]);assert.throws(()=>validateNameUpdate({id:43,pin:'ME-TEST-01',name:'Member',enabled:'false'}));
 }finally{db.close();}
});

test('member eligibility is reconciled before old acknowledgements and does not change staff access',async()=>{
 const calls=[];const sql=async(parts,...values)=>{const query=parts.join('?');calls.push({query,values});return query.startsWith('SELECT q.id')?[{id:3,pin:'ME-ONE',name:'Expired',access_enabled:false},{id:4,pin:'EM-STAFF',name:'Staff',access_enabled:null}]:[];};
 assert.deepEqual(await syncDeviceNames(sql,{id:7,admin_id:8,location_id:3},[{id:2,returnCode:0}]),[{id:3,pin:'ME-ONE',name:'Expired',enabled:false},{id:4,pin:'EM-STAFF',name:'Staff'}]);
 assert.match(calls[0].query,/biometric_restore_eligible\('member',p.id\)/);assert.match(calls[0].query,/p.id=m.member_id/);assert.match(calls[0].query,/id=DEFAULT/);assert.match(calls[1].query,/q.id=r.id/);
});
