import {attendanceEnabled} from './organization-access.mjs';
import {isIP} from 'node:net';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {parseAdminBiometric,prepareAdminBiometricWrite,receiverConfig} from './admin-biometric.mjs';
import {discoverCloudDevices} from './biometric-cloud-discovery.mjs';
import {readerNetworkState,readerConnectionStatus} from './biometric-connection-status.mjs';
import {normalizeDeviceName} from './device-name.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function companyDevicesApi(request,user,sql,{discover=discoverCloudDevices,now=Date.now()}={}){
 if(!attendanceEnabled(user,'biometric'))return Response.json({error:'Biometric attendance is not enabled for your organization.'},{status:403});
 if(!['admin','superadmin'].includes(user.role))return reply({error:'Administrator access required'},403);
 const adminId=Number(new URL(request.url).searchParams.get('adminId')||(user.role==='admin'?user.id:0));
 if(!Number.isSafeInteger(adminId)||adminId<1)return reply({error:'Select a company'},400);
 if(user.role==='admin'&&adminId!==user.id)return reply({error:'Use your own company'},403);
 if(request.method==='POST'&&user.role!=='superadmin')return reply({error:'Only superadmin can add or assign devices'},403);
 try{
  const [company]=await sql`SELECT id,organization_access FROM users WHERE id=${adminId} AND role='admin' AND archived_at IS NULL`;
  if(!company)return reply({error:'Company not found'},404);
  if(request.method==='GET'&&new URL(request.url).searchParams.get('live')==='1'){
   const [owned,contacts]=await Promise.all([sql`SELECT serial FROM biometric_devices WHERE admin_id=${adminId} AND released_at IS NULL`,discover().catch(()=>null)]);
   const bySerial=new Map((contacts||[]).map(row=>[row.serial,row.lastContact]));
   return reply({receiverAvailable:contacts!==null,devices:owned.map(row=>({serial:row.serial,connectionState:contacts===null?'unknown':readerNetworkState(bySerial.get(row.serial),now)}))});
  }
  if(request.method==='GET'){
   const [devices,locations,contacts]=await Promise.all([
    sql`SELECT d.id,d.name,d.serial,d.location_id,COALESCE(NULLIF(d.capabilities->>'deviceIp',''),host(d.ip_address)) AS ip_address,d.enabled,d.token_hash,d.receiver_registered_hash,d.device_contact_at,l.name AS branch FROM biometric_devices d JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id WHERE d.admin_id=${adminId} AND d.released_at IS NULL ORDER BY d.id`,
    sql`SELECT id,name FROM gym_locations WHERE admin_id=${adminId} ORDER BY name`,discover().catch(()=>null)
   ]);
   const bySerial=new Map((contacts||[]).map(row=>[row.serial,row]));
   const display=devices.map(row=>{const {token_hash,receiver_registered_hash,device_contact_at,...publicRow}=row;return {...publicRow,...(bySerial.get(row.serial)?.deviceIp&&!row.ip_address?{ip_address:bySerial.get(row.serial).deviceIp}:{}),detectedIp:bySerial.get(row.serial)?.address||null,connectionStatus:readerConnectionStatus(row),connectionState:contacts===null?'unknown':readerNetworkState(bySerial.get(row.serial)?.lastContact,now)};});
   return reply({devices:user.role==='superadmin'?display:display.map(({id,name,serial,location_id,branch,enabled,connectionStatus,connectionState,ip_address,detectedIp})=>({id,name,serial,location_id,branch,enabled,connectionStatus,connectionState,ip_address,detectedIp})),locations,permissions:{canAdd:user.role==='superadmin',canToggle:true,canAssignBranch:true}});
  }
  if(!['POST','PATCH','DELETE'].includes(request.method))return reply({error:'Method not allowed'},405);
  if(!sameRequestOrigin(request)||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request origin or content type'},403);
  const body=await boundedJson(request,8192);
  if(request.method==='DELETE'){
   if(!Number.isSafeInteger(body.deviceId)||body.deviceId<1||Object.keys(body).some(key=>key!=='deviceId'))return reply({error:'Select an assigned device'},400);
   const rows=await sql`WITH released AS (
    UPDATE biometric_devices SET enabled=FALSE,released_at=now() WHERE id=${body.deviceId} AND admin_id=${adminId} AND released_at IS NULL RETURNING id,serial,token_hash
   ), cancelled AS (
    UPDATE biometric_vault_jobs SET state='complete',completed_at=now(),error_code='DEVICE_RELEASED',lease_hash=NULL,lease_until=NULL
    WHERE (device_id IN(SELECT id FROM released) OR copy_target_device_id IN(SELECT id FROM released)) AND state<>'complete' RETURNING id
   ), remote_cancelled AS (
    UPDATE biometric_remote_jobs SET expires_at=LEAST(expires_at,now()) WHERE device_id IN(SELECT id FROM released) AND return_code IS NULL RETURNING id
   ) SELECT id,serial,token_hash FROM released`;
   if(!rows.length)return reply({error:'Assigned device not found'},404);
   const result=reply({released:true,device:{id:rows[0].id,serial:rows[0].serial}});
   Object.defineProperty(result,'deviceRelease',{value:{serial:rows[0].serial,tokenHash:rows[0].token_hash}});
   return result;
  }
  if(request.method==='PATCH'){
   if(Object.hasOwn(body,'name')){
    const name=normalizeDeviceName(body.name);if(!Number.isSafeInteger(body.deviceId)||body.deviceId<1||!name||Object.keys(body).some(key=>!['deviceId','name'].includes(key)))return reply({error:'Enter a device name up to 100 characters'},400);
    const rows=await sql`UPDATE biometric_devices SET name=${name} WHERE id=${body.deviceId} AND admin_id=${adminId} AND released_at IS NULL RETURNING id,name`;
    return rows.length?reply({saved:true,device:rows[0]}):reply({error:'Assigned device not found'},404);
   }
   if(Object.hasOwn(body,'locationId')){
    const locationId=body.locationId;
    if(!Number.isSafeInteger(body.deviceId)||body.deviceId<1||locationId!==null&&(!Number.isSafeInteger(locationId)||locationId<1)||Object.keys(body).some(key=>!['deviceId','locationId'].includes(key)))return reply({error:'Select a company branch or Unassigned'},400);
    if(locationId!==null&&!attendanceEnabled({...company,role:'admin'},'biometric'))return reply({error:'Enable biometric attendance before assigning a branch'},403);
    const [current]=await sql`SELECT id,serial,location_id,token_hash FROM biometric_devices WHERE id=${body.deviceId} AND admin_id=${adminId} AND released_at IS NULL`;
    if(!current)return reply({error:'Assigned device not found'},404);
    if(locationId!==null&&!(await sql`SELECT id FROM gym_locations WHERE id=${locationId} AND admin_id=${adminId}`).length)return reply({error:'Select a branch belonging to your company'},400);
    const rows=await sql`WITH candidate AS MATERIALIZED (
     SELECT d.id,d.location_id FROM biometric_devices d WHERE d.id=${body.deviceId} AND d.admin_id=${adminId} AND d.released_at IS NULL
     AND (${locationId===null} OR d.location_id=${locationId} OR NOT EXISTS(SELECT 1 FROM biometric_mappings m WHERE m.device_id=d.id))
     AND NOT EXISTS(SELECT 1 FROM biometric_enrollments t WHERE t.device_id=d.id AND t.used_at IS NULL AND t.expires_at>now())
     AND NOT EXISTS(SELECT 1 FROM biometric_vault_jobs j WHERE (j.device_id=d.id OR j.copy_target_device_id=d.id) AND j.state='leased' AND j.lease_until>now())
     AND NOT EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.device_id=d.id AND j.dispatched_at IS NOT NULL AND j.return_code IS NULL AND j.expires_at>now()) FOR UPDATE OF d
    ),updated AS (
     UPDATE biometric_devices d SET location_id=COALESCE(${locationId}::integer,d.location_id),enabled=${locationId!==null} FROM candidate c WHERE d.id=c.id RETURNING d.id,d.location_id,d.enabled,c.location_id AS previous_location
    ),cancelled_remote AS (
     UPDATE biometric_remote_jobs SET expires_at=LEAST(expires_at,now()) WHERE device_id IN(SELECT id FROM updated WHERE NOT enabled OR location_id<>previous_location) AND return_code IS NULL
    ),cancelled_tickets AS (
     UPDATE biometric_enrollments SET expires_at=LEAST(expires_at,now()) WHERE device_id IN(SELECT id FROM updated WHERE NOT enabled OR location_id<>previous_location) AND used_at IS NULL
    ) SELECT id,location_id,enabled FROM updated`;
    if(!rows.length)return reply({error:'Finish active device operations first. A reader with existing registrations must stay on its current branch.'},409);
    const result=reply({saved:true,device:rows[0]});
    if(locationId===null||locationId!==current.location_id)Object.defineProperty(result,'deviceRelease',{value:{serial:current.serial,tokenHash:current.token_hash}});
    return result;
   }
   if(body.enabled===true&&!attendanceEnabled({...company,role:'admin'},'biometric'))return reply({error:'Enable biometric attendance before enabling a reader'},403);
   if(!Number.isSafeInteger(body.deviceId)||body.deviceId<1||typeof body.enabled!=='boolean'||Object.keys(body).some(key=>!['deviceId','enabled'].includes(key)))return reply({error:'Only reader enable or disable changes are allowed'},400);
   const rows=await sql`UPDATE biometric_devices SET enabled=${body.enabled} WHERE id=${body.deviceId} AND admin_id=${adminId} AND released_at IS NULL RETURNING id,enabled`;
   return rows.length?reply({saved:true,device:rows[0]}):reply({error:'Assigned device not found'},404);
  }
  if(!attendanceEnabled({...company,role:'admin'},'biometric'))return reply({error:'Enable biometric attendance before assigning a device'},403);
  const draft=parseAdminBiometric({...body,mode:'new'});
  const ip=typeof body.ipAddress==='string'?body.ipAddress.trim():'';
  if(ip&&!isIP(ip))return reply({error:'Enter a valid device IP address'},400);
  const write=await prepareAdminBiometricWrite(sql,adminId,draft);
  await sql.transaction([write.query,sql`UPDATE biometric_devices SET ip_address=${ip||null}::inet WHERE serial=${draft.serial} AND admin_id=${adminId} AND released_at IS NULL`]);
  return reply({saved:true,config:receiverConfig(request,write.config)},201);
 }catch(error){
  if(error.message==='BIOMETRIC_RESET_CONFIRMATION_REQUIRED')return reply({error:'Clear the old users and fingerprints from this reader and confirm the reset before allocating it again.'},409);
  if(error.code==='23505')return reply({error:'This device is already assigned. Select a different device.'},409);
  if(error.code==='BIOMETRIC_SETUP_INVALID')return reply({error:error.message},400);
  return reply({error:'Unable to save devices. Please retry.'},503);
 }
}
