import {createHash} from 'node:crypto';
import {memberToday} from './members.mjs';
export async function attendanceRevision(sql,user,filters=[]){
 const root=user.role==='superadmin',company=['manager','supervisor'].includes(user.role)?user.created_by:user.id;
 const [row]=await sql`SELECT
  (SELECT max(id)::text FROM audit_records WHERE ${root} OR admin_id=${company}) AS business,
  (SELECT max(received_at)::text FROM biometric_events WHERE ${root} OR admin_id=${company}) AS biometric,
  (SELECT max(processed_at)::text FROM biometric_events WHERE ${root} OR admin_id=${company}) AS processed,
  (SELECT max(id)::text FROM gym_scan_events WHERE ${root} OR admin_id=${company}) AS qr`;
 return createHash('sha256').update(JSON.stringify([company,root,user.role,user.location_id||null,memberToday(),filters,row])).digest('hex');
}
