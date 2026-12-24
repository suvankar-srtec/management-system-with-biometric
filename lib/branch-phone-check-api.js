import {loginPhone} from './phone-auth.mjs';
import {normalizeLocationName,DEFAULT_BRANCH_NAME} from './gym-locations.mjs';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {canUseFeature} from './organization-access.mjs';
export async function branchPhoneCheckApi(request,user,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!['admin','manager','superadmin'].includes(user.role)||!canUseFeature(user,'members')&&!canUseFeature(user,'employees')&&!canUseFeature(user,'managers'))return reply({error:'Account creation access required'},403);
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 if(!sameRequestOrigin(request))return reply({error:'Invalid request origin'},403);
 const body=await boundedJson(request,4096),phone=loginPhone(body.phone,body.country),gym=user.role==='superadmin'?Number(body.adminId):user.role==='admin'?user.id:user.created_by;
 if(!phone||!Number.isSafeInteger(gym)||gym<1)return reply({error:'Select a company and enter a valid mobile number'},400);
 const fixed=user.role==='manager'?user.location_id:null,locationId=fixed||Number(body.locationId)||null,locationName=normalizeLocationName(body.locationName||DEFAULT_BRANCH_NAME);
 if(user.role==='manager'&&!fixed||fixed&&body.locationId&&Number(body.locationId)!==fixed)return reply({error:'Use your assigned branch'},403);
 const [result]=await sql`WITH branch AS (SELECT id FROM gym_locations WHERE admin_id=${gym} AND (${!!locationId} AND id=${locationId} OR ${!locationId} AND lower(name)=lower(${locationName})) LIMIT 1)
  SELECT EXISTS(SELECT 1 FROM members m JOIN branch b ON b.id=m.location_id WHERE m.admin_id=${gym} AND m.phone=${phone} AND m.archived_at IS NULL)
  OR EXISTS(SELECT 1 FROM users u WHERE u.phone=${phone} AND u.archived_at IS NULL AND (u.created_by=${gym} AND u.location_id IN(SELECT id FROM branch) AND u.role IN ('manager','supervisor') OR u.role='admin' AND u.id=${gym} AND (SELECT id FROM branch)=(SELECT id FROM gym_locations WHERE admin_id=${gym} ORDER BY (lower(name)='default branch') DESC,id LIMIT 1))) AS duplicate`;
 return reply({duplicate:result?.duplicate===true});
}
