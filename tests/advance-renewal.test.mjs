import test from 'node:test';import assert from 'node:assert/strict';
import {renewalDates,monthlyRenewalDates,renewalPlanOptions} from '../lib/advance-renewal.mjs';import {advanceRenewal} from '../lib/advance-renewal-api.js';
const request=body=>new Request('https://gym.test/api/membership-renew',{method:'POST',body:JSON.stringify(body)});
const body={memberId:42,planId:9,durationDays:30,planAmount:'800.00',kind:'Renew',trainer:false,method:'Cash',requestKey:'renew-request-123456'};

test('archived returning members are restored only from a successfully priced paid renewal',async()=>{
 const queries=[];const sql=(parts,...values)=>{queries.push({text:parts.join('?'),values});return Promise.resolve([{id:5}]);};sql.transaction=q=>Promise.all(q);
 assert.equal((await advanceRenewal(request({...body,restoreMember:true}),{role:'admin',id:7},sql)).status,201);
 assert.match(queries[1].text,/OR \? AND m.archived_at IS NOT NULL/);
 assert.match(queries[1].text,/WHERE initial_paid>0 AND initial_paid<=amount/);
 assert.match(queries[1].text,/SET archived_at=NULL,status='Active'/);
 assert.match(queries[1].text,/FROM added a WHERE m.id=a.member_id/);
 assert.equal((await advanceRenewal(request({...body,restoreMember:'true'}),{role:'admin',id:7},()=>{throw Error('Unexpected write');})).status,400);
});
test('advance renewal starts after existing expiry and preserves a full purchased term',()=>{assert.deepEqual(renewalDates('2026-12-05',30,'2026-11-09'),{from:'2026-12-06',to:'2027-01-04'});assert.deepEqual(renewalDates('2026-11-01',30,'2026-11-09'),{from:'2026-11-09',to:'2026-12-08'});assert.deepEqual(renewalDates('2028-02-28',2,'2028-02-01'),{from:'2028-02-29',to:'2028-03-01'});assert.equal(renewalDates('2026-12-05',0),null);});
test('member cannot record an advance renewal and unassigned manager is blocked',async()=>{const sql=()=>{throw Error('Unexpected query');};assert.equal((await advanceRenewal(request(body),{role:'member'},sql)).status,403);assert.equal((await advanceRenewal(request(body),{role:'manager'},sql)).status,403);assert.equal((await advanceRenewal(request({...body,method:'Card'}),{role:'admin',id:7},sql)).status,400);});
test('advance renewal is atomic, scoped and uses server plan prices',async()=>{const calls=[];const sql=(strings,...values)=>{calls.push({text:strings.join('?'),values});return Promise.resolve(calls.length===1?[]:[{id:5}]);};sql.transaction=queries=>Promise.all(queries);const r=await advanceRenewal(request({...body,amount:1}),{role:'manager',created_by:7,location_id:3},sql);assert.equal(r.status,201);assert.match(calls[1].text,/FOR UPDATE OF m/);assert.match(calls[1].text,/starts\+duration_days-1/);assert.doesNotMatch(calls[1].text,/make_interval|p.amount\*/);assert.match(calls[1].text,/trainer_included/);assert.match(calls[1].text,/p.admin_id=m.admin_id/);assert.doesNotMatch(calls[1].text,/current_plan|p.amount>=COALESCE/);assert.match(calls[1].text,/p.duration_days=\?/);assert.match(calls[1].text,/p.amount=\?::numeric/);assert.match(calls[1].text,/jsonb_build_object/);assert.match(calls[1].text,/INSERT INTO membership_payments/);assert.match(calls[1].text,/request_key/);assert.ok(calls[1].values.includes(3));assert.ok(calls[1].values.includes(7));assert.match(calls[1].text,/m\.archived_at IS NULL/);});

