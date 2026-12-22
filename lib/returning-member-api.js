import {gymWorkspaceScope} from './gym-workspace-scope.mjs';
import {loginPhone} from './phone-auth.mjs';
import {canUseFeature} from './organization-access.mjs';
export async function returningMemberApi(request,user,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 const scope=gymWorkspaceScope(user);
 if(!scope||!canUseFeature(user,'members'))return reply({error:'Member management access required'},403);
 if(!['POST','PATCH'].includes(request.method))return reply({error:'Method not allowed'},405);
 let body;try{body=await request.json();}catch{return reply({error:'Invalid request'},400);}
 const phone=loginPhone(body?.phone,body?.country);if(!phone)return reply({error:'Enter a valid mobile number'},400);
 if(request.method==='POST'){
  const matches=await sql`SELECT m.id,m.name,m.public_id AS "memberId",m.phone,m.location_id AS "locationId",l.name AS "locationName",m.archived_at IS NOT NULL AS archived,(m.valid_to IS NULL OR m.valid_to<(now() AT TIME ZONE 'Asia/Kolkata')::date) AS "requiresRenewal",
   EXISTS(SELECT 1 FROM biometric_mappings mapping JOIN biometric_devices d ON d.id=mapping.device_id AND d.admin_id=m.admin_id AND d.location_id=m.location_id WHERE mapping.member_id=m.id AND mapping.admin_id=m.admin_id AND mapping.location_id=m.location_id) AS "fingerprintRegistered",EXISTS(SELECT 1 FROM biometric_template_backups b WHERE b.subject_kind='member' AND b.subject_id=m.id AND b.admin_id=m.admin_id AND b.fingerprint_count>0) AS "fingerprintBackedUp"
   FROM members m LEFT JOIN gym_locations l ON l.id=m.location_id AND l.admin_id=m.admin_id
   WHERE m.admin_id=${scope.gymId} AND m.phone=${phone} AND (${scope.locationId===null} OR m.location_id=${scope.locationId}) ORDER BY m.archived_at NULLS FIRST,m.id DESC LIMIT 20`;
  return reply({matches});
 }
 if(!Number.isSafeInteger(body.id)||body.id<1)return reply({error:'Select an existing member'},400);
 const [target]=await sql`SELECT m.id,m.name,m.public_id AS "memberId",m.phone,m.plan_id,m.plan,to_char(m.valid_from,'YYYY-MM-DD') AS valid_from,to_char(m.valid_to,'YYYY-MM-DD') AS valid_to,m.archived_at IS NOT NULL AS archived,(m.valid_to IS NULL OR m.valid_to<(now() AT TIME ZONE 'Asia/Kolkata')::date) AS "requiresRenewal" FROM members m WHERE m.id=${body.id} AND m.admin_id=${scope.gymId} AND m.phone=${phone} AND (${scope.locationId===null} OR m.location_id=${scope.locationId})`;
 if(!target)return reply({error:'Member is no longer available. Check the mobile number again.'},409);
 if(target.requiresRenewal){
  if(!canUseFeature(user,'payments'))return reply({error:'Payment access is required to renew this expired membership.'},403);
  return reply({...target,renewalRequired:true,restoreAfterPayment:target.archived});
 }
 if(!target.archived){
  await sql`INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation)
   SELECT x.device_id,x.pin,x.admin_id,x.location_id,'member',x.member_id,'restore' FROM biometric_mappings x JOIN biometric_devices d ON d.id=x.device_id AND d.admin_id=x.admin_id AND d.location_id=x.location_id
   WHERE x.member_id=${target.id} AND NOT x.manual_copy AND x.admin_id=${scope.gymId} AND (${scope.locationId===null} OR x.location_id=${scope.locationId}) AND d.enabled AND biometric_restore_eligible('member',x.member_id)
   AND EXISTS(SELECT 1 FROM biometric_template_backups b WHERE b.device_id=x.device_id AND b.pin=x.pin AND b.subject_kind='member' AND b.subject_id=x.member_id AND b.fingerprint_count>0)
   AND NOT EXISTS(SELECT 1 FROM biometric_vault_jobs latest WHERE latest.device_id=x.device_id AND latest.pin=x.pin AND latest.operation='restore' AND latest.state<>'complete' AND latest.id=(SELECT max(id) FROM biometric_vault_jobs WHERE device_id=x.device_id AND pin=x.pin))`;
  return reply(target);
 }
 const [restored]=await sql`WITH restored AS (
  UPDATE members SET archived_at=NULL,status='Active' WHERE id=${body.id} AND admin_id=${scope.gymId} AND phone=${phone} AND archived_at IS NOT NULL
  AND (${scope.locationId===null} OR location_id=${scope.locationId}) AND valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date RETURNING id,public_id
 ), closed_lead AS (UPDATE gym_leads SET activated_at=now() WHERE member_id IN(SELECT id FROM restored) AND admin_id=${scope.gymId} AND activated_at IS NULL)
 SELECT id,public_id AS "memberId" FROM restored`;
 return restored?reply(restored):reply({error:'Member changed or is no longer available. Check the mobile number again.'},409);
}
