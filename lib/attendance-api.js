import {memberPublicId} from './public-ids.mjs';
import {NextResponse} from 'next/server';
import {validDate,memberToday} from './members.mjs';
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>reply({error},status);
export async function attendanceApi(request,user,sql) {
 if(request.method!=='GET')return fail('Attendance is recorded through QR scans or registered biometric devices',405);
 const owner=user.role==='superadmin',adminId=['manager','supervisor'].includes(user.role)?user.created_by:user.id;
 if(['manager','supervisor'].includes(user.role)&&!user.location_id)return fail('Ask your organization admin to assign your location',403);
 const params=new URL(request.url).searchParams;
 const from=params.get('from')||params.get('date')||memberToday(),to=params.get('to')||from;
 if(!validDate(from)||!validDate(to)||from>to)return fail('Select a valid date range',400);
 if((new Date(to+'T00:00:00Z')-new Date(from+'T00:00:00Z'))/86400000>365)return fail('Select an attendance range of at most 366 days',400);
 const rows=await sql`SELECT m.id AS member_id,m.public_id AS member_public_id,m.name,m.phone,m.plan,to_char(d.day,'YYYY-MM-DD') AS attended_on,CASE WHEN a.status='Present' AND a.source IN ('qr','biometric') THEN 'Present' ELSE 'Absent' END AS status FROM members m CROSS JOIN generate_series(${from}::date,${to}::date,INTERVAL '1 day') AS d(day) LEFT JOIN attendance a ON a.member_id=m.id AND a.attended_on=d.day::date WHERE (${owner}::boolean OR m.admin_id=${adminId}) AND (${!['manager','supervisor'].includes(user.role)} OR m.location_id=${user.location_id||null}) AND (m.archived_at IS NULL OR d.day::date<m.archived_at::date OR a.id IS NOT NULL) AND m.joined<=d.day::date ORDER BY d.day DESC,m.name,m.id`;
 return reply(rows.map(row=>({...row,id:row.member_id+'-'+row.attended_on,memberId:memberPublicId(row)})));
}
