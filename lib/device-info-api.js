import {attendanceEnabled} from './organization-access.mjs';
import {releasedDevicePool} from './device-allocation-pool.mjs';
import {readerConnectionStatus} from './biometric-connection-status.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function deviceInfoApi(request,user,sql){
 if(!attendanceEnabled(user,'biometric'))return Response.json({error:'Biometric attendance is not enabled for your organization.'},{status:403});
 if(!['superadmin','admin'].includes(user.role))return reply({error:'Administrator access required'},403);
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 const rows=await sql`SELECT d.id,d.admin_id,d.name,d.serial,host(d.ip_address) AS ip_address,d.enabled,d.last_seen_at,d.token_hash,d.receiver_registered_hash,d.device_contact_at,
  COALESCE(NULLIF(u.gym_name,''),u.name) AS company,l.name AS branch
  FROM biometric_devices d JOIN users u ON u.id=d.admin_id JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id
  WHERE u.archived_at IS NULL AND d.released_at IS NULL AND (${user.role==='superadmin'} OR d.admin_id=${user.id}) ORDER BY company,branch,d.name,d.id`;
 const devices=rows.map(row=>{const {token_hash,receiver_registered_hash,device_contact_at,...publicRow}=row;return {...publicRow,connectionStatus:readerConnectionStatus(row)};});
 return reply(user.role==='superadmin'?{devices,availableDevices:await releasedDevicePool(sql)}:{devices:devices.map(({id,name,serial,branch,enabled,connectionStatus})=>({id,name,serial,branch,enabled,connectionStatus}))});
}
