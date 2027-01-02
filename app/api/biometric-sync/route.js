import {normalizeDeviceCapabilities} from '../../../lib/device-capabilities.mjs';
import {createHash,timingSafeEqual} from 'node:crypto';
import {attendanceEnabled} from '../../../lib/organization-access.mjs';
import {database} from '../../../lib/db';
import {boundedJson,validatePunch} from '../../../lib/biometric-events.mjs';
import {validateNameResults,syncDeviceNames} from '../../../lib/biometric-name-sync.mjs';
import {validateEnrollmentResults,syncRemoteEnrollments,claimRemoteEnrollment,remoteEnrollmentPending,continueFaceEnrollment} from '../../../lib/biometric-remote-enrollment.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});

export async function POST(request){
 try{
  const token=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const serial=request.headers.get('x-device-serial');
  if(!token||!serial||!/^[A-Za-z0-9_-]{1,64}$/.test(serial))return reply({error:'Device credentials required'},401);
  const sql=database();
  const [device]=await sql`SELECT d.*,(SELECT organization_access FROM users WHERE id=d.admin_id) AS organization_access,gym_subscription_active(d.admin_id) AND gym_account_enabled(d.admin_id) AS allowed FROM biometric_devices d WHERE serial=${serial} AND enabled=TRUE AND released_at IS NULL`;
  const digest=createHash('sha256').update(token).digest('hex');
  if(!device||!timingSafeEqual(Buffer.from(digest,'hex'),Buffer.from(device.token_hash,'hex')))return reply({error:'Invalid device credentials'},401);
  if(!device.allowed||!attendanceEnabled({...device,role:'admin'},'biometric'))return reply({error:'Organization access is disabled'},403);
  let body,events,commandResults,enrollmentResults;
  try{body=await boundedJson(request);if(!Array.isArray(body.events)||body.events.length>100)throw new Error('Send at most 100 events');events=body.events.map(validatePunch);commandResults=validateNameResults(body.commandResults);enrollmentResults=validateEnrollmentResults(body.enrollmentResults);for(const id of [body.enrollmentClaim,body.enrollmentContinue])if(id!==undefined&&(!Number.isInteger(id)||id<1000000000||id>1899999999))throw Error('Invalid enrollment claim');if(body.enrollmentClaim!==undefined&&body.enrollmentContinue!==undefined)throw Error('Send one enrollment stage');}catch(error){return reply({error:error.message},400);}
  if(body.enrollmentContinue!==undefined){
   const enrollmentCommand=await continueFaceEnrollment(sql,device,body.enrollmentContinue);
   return reply({enrollmentCommand,...(!enrollmentCommand?{enrollmentPending:false}:{})});
  }
  if(body.enrollmentClaim!==undefined){
   const enrollmentCommand=await claimRemoteEnrollment(sql,device,body.enrollmentClaim);
   return reply({enrollmentCommand,...(!enrollmentCommand?{enrollmentPending:await remoteEnrollmentPending(sql,device,body.enrollmentClaim)}:{})});
  }
  let capabilities=null;
  if(body.deviceCapabilities!==undefined){try{capabilities=normalizeDeviceCapabilities(body.deviceCapabilities);}catch{return reply({error:'Invalid device capabilities'},400);}}
  let contact=null;
  if(body.deviceContactAt!==undefined){if(typeof body.deviceContactAt!=='string'||body.deviceContactAt.length>32||!Number.isFinite(Date.parse(body.deviceContactAt))||Date.parse(body.deviceContactAt)>Date.now()+60000)return reply({error:'Invalid device contact time'},400);contact=body.deviceContactAt;}
  // All inserts commit before acknowledging durable cloud receipt. Retries use
  // the natural event key; a crash during projection cannot lose an event.
  const stored=await sql.transaction(events.map(e=>sql`INSERT INTO biometric_events(device_id,admin_id,location_id,pin,device_time,status,verify,workcode)
   SELECT id,admin_id,location_id,${e.pin},${e.deviceTime}::timestamp,${e.status},${e.verify},${e.workcode} FROM biometric_devices WHERE id=${device.id} AND enabled=TRUE
   ON CONFLICT(device_id,pin,device_time,status,verify,workcode) DO UPDATE SET device_id=excluded.device_id RETURNING id`));
  const ids=stored.flat().map(row=>row.id);
  if(ids.length!==events.length)return reply({error:'Device was disabled; retry after configuration'},409);
  if(ids.length)await sql`SELECT process_biometric_event(id) FROM biometric_events WHERE id=ANY(${ids}::bigint[]) ORDER BY id`;
  await sql`UPDATE biometric_devices SET last_seen_at=now(),device_contact_at=GREATEST(device_contact_at,${contact}::timestamptz) WHERE id=${device.id} AND released_at IS NULL`;
  if(capabilities){
   // Older installations can continue syncing attendance before the optional
   // metadata migration is applied. Do not turn a rollout into lost ACKs.
   const [schema]=await sql`SELECT count(*)=2 AS ready FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='biometric_devices' AND column_name IN('capabilities','capabilities_seen_at')`;
   if(schema?.ready)await sql`UPDATE biometric_devices SET capabilities=${JSON.stringify(capabilities)}::jsonb,capabilities_seen_at=now() WHERE id=${device.id} AND released_at IS NULL`;
  }
  const nameUpdates=await syncDeviceNames(sql,device,commandResults);
  const enrollmentCommands=await syncRemoteEnrollments(sql,device,enrollmentResults);
  return reply({stored:events.length,nameUpdates,commandResultsAccepted:true,enrollmentCommands,enrollmentResultsAccepted:true});
 }catch(error){console.error('Biometric sync failed',{code:error.code||'SYNC_FAILED'});return reply({error:'Attendance sync unavailable; keep local records and retry'},503);}
}
