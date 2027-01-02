import {attendanceEnabled} from './organization-access.mjs';
import {startExistingMemberEnrollment,diagnoseExistingMemberEnrollment} from './existing-member-enrollment.mjs';
import {randomBytes} from 'node:crypto';
import {tokenHash} from './password.mjs';
import {boundedJson} from './biometric-events.mjs';
import {normalizeLocationName} from './gym-locations.mjs';
import {sameRequestOrigin} from './request-origin.mjs';
import {remoteEnrollmentError} from './biometric-remote-enrollment.mjs';
import {enrollmentProgress} from './enrollment-progress.mjs';
import {startFaceEnrollment} from './face-enrollment.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const queued=body=>{const response=reply(body);Object.defineProperty(response,'enrollmentQueued',{value:true});return response;};
export async function biometricEnrollmentApi(request,user,sql){
 if(!attendanceEnabled(user,'biometric'))return Response.json({error:'Biometric attendance is not enabled for your organization.'},{status:403});
 if(!['admin','manager'].includes(user.role))return reply({error:'Company account creation access required'},403);
 const gym=user.role==='admin'?user.id:user.created_by,fixed=user.role==='manager'?user.location_id:null;
 if(user.role==='manager'&&!fixed)return reply({error:'Assigned branch required'},403);
 try{
  if(request.method==='GET'){
   const params=new URL(request.url).searchParams,memberId=Number(params.get('memberId')||0),locationId=fixed||Number(params.get('locationId')||0),locationName=normalizeLocationName(params.get('locationName'))||'';
   if(params.has('memberId')&&(!Number.isSafeInteger(memberId)||memberId<1))return reply({error:'Select an existing member'},400);
   const devices=await sql`SELECT d.id,d.name,to_jsonb(d)->'capabilities' AS capabilities,l.name AS branch,d.remote_enrollment_enabled,COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE) AS fingerprint_expiry_guard,(SELECT mapping.pin FROM biometric_mappings mapping JOIN members m ON m.id=mapping.member_id AND m.archived_at IS NULL AND m.admin_id=d.admin_id AND m.location_id=d.location_id WHERE mapping.device_id=d.id AND mapping.member_id=${memberId} AND mapping.admin_id=d.admin_id AND mapping.location_id=d.location_id) AS linked_pin FROM biometric_devices d JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id WHERE d.admin_id=${gym} AND d.enabled=TRUE AND (${!!locationId} AND d.location_id=${locationId} OR ${!locationId} AND lower(l.name)=lower(${locationName})) ORDER BY d.name,d.id`;
   if(memberId){
    const states=await sql`SELECT mapping.device_id,j.operation,j.state,b.fingerprint_count,EXISTS(SELECT 1 FROM biometric_events proof WHERE proof.device_id=mapping.device_id AND proof.pin=mapping.pin AND proof.admin_id=mapping.admin_id AND proof.location_id=mapping.location_id AND proof.verify='15') AS face_attendance_seen,(SELECT remote.enrollment_method FROM biometric_enrollments ticket JOIN biometric_remote_jobs remote ON remote.token_hash=ticket.token_hash WHERE ticket.device_id=mapping.device_id AND ticket.pin=mapping.pin AND ticket.used_at IS NOT NULL AND ticket.verified_at IS NOT NULL ORDER BY ticket.created_at DESC LIMIT 1) AS enrollment_method,EXISTS(SELECT 1 FROM biometric_vault_jobs pending WHERE pending.device_id=mapping.device_id AND pending.pin=mapping.pin AND pending.state<>'complete') AS pending
     FROM biometric_mappings mapping JOIN biometric_devices d ON d.id=mapping.device_id AND d.admin_id=mapping.admin_id AND d.location_id=mapping.location_id
     LEFT JOIN LATERAL(SELECT operation,state FROM biometric_vault_jobs q WHERE q.device_id=mapping.device_id AND q.pin=mapping.pin AND q.subject_kind='member' AND q.subject_id=mapping.member_id ORDER BY id DESC LIMIT 1) j ON TRUE
     LEFT JOIN biometric_template_backups b ON b.device_id=mapping.device_id AND b.pin=mapping.pin AND b.subject_kind='member' AND b.subject_id=mapping.member_id
     WHERE mapping.member_id=${memberId} AND mapping.admin_id=${gym} AND (${!fixed} OR mapping.location_id=${fixed})`;
    for(const state of states){const device=devices.find(d=>d.id===state.device_id);if(!device)continue;if(state.pending&&state.operation!=='backup'){device.linked_pin=null;device.fingerprint_status='restoring';}else if(state.operation==='remove'||state.fingerprint_count===0&&state.enrollment_method!=='face'&&!state.face_attendance_seen){device.linked_pin=null;device.fingerprint_status='missing';}}
   }
   return reply({required:devices.length>0,devices});
  }
  if(request.method!=='POST'||!sameRequestOrigin(request))return reply({error:'Invalid request'},403);
  const body=await boundedJson(request,4096);
  if(body.action==='remote'&&!['fingerprint','face'].includes(body.method))return reply({code:'ENROLLMENT_METHOD_REQUIRED',error:'Choose Face or Fingerprint explicitly. Refresh the page if this message persists.'},400);
  const method=body?.method??'fingerprint';
  if(!['fingerprint','face'].includes(method))return reply({error:'Select Face or Fingerprint'},400);
  if(method==='face'&&['automatic','start'].includes(body.action))return reply({error:'Face registration requires remote enrollment on a supported reader.'},400);
  if(body.action==='remote'){
   if(!['member','staff'].includes(body.kind)||!Number.isInteger(Number(body.deviceId))||Number(body.deviceId)<1||typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return reply({error:'Select an assigned device'},400);
   const prefix=body.accountPrefix??(body.kind==='member'?'ME':'EM');
   if(body.kind==='member'&&prefix!=='ME'||body.kind==='staff'&&!['MA','EM','TR'].includes(prefix))return reply({error:'Select the correct account type'},400);
   if(body.memberId!==undefined){
    if(body.kind!=='member'||!Number.isSafeInteger(body.memberId)||body.memberId<1)return reply({error:'Select an existing member'},400);
    const result=await startExistingMemberEnrollment(sql,{hash:tokenHash(body.token),deviceId:Number(body.deviceId),gym,actor:user.id,branch:fixed,memberId:body.memberId,method});
    if(result)return queued({token:body.token,status:'waiting',userId:result.pin,method,expiresIn:1200});
    const {code,error}=await diagnoseExistingMemberEnrollment(sql,{deviceId:Number(body.deviceId),gym,branch:fixed,memberId:body.memberId,method});return reply(error?{code,error}:{code:'ENROLLMENT_STATE_CHANGED',error:'Registration state changed. Close this editor, reopen the member and retry.'},409);
   }
   if(method==='face'){
    const result=await startFaceEnrollment(sql,{hash:tokenHash(body.token),deviceId:Number(body.deviceId),gym,actor:user.id,kind:body.kind,branch:fixed,prefix});
    return result?queued({token:body.token,status:'waiting',userId:result.pin,method,expiresIn:1200}):reply({error:'Face enrollment is unavailable, the reader does not support it, or another registration is active.'},409);
   }
   const [result]=await sql`SELECT start_account_biometric_enrollment(${tokenHash(body.token)},${Number(body.deviceId)},${gym},${user.id},${body.kind},${fixed},${prefix}) AS started`;
   return result?.started?queued({token:body.token,status:'waiting',userId:result.started.pin,method,expiresIn:1200}):reply({error:'The device is unavailable or another registration is using it. Finish or close that form, then retry.'},409);
  }
  if(body.action==='automatic'){
   if(!['member','staff'].includes(body.kind)||!Number.isInteger(Number(body.deviceId))||Number(body.deviceId)<1||typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return reply({error:'Select an assigned device'},400);
   const [result]=await sql`SELECT start_automatic_biometric_enrollment(${tokenHash(body.token)},${Number(body.deviceId)},${gym},${user.id},${body.kind},${fixed}) AS started,(SELECT remote_enrollment_enabled FROM biometric_devices WHERE id=${Number(body.deviceId)} AND admin_id=${gym}) AS remote_required`;
   if(result?.remote_required)return reply({error:'This device uses remote fingerprint enrollment. Refresh the page, reopen this form, and follow the device prompts.'},409);
   return result?.started?reply({token:body.token,status:'waiting',expiresIn:1200}):reply({error:'This device is busy with another registration. Finish or close that form, then retry.'},409);
  }
  if(body.action==='cancel'){
   if(typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return reply({error:'Invalid enrollment request'},400);
   await sql`UPDATE biometric_enrollments SET expires_at=now() WHERE token_hash=${tokenHash(body.token)} AND requested_by=${user.id} AND admin_id=${gym} AND (${!fixed} OR location_id=${fixed}) AND used_at IS NULL`;
   return reply({cancelled:true});
  }
  if(body.action==='start'){
   if(!['member','staff'].includes(body.kind)||typeof body.pin!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(body.pin)||!Number.isInteger(Number(body.deviceId))||Number(body.deviceId)<1)return reply({error:'Select the assigned device and enter its User ID'},400);
   const token=randomBytes(32).toString('hex');
   const rows=await sql`INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin)
    SELECT ${tokenHash(token)},d.id,d.admin_id,d.location_id,${user.id},${body.kind},${body.pin} FROM biometric_devices d WHERE d.id=${Number(body.deviceId)} AND d.admin_id=${gym} AND d.enabled AND (${!fixed} OR d.location_id=${fixed})
    AND NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE device_id=d.id AND pin=${body.pin})
    AND (SELECT count(*) FROM biometric_enrollments WHERE requested_by=${user.id} AND used_at IS NULL AND expires_at>now())<30
    AND NOT EXISTS(SELECT 1 FROM biometric_enrollments WHERE device_id=d.id AND pin=${body.pin} AND requested_by<>${user.id} AND used_at IS NULL AND expires_at>now()) RETURNING device_id`;
   return rows.length?reply({token,status:'waiting',expiresIn:1200}):reply({error:'Device unavailable, User ID already linked, or another registration is using it'},409);
  }
  if(body.action!=='status'||typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return reply({error:'Invalid enrollment request'},400);
  const hash=tokenHash(body.token);
  await sql`WITH candidate AS (
   SELECT e.id,e.pin FROM biometric_enrollments t JOIN biometric_devices d ON d.id=t.device_id AND d.enabled JOIN biometric_events e ON e.device_id=t.device_id AND (t.pin='' OR e.pin=t.pin)
   WHERE t.token_hash=${hash} AND t.requested_by=${user.id} AND t.admin_id=${gym} AND (${!fixed} OR t.location_id=${fixed}) AND t.used_at IS NULL AND t.expires_at>now() AND t.fingerprint_event_id IS NULL
   AND e.verify='1' AND e.received_at>=t.created_at AND e.device_time AT TIME ZONE 'Asia/Kolkata'>=t.created_at-interval '30 seconds' AND e.device_time AT TIME ZONE 'Asia/Kolkata' BETWEEN now()-interval '5 minutes' AND now()+interval '5 minutes'
   AND NOT EXISTS(SELECT 1 FROM biometric_remote_jobs remote WHERE remote.token_hash=t.token_hash)
   AND NOT EXISTS(SELECT 1 FROM biometric_enrollments claimed WHERE claimed.fingerprint_event_id=e.id)
   AND NOT EXISTS(SELECT 1 FROM biometric_mappings m WHERE m.device_id=t.device_id AND m.pin=e.pin)
   AND NOT EXISTS(SELECT 1 FROM biometric_enrollments reserved WHERE reserved.device_id=t.device_id AND reserved.pin=e.pin AND reserved.token_hash<>t.token_hash AND reserved.used_at IS NULL AND reserved.expires_at>now())
   ORDER BY e.id ASC LIMIT 1)
   UPDATE biometric_enrollments SET pin=candidate.pin,fingerprint_event_id=candidate.id,verified_at=now() FROM candidate WHERE token_hash=${hash} AND requested_by=${user.id} AND fingerprint_event_id IS NULL`;
  const [ticket]=await sql`SELECT t.verified_at,t.expires_at,t.used_at,t.pin,t.account_prefix,d.enabled,d.device_contact_at,to_jsonb(d)->'capabilities'->'methods'->>'face' AS face_support,(d.receiver_registered_hash=d.token_hash) AS receiver_ready,j.created_at AS command_created_at,j.enrollment_method,j.id AS remote_id,j.dispatched_at,j.expires_at AS command_expires_at,j.return_code FROM biometric_enrollments t JOIN biometric_devices d ON d.id=t.device_id LEFT JOIN biometric_remote_jobs j ON j.token_hash=t.token_hash WHERE t.token_hash=${hash} AND t.requested_by=${user.id} AND t.admin_id=${gym} AND (${!fixed} OR t.location_id=${fixed})`;
  if(!ticket||ticket.used_at||!ticket.enabled||new Date(ticket.expires_at)<=new Date())return reply({error:'Biometric verification expired. Start again.'},409);
  if(ticket.enrollment_method==='face'&&!ticket.verified_at&&ticket.face_support!=='true')return reply({code:ticket.face_support==='false'?'FACE_UNSUPPORTED':'FACE_CAPABILITIES_UNKNOWN',error:ticket.face_support==='false'?'This reader does not support face registration. Select Fingerprint.':'This reader has not reported face support. Refresh Device info after it reconnects.'},409);
  if(ticket.remote_id&&!ticket.verified_at&&(ticket.return_code!=null||new Date(ticket.command_expires_at)<=new Date()))return reply({error:remoteEnrollmentError(ticket.return_code??-999,ticket.enrollment_method)},409);
  return reply({...enrollmentProgress(ticket),...(ticket.account_prefix?{userId:ticket.pin}:{})});
 }catch(error){console.error('Biometric enrollment request failed',{code:error.code||'ENROLLMENT_FAILED'});return reply({error:'Biometric verification is unavailable. Keep the form open and retry.'},503);}
}
