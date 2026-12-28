import {attendanceEnabled} from './organization-access.mjs';
export async function attendanceSyncStatusApi(request,user,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!['admin','superadmin'].includes(user.role)||!attendanceEnabled(user,'biometric'))return reply({error:'Administrator access required'},403);
 const after=new URL(request.url).searchParams.get('after');
 if(after!==null&&(!/^\d{1,19}$/.test(after)||BigInt(after)>9223372036854775807n))return reply({error:'Invalid sync cursor'},400);
 if(after===null){const [baseline]=await sql`SELECT COALESCE(max(id),0)::text AS cursor FROM biometric_events WHERE (${user.role==='superadmin'} OR admin_id=${user.id})`;return reply({...baseline,received:0,processed:0});}
 const [result]=await sql`SELECT COALESCE(max(e.id),${after}::bigint)::text AS cursor,
  count(*)::int AS received,
  count(*) FILTER(WHERE e.processed_at IS NOT NULL)::int AS processed
  FROM biometric_events e WHERE e.id>${after}::bigint AND (${user.role==='superadmin'} OR e.admin_id=${user.id})`;
 return reply(result);
}
