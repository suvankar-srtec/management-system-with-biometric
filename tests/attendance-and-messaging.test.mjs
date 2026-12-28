import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultOrganizationAccess,normalizeOrganizationAccess,canUseFeature,organizationActionError} from '../lib/organization-access.mjs';
import {todayAttendanceReadApi} from '../lib/today-attendance-read-api.js';
import {adminRecentActivity} from '../lib/admin-recent-activity.js';
import {sendPaymentPass} from '../lib/payment-whatsapp.mjs';
import {gatePassApi} from '../lib/gate-pass-api.js';
test('WhatsApp grants are independent per role and preserve other module permissions',()=>{
 const p=defaultOrganizationAccess();assert.equal(canUseFeature({role:'admin',organizationAccess:p},'whatsapp'),false);
 p.roles.admin.features.push('whatsapp');const normalized=normalizeOrganizationAccess(p);
 assert.equal(organizationActionError({role:'admin',organizationAccess:normalized},'whatsapp-gate-pass'),null);
 assert.equal(organizationActionError({role:'manager',organizationAccess:normalized},'credentials')?.code,'FEATURE_DISABLED');
 assert.equal(organizationActionError({role:'admin',organizationAccess:normalized},'members'),null);
});
test('attendance detail includes stored in and out times without inventing an out time',async()=>{
 const request=new Request('https://app.test/api/today-attendance?status=Present');request.cookies={get:()=>({value:'session'})};
 const identity={id:17,role:'admin',password_ready:true,account_enabled:true,subscription_active:true},firstIn='2026-12-24T03:30:00Z';
 const response=await todayAttendanceReadApi(request,async parts=>{const query=parts.join('?');assert.match(query,/a.first_in_at AS first_in/);assert.match(query,/'firstIn',first_in,'lastOut',last_out/);return [{identity,present:1,absent:0,members:[{id:1,firstIn,lastOut:null}]}];});
 assert.deepEqual((await response.json()).members,[{id:1,firstIn,lastOut:null}]);
});
test('recent scans combine QR and biometric history with isolated IDs and assigned scope',async()=>{
 const rows=[{id:'biometric-8',source:'Biometric',result:'Accepted',scannedAt:'2026-12-24T03:30:00Z'},{id:'qr-8',source:'QR',result:'Accepted',scannedAt:'2026-12-24T03:29:00Z'}];
 const response=await adminRecentActivity(new Request('https://app.test'),{role:'manager',id:3,created_by:8,location_id:4},async(parts,...values)=>{const query=parts.join('?');if(query.includes('gym_scan_events')){assert.match(query,/UNION ALL/);assert.match(query,/FROM biometric_events/);assert.match(query,/AT TIME ZONE 'Asia\/Kolkata'/);assert.match(query,/s.admin_id=e.admin_id/);assert.match(query,/e.location_id=s.location_id/);assert.deepEqual(values,[8,false,4,3]);assert.match(query,/r.user_id=/);return rows;}return [];});assert.deepEqual((await response.json()).scans,rows);
});
test('disabled messaging blocks direct sends and automatic payment messages but preserves registration email',async()=>{
 const user={id:8,role:'admin',organizationAccess:defaultOrganizationAccess()};
 const sql=()=>{throw Error('Must not read or send');};
 assert.equal((await gatePassApi('whatsapp-gate-pass',new Request('https://app.test',{method:'POST'}),user,sql)).status,403);
 assert.equal(await sendPaymentPass(sql,user,{paymentId:45},sql),false);
 let emailOnly=false;await sendPaymentPass(async()=>[{id:45,member_id:9}],user,{memberId:9},async(action,request,actor,db,options)=>{emailOnly=options.emailOnly;return Response.json({email:{accepted:true}});});assert.equal(emailOnly,true);
});
