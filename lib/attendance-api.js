import {memberPublicId} from './public-ids.mjs';
import {NextResponse} from 'next/server.js';
import {validDate,memberToday} from './members.mjs';
import {attendanceRevision} from './attendance-revision.mjs';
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
 const paged=params.has('page'),page=paged?Number(params.get('page')):1,pageSize=paged?Number(params.get('pageSize')||50):50,search=params.get('search')||'';
 if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isInteger(pageSize)||pageSize<1||pageSize>100||search.length>100)return fail('Select a valid report page',400);
 const phoneDigits=search.replace(/\D/g,''),phoneSearch=!!phoneDigits&&/^[+\d\s().-]+$/.test(search.trim());
 const revision=paged?await attendanceRevision(sql,user,[from,to,page,pageSize,search]):null;
 if(paged&&params.get('since')===revision)return reply({unchanged:true,revision});
 const rows=await sql`SELECT m.id AS member_id,m.public_id AS member_public_id,m.name,m.phone,m.plan,count(*) OVER()::text AS total_count,to_char(d.day,'YYYY-MM-DD') AS attended_on,CASE WHEN a.status='Present' AND a.source IN ('qr','biometric') THEN 'Present' ELSE 'Absent' END AS status FROM members m CROSS JOIN generate_series(${from}::date,${to}::date,INTERVAL '1 day') AS d(day) LEFT JOIN attendance a ON a.member_id=m.id AND a.attended_on=d.day::date WHERE (${owner}::boolean OR m.admin_id=${adminId}) AND (${!['manager','supervisor'].includes(user.role)} OR m.location_id=${user.location_id||null}) AND (m.archived_at IS NULL OR d.day::date<m.archived_at::date OR a.id IS NOT NULL) AND m.joined<=d.day::date AND (position(lower(${search.trim()}) in lower(COALESCE(m.name,'')))>0 OR position(lower(${search.trim()}) in lower(COALESCE(m.public_id,'')))>0 OR position(lower(${search.trim()}) in lower(COALESCE(m.phone,'')))>0 OR position(lower(${search.trim()}) in lower(COALESCE(m.plan,'')))>0 OR (${phoneSearch} AND position(${phoneDigits} in regexp_replace(COALESCE(m.phone,''),'[^0-9]','','g'))>0)) ORDER BY d.day DESC,m.name,m.id LIMIT ${paged?pageSize:2147483647} OFFSET ${(page-1)*pageSize}`;
 const records=rows.map(({total_count,...row})=>({...row,id:row.member_id+'-'+row.attended_on,memberId:memberPublicId(row)}));
 return reply(paged?{records,revision,page,pageSize,total:Number(rows[0]?.total_count||0)}:records);
}
