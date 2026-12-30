import {memberExcelRequirements,memberExcelPolicy} from '../lib/member-spreadsheet.mjs';
import * as organizationAccess from '../lib/organization-access.mjs';
import {staffSessionRecord,staffSessionError} from '../lib/session-records.mjs';
import {isTrainer} from '../lib/trainer-access.mjs';
﻿import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';import {runInNewContext} from 'node:vm';
import {validateMember,memberToday} from '../lib/members.mjs';import {memberFormDates} from '../lib/member-dates.mjs';import {normalizeEmail} from '../lib/email-otp.mjs';import {PAYMENT_MODES} from '../lib/payments.mjs';import {subscriptionError} from '../lib/gym-subscription.mjs';
const require=createRequire(import.meta.url),source=readFileSync(new URL('../app/api/[action]/route.js',import.meta.url),'utf8'),ast=require('next/dist/compiled/babel/parser').parse(source,{sourceType:'module'}),fn=ast.program.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='handle');
const user={id:8,role:'admin',account_enabled:true,password_ready:true,subscription_active:true};
function handler(sql,extra={}){const response=(body,status=200)=>Response.json(body,{status});return runInNewContext(source.slice(fn.start,fn.end)+';handle',{response,fail:(error,status)=>response({error},status),...organizationAccess,memberExcelRequirements,memberExcelPolicy,database:()=>sql,staffSessionRecord,staffSessionError,sameRequestOrigin:()=>true,normalizeEmail,tokenHash:()=>'',withAuditActor:sql=>sql,isTrainer,subscriptionError,validateMember,memberToday,memberFormDates,PAYMENT_MODES,console:{error(){}},URL,SyntaxError,Error,...extra});}
function request(method,body,query=''){const req=new Request('https://app.test/api/members'+query,{method,body:JSON.stringify(body)});req.cookies={get:()=>({value:'session'})};return req;}
test('registration allows blank email and derives validity from the saved plan',async()=>{
 let saved;const sql=async(strings)=>{if(strings.join('?').includes('JOIN sessions'))return [user];throw Error('Unexpected query');};
 const run=handler(sql,{resolveGymLocation:async()=>({id:3}),registrationCharge:async()=>({durationDays:30}),normalizeMemberPicture:async()=>null,createRegisteredMember:async(sql,args)=>{saved=args.m;return {id:1,public_id:'ME-FIDU-01'};},after(){}});
 const body={name:'Member',phone:'9876543210',country:'IN',planId:1,gender:'Male',status:'Active',age:30,dob:'2000-01-01',email:'',motherName:'Mother',fatherName:'Father',identityType:'Aadhar',identityNumber:'REF-001',address:'Test address',interestedArea:'',validFrom:'2000-01-01',validTo:'2099-01-01',paymentMode:'Cash',registrationToken:'a'.repeat(64)};
 const response=await run(request('POST',body),{params:{action:'members'}});assert.equal(response.status,201);assert.equal(saved.email,'');assert.equal(saved.validFrom,memberToday());assert.deepEqual({validFrom:saved.validFrom,validTo:saved.validTo},memberFormDates({duration_days:30}));
});
test('member edits reject date changes even for an existing record without a plan',async()=>{
 const sql=async(strings)=>strings.join('?').includes('JOIN sessions')?[user]:[{id:1,admin_id:8,plan_id:null,valid_from:'2026-11-01',valid_to:'2026-12-01'}];
 const response=await handler(sql)(request('PATCH',{id:1,validFrom:'2026-11-02',validTo:'2026-12-01'}),{params:{action:'members'}});assert.equal(response.status,409);assert.match((await response.json()).error,/dates cannot be changed/);
});

