import {discoverCloudDevices} from './biometric-cloud-discovery.mjs';
export async function deviceDiscoveryApi(request,user,sql,{discover=discoverCloudDevices}={}){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!['superadmin','admin'].includes(user.role))return reply({error:'Administrator access required'},403);
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 try{
  const [contacts,assigned]=await Promise.all([discover(),sql`SELECT serial FROM biometric_devices`]);
  const registered=new Set(assigned.map(row=>row.serial));
  return reply({devices:contacts.filter(device=>!registered.has(device.serial)),assignedCount:contacts.filter(device=>registered.has(device.serial)).length});
 }catch{return reply({error:'Cloud receiver unavailable. Please retry.'},503);}
}
