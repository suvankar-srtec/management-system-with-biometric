import test from 'node:test';import assert from 'node:assert/strict';
import {canUpgradePlan,fixedDateOfBirth,updateMemberWithUpgrade} from '../lib/member-upgrade.mjs';

test('partial membership edits retain every current profile value and never create payments',async()=>{
 let query,parameters,parts;const sql=async(strings,...values)=>{parts=strings;parameters=values;query=strings.join('?');return [{id:1}];};
 await updateMemberWithUpgrade(sql,{user:{role:'admin'},gymId:2,branch:null,existing:{id:1},member:{planId:4,dob:'2000-01-01'},location:{id:3},picture:null,photoChanged:false,preserveProfile:true});
 for(const column of ['name','email','location_id','trainer_id','mother_name','father_name','phone','gender','age','dob','address','identity_number','identity_type','additional_info','height_ft','weight_kg']){const index=parts.findIndex(part=>new RegExp('(?:SET |,)'+column+'=CASE WHEN $').test(part));assert.ok(index>=0,column);assert.equal(parameters[index],true,column);assert.ok(parts[index+1].startsWith(' THEN x.'+column+' ELSE '),column);}
 assert.match(query,/status=CASE WHEN s\.old_plan IS NULL AND x\.status='Inactive' THEN 'Active' WHEN \? THEN x\.status ELSE \? END/);
 assert.doesNotMatch(query,/INSERT INTO membership_payments|SET paid=/);
});

test('member edits preserve omitted optional ID and allow changing or clearing it',async()=>{
 for(const [identityNumber,expected] of [[undefined,'REF-OLD'],['REF-NEW','REF-NEW'],['','']]){
  let saved;
  const sql=async(strings,...values)=>{const index=strings.findIndex(part=>part.endsWith('THEN x.identity_number ELSE '));assert.ok(index>=0);saved=values[index];return [];};
  await updateMemberWithUpgrade(sql,{user:{role:'admin'},gymId:1,branch:null,existing:{id:3,identity_number:'REF-OLD'},member:{identityNumber},location:{id:2},photoChanged:false});
  assert.equal(saved,expected);
 }
});
test('saved DOB rejects changes and clearing but allows unchanged and first-time values',()=>{assert.equal(fixedDateOfBirth('2000-01-01','2001-01-01'),true);assert.equal(fixedDateOfBirth('2000-01-01',''),true);assert.equal(fixedDateOfBirth('2000-01-01',null),true);assert.equal(fixedDateOfBirth('2000-01-01',undefined),false);assert.equal(fixedDateOfBirth('2000-01-01','2000-01-01'),false);assert.equal(fixedDateOfBirth(null,'2000-01-01'),false);});
test('only higher priced plans can replace an existing plan',()=>{assert.equal(canUpgradePlan(1,'2000',{id:1,amount:'2000'}),true);assert.equal(canUpgradePlan(1,'2000',{id:2,amount:'2500'}),true);for(const amount of ['1500','2000',null,'bad'])assert.equal(canUpgradePlan(1,'2000',{id:2,amount}),false);assert.equal(canUpgradePlan(1,'2000',null),false);});
test('atomic edit scopes member and plan, rechecks price and DOB under lock, and preserves payments and validity',async()=>{let query;const sql=async(strings,...values)=>{query=strings.join('?');return [{id:1}];};await updateMemberWithUpgrade(sql,{user:{role:'manager'},gymId:2,branch:3,existing:{id:1},member:{planId:4,dob:'2000-01-01'},location:{id:3},picture:null,photoChanged:false});assert.match(query,/p.admin_id=x.admin_id/);assert.match(query,/x.location_id=/);assert.match(query,/x.dob IS NULL OR x.dob=/);assert.match(query,/FOR UPDATE OF x/);assert.match(query,/p.amount>GREATEST/);assert.match(query,/UPDATE membership_assignments/);assert.doesNotMatch(query,/SET paid=|INSERT INTO membership_payments/);assert.match(query,/valid_from=CASE WHEN s.plan_net_total IS NOT NULL THEN.*WHEN s.old_plan IS NULL THEN/);assert.match(query,/ELSE x.valid_from END/);assert.match(query,/ELSE x.valid_to END/);assert.match(query,/FROM updated/);});
