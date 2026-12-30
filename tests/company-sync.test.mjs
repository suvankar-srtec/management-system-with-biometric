import test from 'node:test';
import assert from 'node:assert/strict';
import {companySyncApi} from '../lib/company-sync-api.js';
const request=()=>{const req=new Request('https://app.test/api/company-sync?adminId=999');req.cookies={get:()=>({value:'test-session'})};return req;};
const base={id:13,role:'admin',password_ready:true,account_enabled:true,subscription_active:true};
test('company revision is authenticated, opaque and scoped by the session rather than URL parameters',async()=>{
 for(const role of ['admin','manager','supervisor']){
  let calls=0;const user={...base,role,created_by:17,location_id:4};const sql=async(parts,...values)=>{calls++;const text=parts.join('?');if(text.includes('JOIN sessions'))return [user];assert.ok(values.includes(role==='admin'?13:17));assert.equal(values.includes(999),false);return [{business:'private-sequence',biometric:'private-time',processed:'private-time'}];};
  const response=await companySyncApi(request(),sql);const body=await response.json();assert.equal(response.status,200);assert.equal(calls,3);assert.match(body.revision,/^[a-f0-9]{64}$/);assert.equal(JSON.stringify(body).includes('private-time'),false);assert.equal(body.profile.id,13);
 }
});
test('revision changes for committed business or biometric processing changes',async()=>{
 let version='1';const sql=async parts=>parts.join('?').includes('JOIN sessions')?[base]:[{business:version,biometric:null,processed:null}];
 const first=await(await companySyncApi(request(),sql)).json();assert.equal((await(await companySyncApi(request(),sql)).json()).revision,first.revision);version='2';assert.notEqual((await(await companySyncApi(request(),sql)).json()).revision,first.revision);
});
test('expired sessions cannot receive company revisions',async()=>{
 const response=await companySyncApi(request(),async()=>[]);assert.equal(response.status,401);assert.equal((await response.json()).revision,undefined);
});
test('member updates stay bound to the member session company',async()=>{
 const req=request();req.cookies={get:()=>({value:'m.member-session'})};let reads=0;
 const response=await companySyncApi(req,async(parts,...values)=>{const text=parts.join('?');if(text.includes('FROM member_sessions'))return [{id:42,admin_id:17,public_id:'ME-TEST-01',name:'Member',status:'Active',valid_from:'2000-01-01',valid_to:'2099-01-01',subscription_active:true}];reads++;assert.deepEqual(values,[false,17,false,17,false,17,false,17,false,17]);return [{business:'1'}];});
 assert.equal(response.status,200);assert.equal(reads,1);const body=await response.json();assert.equal(body.profile.role,'member');assert.equal(body.profile.id,42);assert.equal(body.profile.validTo,'2099-01-01');
});

test('attendance changes leave the business revision stable',async()=>{
 let biometric='one';const sql=async parts=>parts.join('?').includes('JOIN sessions')?[base]:[{business:'fixed',biometric,processed:biometric,qr:'1'}];
 const first=await(await companySyncApi(request(),sql)).json();biometric='two';const next=await(await companySyncApi(request(),sql)).json();assert.equal(next.revision,first.revision);assert.notEqual(next.attendanceRevision,first.attendanceRevision);
});

test('unchanged company checks omit the full profile but still verify the session',async()=>{
 let reads=0;const sql=async parts=>{reads++;return parts.join('?').includes('JOIN sessions')?[base]:[{business:'stable'}];};
 const first=await(await companySyncApi(request(),sql)).json();reads=0;const next=request();Object.defineProperty(next,'url',{value:'https://app.test/api/company-sync?since='+first.revision});const body=await(await companySyncApi(next,sql)).json();assert.equal(body.unchanged,true);assert.equal(body.profile,undefined);assert.equal(reads,2);
});
