import {NextResponse} from 'next/server.js';
import {gymWorkspaceScope} from './gym-workspace-scope.mjs';
import {memberToday} from './members.mjs';
export async function todayAttendanceApi(request,user,sql){
 const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}}),scope=gymWorkspaceScope(user);
 if(!scope)return reply({error:'Organization admin or assigned manager access required'},403);if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 const date=memberToday(),status=new URL(request.url).searchParams.get('status');if(status&&!['Present','Absent'].includes(status))return reply({error:'Select Present or Absent'},400);
 if(!status){const [summary]=await sql`SELECT count(*) FILTER(WHERE a.status='Present' AND a.source IN ('qr','biometric'))::int AS present,(count(*)-count(*) FILTER(WHERE a.status='Present' AND a.source IN ('qr','biometric')))::int AS absent FROM members m LEFT JOIN attendance a ON a.member_id=m.id AND a.attended_on=${date}::date WHERE m.admin_id=${scope.gymId} AND (${!scope.locationId} OR m.location_id=${scope.locationId}) AND m.archived_at IS NULL AND m.joined<=${date}::date AND m.status='Active' AND m.valid_from<=${date}::date AND m.valid_to>=${date}::date`;return reply({date,...(summary||{present:0,absent:0})});}
 const members=await sql`SELECT m.id,m.public_id AS "memberId",m.name,m.phone,m.email,m.plan,l.name AS location,a.first_in_at AS "firstIn",a.last_out_at AS "lastOut" FROM members m LEFT JOIN gym_locations l ON l.id=m.location_id LEFT JOIN attendance a ON a.member_id=m.id AND a.attended_on=${date}::date WHERE m.admin_id=${scope.gymId} AND (${!scope.locationId} OR m.location_id=${scope.locationId}) AND m.archived_at IS NULL AND m.joined<=${date}::date AND m.status='Active' AND m.valid_from<=${date}::date AND m.valid_to>=${date}::date AND COALESCE(a.status='Present' AND a.source IN ('qr','biometric'),FALSE)=${status==='Present'} ORDER BY lower(m.name),m.id`;
 return reply({date,status,count:members.length,members});
}