test('renewal month dates keep calendar months, handle month ends and expired memberships',()=>{
 assert.deepEqual(monthlyRenewalDates('2026-11-09',3,'2026-11-10'),{from:'2026-11-10',to:'2027-02-09'});
 assert.deepEqual(monthlyRenewalDates('2026-12-30',6,'2026-11-10'),{from:'2026-12-31',to:'2027-06-29'});
 assert.deepEqual(monthlyRenewalDates('2028-02-28',12,'2028-02-01'),{from:'2028-02-29',to:'2029-02-27'});
 assert.equal(monthlyRenewalDates('',1,'2026-11-10'),null);
});
test('invalid renewal inputs are rejected before any database query',async()=>{
 for(const change of [{durationDays:0},{durationDays:1.5},{durationDays:36501},{durationDays:undefined},{planAmount:'bad'},{planId:0},{kind:'Other'},{trainer:'yes'}]){
  const r=await advanceRenewal(request({...body,...change}),{id:7,role:'admin'},()=>{throw Error('Unexpected SQL');});assert.equal(r.status,400);
 }
});
test('unavailable or foreign member/plan produces no successful payment',async()=>{
 const sql=()=>Promise.resolve([]);sql.transaction=queries=>Promise.all(queries);
 assert.equal((await advanceRenewal(request(body),{id:7,role:'admin'},sql)).status,409);
});

test('renewals allow one initial part payment, save the due and reject invalid part amounts',async()=>{
 for(const amount of ['0','-1','bad','1.001']){const r=await advanceRenewal(request({...body,paymentType:'Part',amount}),{id:7,role:'admin'},()=>{throw Error('Unexpected SQL');});assert.equal(r.status,400);}
 const calls=[];const sql=(strings,...values)=>{calls.push({text:strings.join('?'),values});return Promise.resolve(calls.length===1?[]:[{id:5}]);};sql.transaction=q=>Promise.all(q);
 const r=await advanceRenewal(request({...body,paymentType:'Part',amount:'500'}),{id:7,role:'admin'},sql);assert.equal(r.status,201);assert.match(calls[1].text,/amount,initial_paid,starts/);assert.match(calls[1].text,/initial_paid<amount/);assert.match(calls[1].text,/SELECT a.id,\?,a.paid/);assert.ok(calls[1].values.includes('500'));
});

test('all paid plan prices are available in ascending order regardless of the current membership',()=>{
 const plans=[{id:1,name:'Yearly',amount:'7000',duration_days:365},{id:2,name:'Monthly',amount:'800',duration_days:30},{id:3,name:'Quarterly',amount:'2500',duration_days:91},{id:4,name:'Archived',amount:'500',duration_days:30,archived:true},{id:5,name:'Invalid',amount:'bad',duration_days:30}];
 assert.deepEqual(renewalPlanOptions(plans).map(p=>p.id),[2,3,1]);assert.equal(plans[0].id,1);
});
test('plan day durations preserve the full paid term for monthly, quarterly and yearly plans',()=>{
 assert.deepEqual(renewalDates('2027-01-02',30,'2026-12-03'),{from:'2027-01-03',to:'2027-02-01'});
 assert.deepEqual(renewalDates('2026-12-02',91,'2026-12-03'),{from:'2026-12-03',to:'2027-03-03'});
 assert.deepEqual(renewalDates('2026-12-02',365,'2026-12-03'),{from:'2026-12-03',to:'2027-12-02'});
});

test('manual renewal validity is validated and passed into scoped server-priced billing',async()=>{
 for(const patch of [{validFrom:'bad'},{validTo:'2027-05-14'},{durationDays:0}]){const response=await advanceRenewal(request({...body,manualValidity:true,durationDays:45,validFrom:'2027-04-01',validTo:'2027-05-15',...patch}),{role:'admin',id:7},()=>{throw Error('Unexpected SQL');});assert.equal(response.status,400);}
 const calls=[];const sql=(strings,...values)=>{calls.push({text:strings.join('?'),values});return Promise.resolve([{id:5}]);};sql.transaction=queries=>Promise.all(queries);
 const response=await advanceRenewal(request({...body,manualValidity:true,durationDays:45,validFrom:'2027-04-01',validTo:'2027-05-15'}),{role:'admin',id:7},sql);
 assert.equal(response.status,201);assert.ok(calls[1].values.includes('2027-04-01'));assert.ok(calls[1].values.includes(45));assert.match(calls[1].text,/CASE WHEN \? THEN \?::integer ELSE p.duration_days END/);assert.match(calls[1].text,/p.amount=\?::numeric/);
});

test('renewal includes catalog plans without duration when membership dates are entered manually',()=>{assert.deepEqual(renewalPlanOptions([{id:1,name:'Manual',amount:800,duration_days:null}]).map(p=>p.id),[1]);});