test('member creation rejects incomplete basic information before saving an account or payment',async()=>{
 const sql=async(strings)=>{if(strings.join('?').includes('JOIN sessions'))return [user];throw Error('Unexpected database write');};
 const run=handler(sql);
 const complete={name:'Member',phone:'9876543210',country:'IN',planId:1,gender:'Male',status:'Active',dob:'2000-01-01',email:'member@example.test',motherName:'Mother',fatherName:'Father',identityType:'Aadhar',identityNumber:'REF-001',address:'Test address',interestedArea:''};
 for(const field of ['dob','address']){
  const result=await run(request('POST',{...complete,[field]:''}),{params:{action:'members'}});
  assert.equal(result.status,400);assert.match((await result.json()).error,/Enter|Select/);
 }
});


test('profile-only registration uses saved organization settings and never creates a charge',async()=>{
 const access=organizationAccess.defaultOrganizationAccess();access.memberBasicInfo={name:true,phone:false,email:false,gender:false,dob:false,age:false,address:false};access.memberForm={plan:{enabled:false},payment:{enabled:false},additional:{enabled:false}};const actor={...user,organization_access:access};let saved,charges=0;
 const sql=async parts=>{if(parts.join('').includes('JOIN sessions'))return [actor];throw Error('Unexpected query');};
 const run=handler(sql,{resolveGymLocation:async()=>({id:3}),normalizeMemberPicture:async()=>null,createProfileOnlyMember:async(sql,args)=>{saved=args;return {id:2,public_id:'ME-NEW-02'};},registrationCharge:async()=>{charges++;throw Error('Should not charge');}});
 const response=await run(request('POST',{name:'Profile only',phone:'',email:'',gender:'',dob:'',age:'',address:'',interestedArea:'',status:'Active',planId:99,profilePicture:'discarded',registrationToken:'a'.repeat(64)}),{params:{action:'members'}});
 assert.equal(response.status,201);assert.equal(charges,0);assert.equal(saved.m.planId,null);assert.equal(saved.picture,null);assert.equal(saved.gymId,8);
});
test('request body cannot disable saved required member fields or sections',async()=>{
 const sql=async parts=>{if(parts.join('').includes('JOIN sessions'))return [user];throw Error('Unexpected query');};const run=handler(sql);
 const response=await run(request('POST',{name:'Example',phone:'',gender:'',dob:'',address:'',interestedArea:'',status:'Active',memberBasicInfo:{gender:false,dob:false,address:false},memberForm:{plan:{enabled:false}},registrationToken:'a'.repeat(64)}),{params:{action:'members'}});assert.equal(response.status,400);
});

test('Excel admin import accepts missing required form fields and returns server-generated IDs',async()=>{
 let saved;const sql=async parts=>{if(parts.join('').includes('JOIN sessions'))return [user];throw Error('Unexpected query');};
 const run=handler(sql,{resolveGymLocation:async()=>({id:3}),normalizeMemberPicture:async()=>null,createProfileOnlyMember:async(sql,args)=>{saved=args;return {id:50,public_id:'ME-AUTO-50'};}});
 const result=await run(request('POST',{email:'only@example.com',memberId:'CUSTOM-ID',registrationToken:'a'.repeat(64)},'?source=excel'),{params:{action:'members'}});
 assert.equal(result.status,201);assert.equal((await result.json()).memberId,'ME-AUTO-50');assert.equal(saved.m.name,'');assert.equal(saved.m.gender,null);assert.equal(saved.m.planId,null);assert.equal(saved.m.email,'only@example.com');assert.equal(saved.m.validFrom,null);assert.equal(saved.m.validTo,null);
});
test('Excel required-field exception is unavailable to managers and invalid supplied email still fails',async()=>{
 const sql=async parts=>{if(parts.join('').includes('JOIN sessions'))return [{...user,role:'manager',created_by:8,location_id:3}];throw Error('Unexpected query');};
 const denied=await handler(sql)(request('POST',{registrationToken:'a'.repeat(64)},'?source=excel'),{params:{action:'members'}});assert.equal(denied.status,403);
 const adminSql=async parts=>{if(parts.join('').includes('JOIN sessions'))return [user];throw Error('Unexpected write');};
 const bad=await handler(adminSql)(request('POST',{email:'invalid',registrationToken:'a'.repeat(64)},'?source=excel'),{params:{action:'members'}});assert.equal(bad.status,400);
});
