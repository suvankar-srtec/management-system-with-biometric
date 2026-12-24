import {attendanceEnabled} from './organization-access.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {sealReceiverConfig} from './biometric-receiver-config.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const positive=value=>Number.isInteger(Number(value))&&Number(value)>0&&Number(value)<2147483648;

export async function biometricAdminApi(request,user,sql){
 try{
  if(user.role!=='superadmin')return reply({error:'Only superadmin can configure biometric devices'},403);
  const owner=user.role==='superadmin';
  if(request.method==='GET'){
   const params=new URL(request.url).searchParams,id=Number(params.get('device')||0),search=(params.get('search')||'').slice(0,80);
   const requestedAdminText=params.get('adminId'),requestedAdmin=Number(requestedAdminText||0);
   if(requestedAdminText&&!positive(requestedAdmin))return reply({error:'Select a valid company'},400);
   if(requestedAdmin&&!owner&&requestedAdmin!==user.id)return reply({error:'Use your own company'},403);
   const [organizations,locations,devices]=await Promise.all([
    sql`SELECT id,public_id,name,gym_name FROM users WHERE role='admin' AND archived_at IS NULL AND (${owner} OR id=${user.id}) AND (${!requestedAdmin} OR id=${requestedAdmin}) ORDER BY name`,
    sql`SELECT l.id,l.name,l.admin_id FROM gym_locations l JOIN users u ON u.id=l.admin_id WHERE u.archived_at IS NULL AND (${owner} OR l.admin_id=${user.id}) AND (${!requestedAdmin} OR l.admin_id=${requestedAdmin}) ORDER BY l.name`,
    sql`SELECT id,serial,name,admin_id,location_id,enabled,last_seen_at FROM biometric_devices WHERE (${owner} OR admin_id=${user.id}) AND (${!requestedAdmin} OR admin_id=${requestedAdmin}) AND released_at IS NULL ORDER BY id`
   ]);
   const device=devices.find(d=>d.id===id);
   if(!device)return reply({organizations,locations,devices,events:[],mappings:[],people:[],permissions:{canManageDevices:true}});
   const [events,mappings,people]=await Promise.all([
    sql`SELECT id,pin,to_char(device_time,'YYYY-MM-DD HH24:MI:SS') AS device_time,result,received_at,member_id,user_id FROM biometric_events WHERE device_id=${device.id} AND admin_id=${device.admin_id} ORDER BY id DESC LIMIT 100`,
    sql`SELECT b.pin,b.member_id,b.user_id,COALESCE(m.name,u.name) AS name,COALESCE(m.public_id,u.public_id) AS public_id,CASE WHEN q.acknowledged_at IS NULL THEN 'pending' WHEN q.return_code=0 THEN 'synced' ELSE 'failed' END AS name_sync_status,q.return_code AS name_sync_code,(SELECT j.operation||':'||j.state||CASE WHEN j.error_code IS NULL THEN '' ELSE ':'||j.error_code END FROM biometric_vault_jobs j WHERE j.device_id=b.device_id AND j.pin=b.pin ORDER BY j.id DESC LIMIT 1) AS fingerprint_sync_status FROM biometric_mappings b LEFT JOIN members m ON m.id=b.member_id LEFT JOIN users u ON u.id=b.user_id LEFT JOIN biometric_name_updates q ON q.device_id=b.device_id AND q.pin=b.pin WHERE b.device_id=${device.id} AND b.admin_id=${device.admin_id} ORDER BY b.pin`,
    sql`SELECT id,public_id,name,'member' AS kind,'Member' AS role_name FROM members WHERE admin_id=${device.admin_id} AND location_id=${device.location_id} AND archived_at IS NULL AND (name ILIKE ${'%'+search+'%'} OR public_id ILIKE ${'%'+search+'%'})
     UNION ALL SELECT u.id,u.public_id,u.name,'staff' AS kind,CASE WHEN u.role='admin' THEN 'Company admin' ELSE COALESCE(er.name,initcap(u.role)) END AS role_name
     FROM users u LEFT JOIN employee_roles er ON er.id=u.employee_role_id AND er.admin_id=${device.admin_id}
     WHERE u.archived_at IS NULL AND (
      u.role='admin' AND u.id=${device.admin_id} AND (u.location_id IS NULL OR u.location_id=${device.location_id})
      OR u.role IN ('manager','supervisor') AND u.created_by=${device.admin_id} AND u.location_id=${device.location_id}
     ) AND (u.name ILIKE ${'%'+search+'%'} OR u.public_id ILIKE ${'%'+search+'%'}) ORDER BY name LIMIT 100`
   ]);
   return reply({organizations,locations,devices,events,mappings,people,permissions:{canManageDevices:true}});
  }
  if(!sameRequestOrigin(request)||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request origin or content type'},403);
  const body=await boundedJson(request,8192);
  if(body.action==='create'){
   const [company]=await sql`SELECT organization_access FROM users WHERE id=${Number(body.adminId)||0} AND role='admin' AND archived_at IS NULL`;
   if(!company||!attendanceEnabled({...company,role:'admin'},'biometric'))return reply({error:'Enable biometric attendance before assigning a device'},403);
   if(!positive(body.adminId)||!positive(body.locationId)||!owner&&Number(body.adminId)!==user.id)return reply({error:'Select your organization and branch'},400);
   if(typeof body.serial!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(body.serial)||typeof body.name!=='string'||!body.name.trim()||body.name.length>100)return reply({error:'Enter a device name and valid serial'},400);
   const token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
   const sealed=sealReceiverConfig(body.serial,token);
   const [device]=await sql`INSERT INTO biometric_devices(serial,name,admin_id,location_id,token_hash,reset_confirmed,receiver_config_ciphertext,remote_enrollment_enabled)
    SELECT ${body.serial},${body.name.trim()},u.id,l.id,${hash},${body.resetConfirmed===true},${sealed},TRUE FROM users u JOIN gym_locations l ON l.admin_id=u.id WHERE u.id=${Number(body.adminId)} AND l.id=${Number(body.locationId)} AND u.role='admin' AND u.archived_at IS NULL RETURNING id,serial`;
   if(!device)return reply({error:'Organization or branch not found'},404);
   return reply({device,config:{url:new URL('/api/biometric-sync',request.url).href,serial:device.serial,token}},201);
  }
  if(!positive(body.deviceId))return reply({error:'Select a device'},400);
  const [device]=await sql`SELECT id,serial,admin_id,location_id FROM biometric_devices WHERE id=${Number(body.deviceId)} AND (${owner} OR admin_id=${user.id}) AND released_at IS NULL`;
  if(!device)return reply({error:'Device not found'},404);
  if(body.action==='rotate'){
   const token=randomBytes(32).toString('hex');
   await sql`UPDATE biometric_devices SET token_hash=${createHash('sha256').update(token).digest('hex')},receiver_config_ciphertext=${sealReceiverConfig(device.serial,token)},receiver_registered_hash=NULL,receiver_registered_at=NULL,device_contact_at=NULL WHERE id=${device.id} AND released_at IS NULL`;
   return reply({config:{url:new URL('/api/biometric-sync',request.url).href,serial:device.serial,token}});
  }
  if(body.action==='enable'&&typeof body.enabled==='boolean'){
   await sql`UPDATE biometric_devices SET enabled=${body.enabled} WHERE id=${device.id}`;return reply({saved:true});
  }
  if(body.action==='map'){
   if(typeof body.pin!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(body.pin)||!positive(body.personId)||!['member','staff'].includes(body.kind))return reply({error:'Select a device User ID and member or staff account'},400);
   const [mapping]=await sql`INSERT INTO biometric_mappings(device_id,pin,admin_id,location_id,member_id,user_id)
    SELECT ${device.id},${body.pin},${device.admin_id},${device.location_id},CASE WHEN ${body.kind}='member' THEN id ELSE NULL END,CASE WHEN ${body.kind}='staff' THEN id ELSE NULL END FROM (
     SELECT id FROM members WHERE ${body.kind}='member' AND id=${Number(body.personId)} AND admin_id=${device.admin_id} AND location_id=${device.location_id} AND archived_at IS NULL
     UNION ALL SELECT id FROM users WHERE ${body.kind}='staff' AND id=${Number(body.personId)} AND archived_at IS NULL AND (
      role='admin' AND id=${device.admin_id} AND (location_id IS NULL OR location_id=${device.location_id})
      OR role IN ('manager','supervisor') AND created_by=${device.admin_id} AND location_id=${device.location_id}
     )
    ) p RETURNING pin`;
   if(!mapping)return reply({error:'Account not found in device organization and branch'},404);
   // The mapping is immutable: a device ID cannot silently change historical identity.
  }else if(body.action!=='reprocess')return reply({error:'Unsupported action'},400);
  const rows=await sql`SELECT process_biometric_event(id) AS result FROM (SELECT id FROM biometric_events WHERE device_id=${device.id} AND admin_id=${device.admin_id} AND processed_at IS NULL ORDER BY id LIMIT 1000) pending`;
  return reply({saved:true,reprocessed:rows.length});
 }catch(error){
  if(error.message==='BIOMETRIC_RESET_CONFIRMATION_REQUIRED')return reply({error:'Clear the reader and confirm its reset before allocating it again.'},409);
  if(error.code==='23505')return reply({error:'This serial, device User ID or account is already registered'},409);
  if(error instanceof SyntaxError||error.message==='Request too large')return reply({error:'Invalid request body'},400);
  console.error('Biometric management failed',{code:error.code||'REQUEST_FAILED'});
  return reply({error:error.code==='42P01'?'Run the biometric database migration first':'Biometric setup unavailable'},503);
 }
}
