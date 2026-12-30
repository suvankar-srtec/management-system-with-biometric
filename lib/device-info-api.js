import {attendanceEnabled} from './organization-access.mjs';
import {releasedDevicePool} from './device-allocation-pool.mjs';
import {readerConnectionStatus,readerNetworkState} from './biometric-connection-status.mjs';
import {discoverCloudDevices,renameCloudDevice} from './biometric-cloud-discovery.mjs';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {normalizeDeviceName} from './device-name.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function deviceInfoApi(request,user,sql,{discover=discoverCloudDevices,rename=renameCloudDevice,now=Date.now()}={}){
 if(!attendanceEnabled(user,'biometric'))return Response.json({error:'Biometric attendance is not enabled for your organization.'},{status:403});
 if(!['superadmin','admin'].includes(user.role))return reply({error:'Administrator access required'},403);
 if(request.method==='PATCH'){
  if(user.role!=='superadmin')return reply({error:'Superadmin access required'},403);
  if(!sameRequestOrigin(request)||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request'},403);
  try{const body=await boundedJson(request,4096),name=normalizeDeviceName(body.name);if(!name||!/^[A-Za-z0-9_-]{1,64}$/.test(body.serial||'')||Object.keys(body).some(key=>!['serial','name'].includes(key)))return reply({error:'Enter a device name up to 100 characters'},400);
   const rows=await sql`UPDATE biometric_devices SET name=${name} WHERE id=(SELECT id FROM biometric_devices WHERE serial=${body.serial} ORDER BY id DESC LIMIT 1) RETURNING serial,name`;
   if(rows.length)return reply({saved:true,name});
   return await rename(body.serial,name)?reply({saved:true,name}):reply({error:'Detected device not found'},404);
  }catch{return reply({error:'Unable to save the device name. Please retry.'},503);}
 }
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 if(new URL(request.url).searchParams.get('live')==='1'){
  if(user.role!=='superadmin')return reply({error:'Superadmin access required'},403);
  const contacts=await discover().catch(()=>null);
  return reply({receiverAvailable:contacts!==null,devices:(contacts||[]).map(({serial,lastContact,deviceIp,address})=>({serial,lastContact,...(deviceIp?{deviceIp}:{}),...(address?{detectedIp:address}:{}),connectionState:readerNetworkState(lastContact,now)}))});
 }
 const rows=await sql`SELECT d.id,d.admin_id,d.name,d.serial,COALESCE(NULLIF(d.capabilities->>'deviceIp',''),host(d.ip_address)) AS ip_address,d.enabled,d.last_seen_at,d.token_hash,d.receiver_registered_hash,d.device_contact_at,
  COALESCE(NULLIF(u.gym_name,''),u.name) AS company,l.name AS branch
  FROM biometric_devices d JOIN users u ON u.id=d.admin_id JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id
  WHERE u.archived_at IS NULL AND d.released_at IS NULL AND (${user.role==='superadmin'} OR d.admin_id=${user.id}) ORDER BY company,branch,d.name,d.id`;
 const devices=rows.map(row=>{const {token_hash,receiver_registered_hash,device_contact_at,...publicRow}=row;return {...publicRow,connectionStatus:user.role==='superadmin'&&readerConnectionStatus(row)==='Waiting for device'?'Offline':readerConnectionStatus(row)};});
 if(user.role!=='superadmin')return reply({devices:devices.map(({id,name,serial,branch,enabled,connectionStatus,ip_address})=>({id,name,serial,branch,enabled,connectionStatus,ip_address}))});
 const [contacts,released,admins]=await Promise.all([discover().catch(()=>null),releasedDevicePool(sql),sql`SELECT id,name,public_id,gym_name,COALESCE((organization_access->'attendance'->>'biometric')::boolean,TRUE) AS biometric_enabled FROM users WHERE role='admin' AND archived_at IS NULL ORDER BY gym_name,name,id`]);
 const contactsBySerial=new Map((contacts||[]).map(row=>[row.serial,row])),assigned=new Set(devices.map(row=>row.serial)),available=new Map();
 const savedContactBySerial=new Map(rows.map(row=>[row.serial,row.device_contact_at]));
 const networkState=serial=>contacts===null?'unknown':readerNetworkState(contactsBySerial.get(serial)?.lastContact||savedContactBySerial.get(serial),now);
 for(const row of contacts||[])if(!assigned.has(row.serial))available.set(row.serial,{serial:row.serial,name:row.name||row.serial,lastContact:row.lastContact,...(row.deviceIp?{deviceIp:row.deviceIp}:{}),requiresReset:false});
 for(const row of released)if(!assigned.has(row.serial))available.set(row.serial,{...available.get(row.serial),...row,requiresReset:true});
 const availableDevices=[...available.values()].map(row=>({...row,connectionState:networkState(row.serial),detectedIp:contactsBySerial.get(row.serial)?.address||null,connectionStatus:networkState(row.serial)==='connected'?'Connected':networkState(row.serial)==='unknown'?'Status unavailable':'Offline'}));
 return reply({devices:devices.map(row=>({...row,...(contactsBySerial.get(row.serial)?.deviceIp?{deviceIp:contactsBySerial.get(row.serial).deviceIp}:{}),connectionState:networkState(row.serial),detectedIp:contactsBySerial.get(row.serial)?.address||null})),availableDevices,receiverAvailable:contacts!==null,admins:admins.map(row=>({id:row.id,name:row.name,company:row.gym_name||row.name,userId:row.public_id,biometricEnabled:row.biometric_enabled!==false}))});
}
