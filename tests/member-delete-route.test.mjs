import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import * as organizationAccess from '../lib/organization-access.mjs';
import {staffSessionError} from '../lib/session-records.mjs';
import {isTrainer} from '../lib/trainer-access.mjs';
import {sameRequestOrigin} from '../lib/request-origin.mjs';
import {deleteMemberApi} from '../lib/member-delete-api.js';
import {returningMemberApi} from '../lib/returning-member-api.js';
import {normalizeEmail} from '../lib/email-otp.mjs';
import {subscriptionError} from '../lib/gym-subscription.mjs';
const source=readFileSync(new URL('../app/api/[action]/route.js',import.meta.url),'utf8');
const parser=createRequire(import.meta.url)('next/dist/compiled/babel/parser');
const node=parser.parse(source,{sourceType:'module'}).program.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='handle');
function handler(sql,user={id:8,role:'admin',account_enabled:true,password_ready:true,subscription_active:true}){
 const response=(body,status=200)=>Response.json(body,{status});
 return runInNewContext(source.slice(node.start,node.end)+';handle',{response,fail:(error,status)=>response({error},status),...organizationAccess,
  database:()=>sql,staffSessionRecord:async()=>user,staffSessionError,isTrainer,sameRequestOrigin,withAuditActor:sql=>sql,
  deleteMemberApi,returningMemberApi,normalizeEmail,subscriptionError,after:callback=>void callback(),notifyBiometricWorker:async()=>({notified:true}),URL,console:{error(){}},SyntaxError,Error});
}
function request(method,body,origin='https://app.test'){
 const req=new Request('https://app.test/api/members',{method,headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 req.cookies={get:()=>({value:'session'})};return req;
}
test('real DELETE route passes an unread body to member deletion and archives exactly once',async()=>{
 const req=request('DELETE',{id:42}),read=req.json.bind(req);let reads=0,writes=0;
 req.json=()=>{reads++;return read();};
 const result=await handler(async(parts,...values)=>{writes++;assert.match(parts.join('?'),/UPDATE members SET archived_at/);assert.equal(values[0],42);return [{id:42}];})(req,{params:{action:'members'}});
 assert.equal(result.status,200);assert.deepEqual(await result.json(),{ok:true});assert.equal(reads,1);assert.equal(writes,1);
});
test('real member DELETE route retains ID validation and origin protection',async()=>{
 const sql=()=>{throw Error('Unexpected write');};
 assert.equal((await handler(sql)(request('DELETE',{id:0}),{params:{action:'members'}})).status,400);
 assert.equal((await handler(sql)(request('DELETE',{id:42},'https://other.test'),{params:{action:'members'}})).status,403);
});
test('member deletion database errors stay inside the route error boundary',async()=>{
 const result=await handler(async()=>{throw Error('Connection unavailable');})(request('DELETE',{id:42}),{params:{action:'members'}});
 assert.equal(result.status,503);assert.equal((await result.json()).error,'Unable to load data. Please retry.');
});
test('real returning-member route reaches the scoped lookup and restore handlers',async()=>{
 let calls=0;const sql=async(parts)=>{calls++;assert.match(parts.join('?'),calls<3?/FROM members m/:/UPDATE members SET archived_at=NULL/);return calls<3?[{id:42,memberId:'ME-TEST-42',archived:true,requiresRenewal:false}]:[{id:42,memberId:'ME-TEST-42'}];};
 const run=handler(sql);
 const lookup=await run(request('POST',{phone:'+919876543210'}),{params:{action:'returning-member'}});
 assert.equal(lookup.status,200);assert.equal((await lookup.json()).matches[0].id,42);
 const restored=await run(request('PATCH',{id:42,phone:'+919876543210'}),{params:{action:'returning-member'}});
 assert.equal(restored.status,200);assert.equal(calls,3);
});
