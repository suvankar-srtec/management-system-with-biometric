import test from 'node:test';import assert from 'node:assert/strict';import {loginApi} from '../lib/login-api.js';import {hashPassword} from '../lib/password.mjs';
const password=await hashPassword('test-password');
const account={id:20,name:'Test',public_id:'ad01',role:'admin',phone:'+919831134311',password,password_ready:true,account_enabled:true,created_by:1,location_id:null,gym_name:'Test Gym'};
function fixture({staff=account,member=null,attempts=1,session=true,account_count=1}={}){let lookups=0,transactions=0;const sql=(strings,...values)=>{const text=strings.join('?');return {text,values,then(resolve,reject){if(!text.includes('WITH rate AS'))return Promise.reject(Error('Unexpected direct query')).then(resolve,reject);lookups++;return Promise.resolve([{attempts,staff,member,account_count}]).then(resolve,reject);}};};sql.transaction=async queries=>{transactions++;assert.equal(queries.length,3);assert.match(queries[0].text,/set_config/);assert.match(queries[1].text,/DELETE FROM login_attempts/);assert.match(queries[2].text,/password=\?/);return [[{}],[],session?[{user_id:20}]:[]];};return {sql,counts:()=>({lookups,transactions})};}
const req=body=>new Request('https://test/api/login',{method:'POST',body:JSON.stringify({phone:account.phone,password:'test-password',...body})});
test('every login role completes with one lookup and one audited session transaction',async()=>{for(const role of ['superadmin','admin','manager','supervisor','member']){const member=role==='member',root=role==='superadmin',user={...account,role,public_id:root?'sp00':member?'mem01':role==='manager'?'mgr01':role==='supervisor'?'sup01':'ad01',created_by:root?null:8,location_id:root?null:3,location_name:'Dum Dum',admin_id:8,status:'Active',valid_from:'2020-01-01',valid_to:'2099-01-01'};const f=fixture({staff:member?null:user,member:member?user:null});const r=await loginApi(req(root?{userId:'sp00'}:{}),f.sql);assert.equal(r.status,200);assert.equal((await r.json()).role,role);assert.deepEqual(f.counts(),{lookups:1,transactions:1});assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.match(r.headers.get('server-timing'),/lookup;dur=.*password;dur=.*session;dur=/);}});
test('bad passwords, disabled accounts, rate limits and setup-required accounts never create sessions',async()=>{for(const [settings,body,status] of [[{}, {password:'wrong'},401],[{staff:{...account,account_enabled:false}},{},401],[{attempts:31},{},429],[{staff:{...account,password_ready:false}},{},403]]){const f=fixture(settings);const r=await loginApi(req(body),f.sql);assert.equal(r.status,status);assert.equal(f.counts().transactions,0);}});
test('expired members and unassigned supervisors remain blocked',async()=>{const f=fixture({staff:null,member:{...account,admin_id:8,status:'Active',valid_from:'2020-01-01',valid_to:'2020-01-02',gym_phone:'+919831134311'}});const r=await loginApi(req(),f.sql);assert.equal(r.status,403);assert.equal((await r.json()).code,'MEMBERSHIP_EXPIRED');assert.equal(f.counts().transactions,0);const unassigned=fixture({staff:{...account,role:'supervisor',location_id:null}});assert.equal((await loginApi(req(),unassigned.sql)).status,403);assert.equal(unassigned.counts().transactions,0);});
test('account changes during verification prevent issuing a session',async()=>{const f=fixture({session:false});const r=await loginApi(req(),f.sql);assert.equal(r.status,403);assert.equal(r.headers.get('set-cookie'),null);});
test('malformed login is rejected before any database call',async()=>{const f=fixture();assert.equal((await loginApi(req({phone:'bad'}),f.sql)).status,400);assert.deepEqual(f.counts(),{lookups:0,transactions:0});});

test('legacy member endpoint shares the fast limiter and cannot authenticate staff',async()=>{const f=fixture();const response=await loginApi(req(),f.sql,{memberOnly:true});assert.equal(response.status,401);assert.equal(f.counts().transactions,0);});

test('expired organization blocks admin, manager, employee and member without issuing sessions',async()=>{
 for(const role of ['admin','manager','supervisor','member']){
  const user={...account,role,subscription_active:false,location_id:3,location_name:'Branch',admin_id:8,status:'Active',valid_from:'2020-01-01',valid_to:'2099-01-01'};
  const f=fixture(role==='member'?{staff:null,member:user}:{staff:user});
  const response=await loginApi(req(),f.sql);
  assert.equal(response.status,403);assert.equal((await response.json()).code,'SUBSCRIPTION_EXPIRED');assert.equal(f.counts().transactions,0);assert.equal(response.headers.get('set-cookie'),null);
 }
});

