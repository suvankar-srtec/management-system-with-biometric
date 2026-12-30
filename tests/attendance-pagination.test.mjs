import test from 'node:test';
import assert from 'node:assert/strict';
import {attendanceApi} from '../lib/attendance-api.js';
import {adminRecentActivity} from '../lib/admin-recent-activity.js';
const user={id:8,role:'admin'};
test('attendance page is bounded and an unchanged cursor skips member and attendance reads',async()=>{
 const calls=[];const sql=async(parts,...values)=>{const query=parts.join('?');calls.push({query,values});if(query.includes('AS business'))return [{business:'1',biometric:'2',processed:'3',qr:'4'}];return [{member_id:7,member_public_id:'ME-TEST-07',name:'Member',attended_on:'2026-12-30',status:'Present',total_count:'81'}];};
 const url='https://app.test/api/attendance?from=2026-12-30&to=2026-12-30&page=2&pageSize=50';
 const body=await(await attendanceApi(new Request(url),user,sql)).json();assert.equal(body.total,81);assert.equal(body.page,2);assert.equal(body.records.length,1);assert.deepEqual(calls[1].values.slice(-2),[50,50]);assert.match(calls[1].query,/m.admin_id=/);assert.ok(calls[1].values.includes(8));assert.match(body.revision,/^[a-f0-9]{64}$/);
 calls.length=0;const unchanged=await(await attendanceApi(new Request(url+'&since='+body.revision),user,sql)).json();assert.equal(unchanged.unchanged,true);assert.equal(calls.length,1);assert.doesNotMatch(calls[0].query,/FROM members/);
});
test('invalid pagination is rejected before querying and full PDF export remains available',async()=>{
 for(const query of ['page=0','page=1&pageSize=1000','page=abc','page=1&search='+'x'.repeat(101)])assert.equal((await attendanceApi(new Request('https://app.test/api/attendance?'+query),user,()=>{throw Error('Unexpected read');})).status,400);
 const rows=await(await attendanceApi(new Request('https://app.test/api/attendance'),user,async()=>[])).json();assert.deepEqual(rows,[]);
});
test('unchanged dashboard polls do not read member lists, payments or scan rows',async()=>{
 let calls=0;const sql=async parts=>{calls++;const query=parts.join('?');if(query.includes('AS business'))return [{business:'1',biometric:'2'}];return [];};
 const first=await(await adminRecentActivity(new Request('https://app.test/api/admin-recent-activity?section=live'),user,sql)).json();calls=0;
 const next=await(await adminRecentActivity(new Request('https://app.test/api/admin-recent-activity?section=live&since='+first.revision),user,sql)).json();assert.equal(next.unchanged,true);assert.equal(calls,1);
});
