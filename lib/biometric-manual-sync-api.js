import {attendanceEnabled} from './organization-access.mjs';
import {boundedJson} from './biometric-events.mjs';
import {sameRequestOrigin} from './request-origin.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function manualSyncApi(request,user,sql){
 if(!attendanceEnabled(user,'biometric'))return Response.json({error:'Biometric attendance is not enabled for your organization.'},{status:403});
 if(!['admin','superadmin'].includes(user.role))return reply({error:'Administrator access required'},403);
 const params=new URL(request.url).searchParams,adminId=Number(params.get('adminId')||(user.role==='admin'?user.id:0));
 if(!Number.isSafeInteger(adminId)||adminId<1)return reply({error:'Select a company'},400);
 if(user.role==='admin'&&adminId!==user.id)return reply({error:'Use your own company'},403);
 const tracked=params.has('transferIds')?params.get('transferIds').split(',').map(Number):null;
 if(tracked&&(!tracked.length||tracked.length>25||new Set(tracked).size!==tracked.length||tracked.some(id=>!Number.isSafeInteger(id)||id<1||id>2147483647)))return reply({error:'Invalid sync tracking IDs'},400);
 try{
  const devices=await sql`SELECT d.id,d.name,d.serial,d.location_id,d.enabled,l.name AS branch FROM biometric_devices d JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id JOIN users u ON u.id=d.admin_id WHERE d.admin_id=${adminId} AND d.released_at IS NULL AND u.archived_at IS NULL ORDER BY d.name,d.id`;
  if(request.method==='GET'){
   const sourceId=Number(params.get('source')||0),source=devices.find(device=>device.id===sourceId);
   const people=source&&!tracked?await sql`SELECT m.pin,COALESCE(p.name,u.name) AS name,COALESCE(p.public_id,u.public_id) AS user_id,CASE WHEN m.member_id IS NOT NULL THEN 'Member' ELSE 'Staff' END AS kind
    FROM biometric_mappings m LEFT JOIN members p ON p.id=m.member_id LEFT JOIN users u ON u.id=m.user_id
    WHERE m.device_id=${source.id} AND m.admin_id=${adminId} AND m.location_id=${source.location_id} AND biometric_restore_eligible(CASE WHEN m.member_id IS NOT NULL THEN 'member' ELSE 'staff' END,COALESCE(m.member_id,m.user_id)) ORDER BY name,m.pin`:[];
   const transfers=await sql`SELECT q.id,q.pin,COALESCE(p.name,u.name) AS name,t.serial AS target_serial,t.name AS target_name,
    CASE WHEN t.released_at IS NOT NULL OR q.error_code IN('ACCOUNT_ARCHIVED','DEVICE_RELEASED') OR child.error_code IN('ACCOUNT_ARCHIVED','DEVICE_RELEASED') THEN 'Cancelled' WHEN child.state='complete' AND child.error_code IS NULL THEN 'Copied' WHEN COALESCE(child.error_code,q.error_code) IS NOT NULL THEN 'Retrying' WHEN child.state='leased' THEN 'Copying' WHEN q.state='complete' THEN 'Waiting for destination' ELSE 'Reading source' END AS status
    FROM biometric_vault_jobs q JOIN biometric_devices t ON t.id=q.copy_target_device_id AND t.admin_id=q.admin_id AND t.location_id=q.location_id
    LEFT JOIN biometric_vault_jobs child ON child.copy_source_job_id=q.id LEFT JOIN members p ON q.subject_kind='member' AND p.id=q.subject_id LEFT JOIN users u ON q.subject_kind='staff' AND u.id=q.subject_id
    WHERE q.admin_id=${adminId} AND q.copy_target_device_id IS NOT NULL AND (${tracked===null} OR q.id=ANY(${tracked||[]}::int[])) ORDER BY q.id DESC LIMIT 50`;
   return reply({devices,people,transfers});
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405);
  if(!sameRequestOrigin(request)||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request origin or content type'},403);
  const body=await boundedJson(request,8192),source=devices.find(device=>device.id===body.sourceDeviceId),target=devices.find(device=>device.id===body.targetDeviceId);
  if(!source||!target||source.id===target.id||!source.enabled||!target.enabled||source.location_id!==target.location_id)return reply({error:'Choose different enabled devices assigned to the same branch'},400);
  if(!Array.isArray(body.pins)||!body.pins.length||body.pins.length>25||new Set(body.pins).size!==body.pins.length||body.pins.some(pin=>typeof pin!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(pin)))return reply({error:'Select between 1 and 25 users'},400);
  const mappings=await sql`SELECT m.pin,m.member_id,m.user_id FROM biometric_mappings m WHERE m.device_id=${source.id} AND m.admin_id=${adminId} AND m.location_id=${source.location_id} AND m.pin=ANY(${body.pins}::text[]) AND biometric_restore_eligible(CASE WHEN m.member_id IS NOT NULL THEN 'member' ELSE 'staff' END,COALESCE(m.member_id,m.user_id))`;
  if(mappings.length!==body.pins.length)return reply({error:'One or more selected users are inactive or not linked to the source device'},409);
  const queued=await sql.transaction(mappings.map(mapping=>sql`INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation,copy_target_device_id)
   SELECT d.id,${mapping.pin},d.admin_id,d.location_id,${mapping.member_id?'member':'staff'},${mapping.member_id||mapping.user_id},'backup',t.id FROM biometric_devices d JOIN biometric_devices t ON t.id=${target.id} AND t.admin_id=d.admin_id AND t.location_id=d.location_id AND t.enabled
   WHERE d.id=${source.id} AND d.admin_id=${adminId} AND d.enabled AND biometric_restore_eligible(${mapping.member_id?'member':'staff'},${mapping.member_id||mapping.user_id})
   ON CONFLICT(device_id,pin,copy_target_device_id) WHERE copy_target_device_id IS NOT NULL AND state<>'complete' DO UPDATE SET pin=biometric_vault_jobs.pin RETURNING id`));
  const count=queued.flat().length;
  return count?reply({queued:count,transferIds:queued.flat().map(row=>row.id)},202):reply({error:'Selected account or device access changed. Refresh and try again.'},409);
 }catch(error){if(error.code==='23505')return reply({error:'A selected user is already linked under another device ID'},409);return reply({error:'Manual device sync unavailable. Please retry.'},503);}
}
