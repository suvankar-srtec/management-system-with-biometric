import {attendanceEnabled} from './organization-access.mjs';
import {isIP} from 'node:net';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {parseAdminBiometric,prepareAdminBiometricWrite,receiverConfig} from './admin-biometric.mjs';
import {readerConnectionStatus} from './biometric-connection-status.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function companyDevicesApi(request,user,sql){
 if(!attendanceEnabled(user,'biometric'))return Response.json({error:'Biometric attendance is not enabled for your organization.'},{status:403});
 if(!['admin','superadmin'].includes(user.role))return reply({error:'Administrator access required'},403);
 const adminId=Number(new URL(request.url).searchParams.get('adminId')||(user.role==='admin'?user.id:0));
 if(!Number.isSafeInteger(adminId)||adminId<1)return reply({error:'Select a company'},400);
 if(user.role==='admin'&&adminId!==user.id)return reply({error:'Use your own company'},403);
 if(request.method==='POST'&&user.role!=='superadmin')return reply({error:'Only superadmin can add or assign devices'},403);
 try{
  const [company]=await sql`SELECT id,organization_access FROM users WHERE id=${adminId} AND role='admin' AND archived_at IS NULL`;
  if(!company)return reply({error:'Company not found'},404);
  if(request.method==='GET'){
   const [devices,locations]=await Promise.all([
    sql`SELECT d.id,d.name,d.serial,host(d.ip_address) AS ip_address,d.enabled,d.token_hash,d.receiver_registered_hash,d.device_contact_at,l.name AS branch FROM biometric_devices d JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id WHERE d.admin_id=${adminId} AND d.released_at IS NULL ORDER BY d.id`,
    sql`SELECT id,name FROM gym_locations WHERE admin_id=${adminId} ORDER BY name`
   ]);
   const display=devices.map(row=>{const {token_hash,receiver_registered_hash,device_contact_at,...publicRow}=row;return {...publicRow,connectionStatus:readerConnectionStatus(row)};});
   return reply({devices:user.role==='superadmin'?display:display.map(({id,name,serial,branch,enabled,connectionStatus})=>({id,name,serial,branch,enabled,connectionStatus})),locations,permissions:{canAdd:user.role==='superadmin',canToggle:true}});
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
