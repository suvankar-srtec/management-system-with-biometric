import {createHash,timingSafeEqual} from 'node:crypto';
import {attendanceEnabled} from '../../../lib/organization-access.mjs';
import {database} from '../../../lib/db';
import {biometricVaultApi} from '../../../lib/biometric-vault-api.js';
import {after} from 'next/server';
import {notifyBiometricWorker} from '../../../lib/biometric-wake.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request){
 try{
  const token=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1],serial=request.headers.get('x-device-serial');
  if(!token||!serial||!/^[A-Za-z0-9_-]{1,64}$/.test(serial))return Response.json({error:'Device credentials required'},{status:401});
  const sql=database();const [device]=await sql`SELECT id,serial,token_hash,admin_id,location_id,enabled,COALESCE((to_jsonb(biometric_devices)->>'member_expiry_guard')::boolean,FALSE) AS member_expiry_guard,(SELECT organization_access FROM users WHERE id=biometric_devices.admin_id) AS organization_access,gym_subscription_active(admin_id) AND gym_account_enabled(admin_id) AS allowed FROM biometric_devices WHERE serial=${serial} AND released_at IS NULL`;
  const digest=createHash('sha256').update(token).digest();
  if(!device||!/^[a-f0-9]{64}$/.test(device.token_hash)||!timingSafeEqual(digest,Buffer.from(device.token_hash,'hex')))return Response.json({error:'Invalid device credentials'},{status:401});
  device.allowed=device.allowed&&attendanceEnabled({...device,role:'admin'},'biometric');
  // Cleanup must remain available after an organization/device is disabled.
  // This endpoint grants access only to this device's lifecycle jobs/backups.
  const result=await biometricVaultApi(request,device,sql);
  if(result.ok&&(await result.clone().json()).copyQueued)after(()=>notifyBiometricWorker());
  return result;
 }catch{return Response.json({error:'Fingerprint backup service unavailable'},{status:503});}
}
