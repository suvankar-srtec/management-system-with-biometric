import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultOrganizationAccess,normalizeOrganizationAccess,attendanceEnabled,canUseFeature,organizationActionError} from '../lib/organization-access.mjs';
import {biometricEnrollmentApi} from '../lib/biometric-enrollment-api.js';
import {manualSyncApi} from '../lib/biometric-manual-sync-api.js';
import {companyDevicesApi} from '../lib/company-devices-api.js';
import {deviceInfoApi} from '../lib/device-info-api.js';

const user=(qr,biometric,role='admin')=>({id:8,role,organizationAccess:{...defaultOrganizationAccess(),attendance:{qr,biometric}}});
test('QR and biometric allocations are independent and survive serialization',()=>{
 for(const qr of [false,true])for(const biometric of [false,true]){
  const account=user(qr,biometric);
  assert.deepEqual(normalizeOrganizationAccess(JSON.stringify(account.organizationAccess)).attendance,{qr,biometric});
  assert.equal(canUseFeature(account,'scanner'),qr);
  assert.equal(canUseFeature(account,'biometric'),biometric);
  assert.equal(canUseFeature(account,'members'),true);
  assert.equal(canUseFeature(account,'attendance'),true);
 }
});
test('company QR switch overrides individual role permissions and every QR API',()=>{
 for(const role of ['admin','manager','supervisor','member']){
  const account=user(false,true,role);
  assert.equal(canUseFeature(account,'qr'),false);
  for(const action of ['gate-pass','gate-pass-scan','member-pass','staff-pass','trainer-member-pass'])assert.equal(organizationActionError(account,action)?.status,403);
 }
});
test('legacy companies retain both methods while malformed policies fail closed',()=>{
 for(const organizationAccess of [undefined,defaultOrganizationAccess()])for(const method of ['qr','biometric'])assert.equal(attendanceEnabled({role:'admin',organizationAccess},method),true);
 assert.equal(attendanceEnabled({role:'admin',organizationAccess:{version:99}},'biometric'),false);
 assert.throws(()=>normalizeOrganizationAccess({...defaultOrganizationAccess(),attendance:{qr:'false',biometric:true}}));
 assert.equal(attendanceEnabled(user(false,false,'superadmin'),'biometric'),true);
});
test('unallocated biometric APIs reject requests before querying or mutating data',async()=>{
 const sql=()=>{throw Error('Must not query');};
 for(const handler of [biometricEnrollmentApi,manualSyncApi,companyDevicesApi,deviceInfoApi]){
  const response=await handler(new Request('https://app.test/api/test'),user(true,false),sql);
  assert.equal(response.status,403,handler.name);
 }
});

test('superadmin cannot allocate a new reader to a QR-only company',async()=>{
 let reads=0;
 const sql=async()=>{reads++;return [{id:8,organization_access:user(true,false).organizationAccess}];};
 const request=new Request('https://app.test/api/company-devices?adminId=8',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify({name:'Reader',serial:'TEST',enabled:true,locationId:3})});
 assert.equal((await companyDevicesApi(request,{id:1,role:'superadmin'},sql)).status,403);
 assert.equal(reads,1);
});
