import {createHash} from 'node:crypto';
import {resolveSessionAccess} from './session-read-api.js';
export async function companySyncApi(request,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 const session=await resolveSessionAccess(request,sql);
 if(session.error){const {status,...body}=session;return reply(body,status);}
 const {user,profile}=session,root=user.role==='superadmin',company=user.role==='admin'?user.id:user.role==='member'?user.admin_id:user.created_by;
 if(!root&&(!Number.isSafeInteger(company)||company<1))return reply({error:'Assigned company required'},403);
 // Only an opaque revision leaves the server; account data still uses scoped APIs.
 const [revision]=await sql`SELECT
  (SELECT max(id)::text FROM audit_records WHERE ${root} OR admin_id=${company||null}) AS business,
  (SELECT max(received_at)::text FROM biometric_events WHERE ${root} OR admin_id=${company||null}) AS biometric,
  (SELECT max(processed_at)::text FROM biometric_events WHERE ${root} OR admin_id=${company||null}) AS processed`;
 return reply({profile,revision:createHash('sha256').update(JSON.stringify([company||'platform',revision,profile])).digest('hex')});
}
