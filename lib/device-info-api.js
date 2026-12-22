import {releasedDevicePool} from './device-allocation-pool.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function deviceInfoApi(request,user,sql){
 if(!['superadmin','admin'].includes(user.role))return reply({error:'Administrator access required'},403);
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 const devices=await sql`SELECT d.id,d.admin_id,d.name,d.serial,host(d.ip_address) AS ip_address,d.enabled,d.last_seen_at,
  COALESCE(NULLIF(u.gym_name,''),u.name) AS company,l.name AS branch
  FROM biometric_devices d JOIN users u ON u.id=d.admin_id JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id
  WHERE u.archived_at IS NULL AND d.released_at IS NULL AND (${user.role==='superadmin'} OR d.admin_id=${user.id}) ORDER BY company,branch,d.name,d.id`;
 return reply(user.role==='superadmin'?{devices,availableDevices:await releasedDevicePool(sql)}:{devices:devices.map(({id,name,serial,branch,enabled})=>({id,name,serial,branch,enabled}))});
}
