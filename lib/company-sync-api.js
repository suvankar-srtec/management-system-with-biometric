import {createHash} from 'node:crypto';
import {resolveSessionAccess} from './session-read-api.js';
import {memberToday} from './members.mjs';
export async function companySyncApi(request,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 const session=await resolveSessionAccess(request,sql,{light:true});
 if(session.error){const {status,...body}=session;return reply(body,status);}
 const {user,profile}=session,root=user.role==='superadmin',company=user.role==='admin'?user.id:user.role==='member'?user.admin_id:user.created_by;
 if(!root&&(!Number.isSafeInteger(company)||company<1))return reply({error:'Assigned company required'},403);
 // Only an opaque revision leaves the server; account data still uses scoped APIs.
 const [revision]=await sql`SELECT
  (SELECT max(id)::text FROM audit_records WHERE (${root} OR admin_id=${company||null}) AND source_table NOT IN ('attendance','staff_attendance','gym_scan_events','biometric_events','sessions','member_sessions','phone_otp_challenges','member_otp_challenges')) AS business,
  (SELECT max(id)::text FROM audit_records WHERE (${root} OR admin_id=${company||null}) AND source_table IN ('attendance','staff_attendance','gym_scan_events')) AS attendance,
  (SELECT max(id)::text FROM gym_scan_events WHERE ${root} OR admin_id=${company||null}) AS qr,
  (SELECT max(received_at)::text FROM biometric_events WHERE ${root} OR admin_id=${company||null}) AS biometric,
  (SELECT max(processed_at)::text FROM biometric_events WHERE ${root} OR admin_id=${company||null}) AS processed`;
 const businessRevision=createHash('sha256').update(JSON.stringify([company||'platform',revision?.business,profile,user.logo_revision])).digest('hex');
 const attendanceRevision=createHash('sha256').update(JSON.stringify([company||'platform',memberToday(),revision?.attendance,revision?.biometric,revision?.processed,revision?.qr])).digest('hex');
 if(new URL(request.url).searchParams.get('since')===businessRevision)return reply({unchanged:true,revision:businessRevision,attendanceRevision});
 const full=await resolveSessionAccess(request,sql);
 if(full.error){const {status,...body}=full;return reply(body,status);}
 return reply({profile:full.profile,revision:businessRevision,attendanceRevision});
}
