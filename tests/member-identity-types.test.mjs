import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeIdentityType,identityTypeChoices} from '../lib/member-identity-types.mjs';
import {memberIdentityTypesApi} from '../lib/member-identity-types-api.js';
const request=(method,body,url='https://app.test/api/member-identity-types',origin='https://app.test')=>new Request(url,{method,headers:{origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});

test('ID types normalize labels and combine standard, custom and existing selections without duplicates',()=>{
 assert.equal(normalizeIdentityType(' Driving  Licence '),'Driving Licence');
 for(const value of [null,42,'','x'.repeat(61),'New\nType'])assert.equal(normalizeIdentityType(value),null);
 assert.deepEqual(identityTypeChoices([{name:'Passport'},{name:'aadhar'}],'Passport'),['Aadhar','Pan Number','Voter Card','Passport']);
});

test('company ID types are scoped to the authenticated admin or manager owner',async()=>{
 for(const user of [{role:'admin',id:7},{role:'manager',id:8,created_by:7}]){
  let query,parameters;
  const sql=async(strings,...values)=>{query=strings.join('?');parameters=values;return [{name:'Passport'}];};
  const result=await memberIdentityTypesApi(request('GET',null,'https://app.test/api/member-identity-types?adminId=999'),user,sql);
  assert.equal(result.status,200);assert.match(query,/WHERE admin_id=/);assert.deepEqual(parameters,[7]);
  assert.equal((await result.json()).at(-1).name,'Passport');
 }
});

test('creating custom ID types checks access and origin, validates input and saves under the company',async()=>{
 let writes=0,query,parameters;
 const sql=async(strings,...values)=>{writes++;query=strings.join('?');parameters=values;return [{name:'Passport'}];};
 const user={role:'admin',id:7};
 assert.equal((await memberIdentityTypesApi(request('POST',{name:'Passport'}),{role:'supervisor',created_by:7},sql)).status,403);
 assert.equal((await memberIdentityTypesApi(request('POST',{name:'Passport'},undefined,'https://other.test'),user,sql)).status,403);
 assert.equal((await memberIdentityTypesApi(request('POST',{name:''}),user,sql)).status,400);
 assert.equal((await memberIdentityTypesApi(request('POST',{name:'aadhar'}),user,sql)).status,200);
 assert.equal(writes,0);
 const result=await memberIdentityTypesApi(request('POST',{name:' Passport ',adminId:999}),user,sql);
 assert.equal(result.status,201);assert.equal((await result.json()).name,'Passport');
 assert.deepEqual(parameters,['Passport',7]);assert.match(query,/ON CONFLICT\(admin_id,lower\(name\)\)/);
});
