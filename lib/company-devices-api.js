import {isIP} from 'node:net';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {parseAdminBiometric,prepareAdminBiometricWrite,receiverConfig} from './admin-biometric.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function companyDevicesApi(request,user,sql){
 if(!['admin','superadmin'].includes(user.role))return reply({error:'Administrator access required'},403);
 const adminId=Number(new URL(request.url).searchParams.get('adminId')||(user.role==='admin'?user.id:0));
 if(!Number.isSafeInteger(adminId)||adminId<1)return reply({error:'Select a company'},400);
 if(user.role==='admin'&&adminId!==user.id)return reply({error:'Use your own company'},403);
 try{
  const [company]=await sql`SELECT id FROM users WHERE id=${adminId} AND role='admin' AND archived_at IS NULL`;
  if(!company)return reply({error:'Company not found'},404);
  if(request.method==='GET'){
   const [devices,locations]=await Promise.all([
    sql`SELECT d.id,d.name,d.serial,host(d.ip_address) AS ip_address,d.enabled,l.name AS branch FROM biometric_devices d JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id WHERE d.admin_id=${adminId} ORDER BY d.id`,
    sql`SELECT id,name FROM gym_locations WHERE admin_id=${adminId} ORDER BY name`
   ]);
   return reply({devices,locations});
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405);
  if(!sameRequestOrigin(request)||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request origin or content type'},403);
  const body=await boundedJson(request,8192);
  const draft=parseAdminBiometric({...body,mode:'new'});
  const ip=typeof body.ipAddress==='string'?body.ipAddress.trim():'';
  if(ip&&!isIP(ip))return reply({error:'Enter a valid device IP address'},400);
  const write=await prepareAdminBiometricWrite(sql,adminId,draft);
  await sql.transaction([write.query,sql`UPDATE biometric_devices SET ip_address=${ip||null}::inet WHERE serial=${draft.serial} AND admin_id=${adminId}`]);
  return reply({saved:true,config:receiverConfig(request,write.config)},201);
 }catch(error){
  if(error.code==='23505')return reply({error:'This device is already assigned. Select a different device.'},409);
  if(error.code==='BIOMETRIC_SETUP_INVALID')return reply({error:error.message},400);
  return reply({error:'Unable to save devices. Please retry.'},503);
 }
}
