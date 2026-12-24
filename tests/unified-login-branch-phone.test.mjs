import test from 'node:test';
import assert from 'node:assert/strict';
import {loginIdentifier} from '../lib/login-identifier.mjs';
import {branchPhoneCheckApi} from '../lib/branch-phone-check-api.js';
const request=body=>new Request('https://app.test/api/branch-phone-check',{method:'POST',headers:{Origin:'https://app.test','Content-Type':'application/json'},body:JSON.stringify(body)});
test('one login field accepts email, mobile numbers, international numbers and existing User IDs',()=>{
 assert.deepEqual(loginIdentifier('  Person@Example.com '),{email:'person@example.com'});
 assert.deepEqual(loginIdentifier('7980729034'),{phone:'+917980729034',country:'IN'});
 assert.deepEqual(loginIdentifier('+1 202 555 0123'),{phone:'+12025550123',country:'IN'});
 assert.deepEqual(loginIdentifier('ME-DIDE-05'),{userId:'ME-DIDE-05'});assert.deepEqual(loginIdentifier('sp00'),{userId:'sp00'});
 for(const invalid of ['', 'bad@address','+123', '<script>'])assert.throws(()=>loginIdentifier(invalid));
 assert.throws(()=>loginIdentifier('sp00',{recovery:true}));
});
test('branch duplicate check includes staff and members while keeping manager company and branch fixed',async()=>{
 const response=await branchPhoneCheckApi(request({phone:'7980729034',adminId:999,locationId:4}),{id:3,role:'manager',created_by:17,location_id:4},async(parts,...values)=>{const text=parts.join('?');assert.match(text,/FROM members/);assert.match(text,/FROM users/);assert.match(text,/archived_at IS NULL/);assert.equal(values.includes(999),false);assert.ok(values.includes(17));assert.ok(values.includes(4));return [{duplicate:true}];});assert.deepEqual(await response.json(),{duplicate:true});
});
test('duplicate checks cannot enumerate accounts from another company or unassigned branch',async()=>{
 const sql=()=>{throw Error('Must not query');};
 assert.equal((await branchPhoneCheckApi(request({phone:'7980729034'}),{role:'member'},sql)).status,403);
 assert.equal((await branchPhoneCheckApi(request({phone:'7980729034',locationId:999}),{id:3,role:'manager',created_by:17,location_id:4},sql)).status,403);
 const req=request({phone:'7980729034'});req.headers.set('Origin','https://other.test');assert.equal((await branchPhoneCheckApi(req,{id:17,role:'admin'},sql)).status,403);
});