test('User ID login works for every organization role without a phone input',async()=>{
 for(const role of ['admin','manager','supervisor','member']){
  const user={...account,role,public_id:role==='member'?'ME-FIDU-01':role==='manager'?'MA-FIDU-01':'EM-FIDU-01',location_id:3,location_name:'Branch',admin_id:8,status:'Active',valid_from:'2020-01-01',valid_to:'2099-01-01'};
  const f=fixture(role==='member'?{staff:null,member:user}:{staff:user});
  const response=await loginApi(req({phone:undefined,userId:user.public_id.toLowerCase()}),f.sql);
  assert.equal(response.status,200);assert.equal((await response.json()).role,role);assert.deepEqual(f.counts(),{lookups:1,transactions:1});
 }
});

test('shared phone requires User ID and never creates a session by guessing',async()=>{const f=fixture({account_count:3,staff:null});const r=await loginApi(req(),f.sql);assert.equal(r.status,409);assert.equal((await r.json()).code,'ACCOUNT_SELECTION_REQUIRED');assert.equal(f.counts().transactions,0);const chosen=fixture({account_count:3});assert.equal((await loginApi(req({userId:account.public_id}),chosen.sql)).status,200);});

test('email and password signs in every supported account role',async()=>{
 for(const role of ['superadmin','admin','manager','supervisor','member']){
  const member=role==='member',user={...account,role,email:'person@example.com',public_id:role==='superadmin'?'sp00':role==='member'?'mem01':'ad01',location_id:3,location_name:'Branch',admin_id:8,status:'Active',valid_from:'2020-01-01',valid_to:'2099-01-01'};
  const f=fixture({staff:member?null:user,member:member?user:null});
  const response=await loginApi(req({phone:undefined,email:'  PERSON@EXAMPLE.COM  '}),f.sql);
  assert.equal(response.status,200);assert.equal((await response.json()).role,role);assert.deepEqual(f.counts(),{lookups:1,transactions:1});
 }
});
test('shared email requires User ID and does not create a session or reveal account details',async()=>{
 const f=fixture({account_count:2,staff:null});
 const response=await loginApi(req({phone:undefined,email:'shared@example.com'}),f.sql),body=await response.json();
 assert.equal(response.status,409);assert.equal(body.code,'ACCOUNT_SELECTION_REQUIRED');assert.match(body.error,/email address/);assert.equal(body.organizationName,undefined);assert.equal(response.headers.get('set-cookie'),null);assert.equal(f.counts().transactions,0);
 const chosen=fixture({account_count:2});assert.equal((await loginApi(req({phone:undefined,email:'shared@example.com',userId:'ad01'}),chosen.sql)).status,200);
});
test('invalid emails are rejected before querying and email login preserves password, subscription and session checks',async()=>{
 for(const email of ['invalid','',null,22]){const f=fixture();assert.equal((await loginApi(req({phone:undefined,email}),f.sql)).status,400);assert.deepEqual(f.counts(),{lookups:0,transactions:0});}
 for(const [settings,body,status] of [[{}, {password:'wrong'},401],[{attempts:31},{},429],[{staff:{...account,account_enabled:false}},{},401],[{staff:{...account,subscription_active:false}},{},403],[{session:false},{},403]]){
  const f=fixture(settings),response=await loginApi(req({phone:undefined,email:'person@example.com',...body}),f.sql);
  assert.equal(response.status,status);assert.equal(response.headers.get('set-cookie'),null);
 }
});
test('email is normalized in lookup and revalidated when inserting a session',async()=>{
 const f=fixture();let lookupValues;
 const original=f.sql,sql=(strings,...values)=>{if(strings.join('?').includes('WITH rate AS'))lookupValues=values;return original(strings,...values);};
 sql.transaction=async queries=>{assert.match(queries[2].text,/lower\(trim\(email\)\)=\?/);assert.ok(queries[2].values.includes('person@example.com'));return original.transaction(queries);};
 assert.equal((await loginApi(req({phone:undefined,email:' PERSON@EXAMPLE.COM '}),sql)).status,200);assert.ok(lookupValues.includes('person@example.com'));assert.ok(!lookupValues.includes(' PERSON@EXAMPLE.COM '));
});


test('subscription notice identifies only the verified account organization for every role',async()=>{
 for(const role of ['admin','manager','supervisor','member']){const user={...account,role,gym_name:'Fit Fusion',subscription_active:false,admin_id:8,location_id:3,location_name:'Branch'};const f=fixture(role==='member'?{staff:null,member:user}:{staff:user});const response=await loginApi(req(),f.sql),body=await response.json();assert.equal(response.status,403);assert.equal(body.organizationName,'Fit Fusion');assert.equal(body.code,'SUBSCRIPTION_EXPIRED');assert.equal(f.counts().transactions,0);}
 const wrong=fixture({staff:{...account,gym_name:'Private Company',subscription_active:false}});const denied=await loginApi(req({password:'wrong-password'}),wrong.sql);assert.equal(denied.status,401);assert.equal((await denied.json()).organizationName,undefined);
 const shared=fixture({account_count:2,staff:null});const ambiguous=await loginApi(req(),shared.sql);assert.equal(ambiguous.status,409);assert.equal((await ambiguous.json()).organizationName,undefined);
});
