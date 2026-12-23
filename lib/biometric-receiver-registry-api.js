import {timingSafeEqual} from 'node:crypto';
import {boundedJson} from './biometric-events.mjs';
import {openReceiverConfig} from './biometric-receiver-config.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function receiverRegistryApi(request,sql,{token=process.env.BIOMETRIC_WAKE_TOKEN}={}){
 if(!/^[a-f0-9]{64}$/.test(token||''))return reply({error:'Receiver registration unavailable'},503);
 const supplied=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(request.headers.get('origin')||!supplied||!timingSafeEqual(Buffer.from(supplied,'hex'),Buffer.from(token,'hex')))return reply({error:'Receiver authentication required'},401);
 try{
  if(request.method==='GET'){
   const rows=await sql`SELECT id,serial,token_hash,receiver_config_ciphertext,receiver_registered_hash FROM biometric_devices WHERE released_at IS NULL ORDER BY id LIMIT 101`;
   if(rows.length>100)return reply({error:'Receiver device capacity exceeded'},503);
   if(rows.some(row=>!row.receiver_config_ciphertext))return reply({error:'An existing reader needs secure registration'},503);
   return reply({devices:rows.map(row=>({id:row.id,tokenHash:row.token_hash,registered:row.receiver_registered_hash===row.token_hash,config:openReceiverConfig(row)}))});
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405);
  const body=await boundedJson(request,32768);
  if(!Array.isArray(body.registered)||body.registered.length>100||body.registered.some(row=>!Number.isSafeInteger(row.id)||row.id<1||!/^[a-f0-9]{64}$/.test(row.tokenHash||'')))return reply({error:'Invalid receiver acknowledgement'},400);
  const rows=await sql`UPDATE biometric_devices d SET receiver_registered_hash=d.token_hash,receiver_registered_at=now()
   FROM jsonb_to_recordset(${JSON.stringify(body.registered)}::jsonb) AS ack(id INTEGER,"tokenHash" TEXT)
   WHERE d.id=ack.id AND d.token_hash=ack."tokenHash" AND d.released_at IS NULL AND d.receiver_config_ciphertext IS NOT NULL RETURNING d.id`;
  return reply({registered:rows.length});
 }catch{return reply({error:'Receiver registration unavailable; retry safely'},503);}
}
