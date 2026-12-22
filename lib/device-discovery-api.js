import {discoverCloudDevices} from './biometric-cloud-discovery.mjs';
import {releasedDevicePool} from './device-allocation-pool.mjs';
export async function deviceDiscoveryApi(request,user,sql,{discover=discoverCloudDevices}={}){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(user.role!=='superadmin')return reply({error:'Superadmin access required'},403);
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 try{
  const [contacts,assigned,released]=await Promise.all([discover().catch(()=>null),sql`SELECT serial FROM biometric_devices WHERE released_at IS NULL`,releasedDevicePool(sql)]);
  const registered=new Set(assigned.map(row=>row.serial));
  const pool=released.filter(device=>!registered.has(device.serial));
  if(!contacts&&!pool.length)return reply({error:'Cloud receiver unavailable. Please retry.'},503);
  const available=new Map((contacts||[]).filter(device=>!registered.has(device.serial)).map(device=>[device.serial,device]));
  for(const device of pool)available.set(device.serial,{...available.get(device.serial),serial:device.serial,name:device.name,address:device.address,requiresReset:true});
  return reply({devices:[...available.values()],assignedCount:(contacts||[]).filter(device=>registered.has(device.serial)).length});
 }catch{return reply({error:'Cloud receiver unavailable. Please retry.'},503);}
}
