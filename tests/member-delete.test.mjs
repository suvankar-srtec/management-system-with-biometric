import test from 'node:test';
import assert from 'node:assert/strict';
import {deleteMemberApi} from '../lib/member-delete-api.js';
const request=(body,method='DELETE')=>new Request('https://app.test/api/members',{method,body:JSON.stringify(body),headers:{'Content-Type':'application/json'}});
test('member removal archives only the owning organization and retains history',async()=>{
 let query;
 const response=await deleteMemberApi(request({id:42}),{role:'admin',id:7},async(parts,...values)=>{query={text:parts.join('?'),values};return [{id:42}];});
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true});
 assert.match(query.text,/UPDATE members SET archived_at=now\(\),status='Inactive'/);
 assert.match(query.text,/admin_id=\?/);assert.match(query.text,/archived_at IS NULL/);
 assert.deepEqual(query.values,[42,7,true,null]);assert.doesNotMatch(query.text,/DELETE FROM|UPDATE (membership_payments|attendance|biometric_mappings)/);
});
test('manager removal is restricted to their assigned organization and branch',async()=>{
 let values;await deleteMemberApi(request({id:42}),{role:'manager',id:9,created_by:7,location_id:3},async(parts,...v)=>{assert.match(parts.join('?'),/location_id=\?/);values=v;return [{id:42}];});
 assert.deepEqual(values,[42,7,false,3]);
});
test('foreign, already archived or missing members return not found',async()=>{
 assert.equal((await deleteMemberApi(request({id:42}),{role:'admin',id:7},async()=>[])).status,404);
});
test('unauthorized roles and managers without a branch cannot delete',async()=>{
 for(const user of [{role:'member',id:42},{role:'supervisor',id:8},{role:'superadmin',id:1},{role:'manager',id:9,created_by:7}]){
  assert.equal((await deleteMemberApi(request({id:42}),user,()=>{throw Error('Unexpected database write');})).status,403);
 }
});
test('invalid IDs and malformed bodies never reach a write',async()=>{
 const sql=()=>{throw Error('Unexpected database write');};
 for(const id of [null,0,-1,1.5,'42'])assert.equal((await deleteMemberApi(request({id}),{role:'admin',id:7},sql)).status,400);
 assert.equal((await deleteMemberApi(new Request('https://app.test/api/members',{method:'DELETE',body:'{'}),{role:'admin',id:7},sql)).status,400);
 assert.equal((await deleteMemberApi(request({id:42},'POST'),{role:'admin',id:7},sql)).status,405);
});
