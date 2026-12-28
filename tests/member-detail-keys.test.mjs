import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeMemberDetails,normalizeDetailKey} from '../lib/member-detail-keys.mjs';
import {memberDetailKeysApi} from '../lib/member-detail-keys-api.js';
const request=(method,body,url='https://app.test/api/member-detail-keys',origin='https://app.test')=>new Request(url,{method,headers:{origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
test('saved company keys are fixed and new members start with empty values',()=>{
 const keys=[{name:'Goal'},{name:'Emergency contact'}];
 assert.deepEqual(mergeMemberDetails([{key:'',value:''}],keys),[{key:'Goal',value:'',fixed:true},{key:'Emergency contact',value:'',fixed:true}]);
 assert.deepEqual(mergeMemberDetails([{key:'goal',value:'Strength'},{key:'New detail',value:'Test'}],keys),[{key:'Goal',value:'Strength',fixed:true},{key:'Emergency contact',value:'',fixed:true},{key:'New detail',value:'Test'}]);
 assert.equal(normalizeDetailKey(' Emergency  contact '),'Emergency contact');
 for(const name of [null,42,'','x'.repeat(81),'bad\nkey'])assert.equal(normalizeDetailKey(name),null);
});
test('company key reads and writes use the authenticated company, not a supplied company ID',async()=>{
 const user={role:'manager',id:9,created_by:7};let query,values;
 const sql=async(strings,...parameters)=>{query=strings.join('?');values=parameters;return [{name:'Goal'}];};
 assert.equal((await memberDetailKeysApi(request('GET',null,'https://app.test/api/member-detail-keys?adminId=999'),user,sql)).status,200);
 assert.deepEqual(values,[7]);assert.match(query,/WHERE admin_id=/);
 const result=await memberDetailKeysApi(request('POST',{name:' Goal ',adminId:999}),user,sql);
 assert.equal(result.status,201);assert.deepEqual(values,['Goal',7]);assert.match(query,/ON CONFLICT\(admin_id,lower\(name\)\)/);
});
test('unprivileged, cross-origin and invalid company-key writes are rejected before mutation',async()=>{
 let calls=0;const sql=async()=>{calls++;return [];};
 assert.equal((await memberDetailKeysApi(request('POST',{name:'Goal'}),{role:'member',id:7},sql)).status,403);
 assert.equal((await memberDetailKeysApi(request('POST',{name:'Goal'},undefined,'https://other.test'),{role:'admin',id:7},sql)).status,403);
 assert.equal((await memberDetailKeysApi(request('POST',{name:''}),{role:'admin',id:7},sql)).status,400);
 assert.equal(calls,0);
});
