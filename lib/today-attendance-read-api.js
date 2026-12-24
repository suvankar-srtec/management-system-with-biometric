import {NextResponse} from 'next/server.js';
import {memberToday} from './members.mjs';
import {tokenHash} from './password.mjs';
import {staffSessionError} from './session-records.mjs';
import {organizationActionError} from './organization-access.mjs';
import {gymWorkspaceScope} from './gym-workspace-scope.mjs';
// One database snapshot resolves fresh authorization and the exact scoped attendance list.
export async function todayAttendanceReadApi(request,sql){
 const started=performance.now(),reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','Server-Timing':'attendance;dur='+(performance.now()-started).toFixed(1)}});
 if(request.method!=='GET')return reply({error:'Method not allowed'},405);
 const token=request.cookies.get('session')?.value;if(!token)return reply({error:'Please sign in'},401);
 if(token.startsWith('m.'))return reply({error:'Organization admin or assigned manager access required'},403);
 const status=new URL(request.url).searchParams.get('status');if(status&&!['Present','Absent'].includes(status))return reply({error:'Select Present or Absent'},400);
 const date=memberToday();
 const [data]=await sql`WITH identity AS MATERIALIZED (
  SELECT u.id,u.public_id,u.role,u.created_by,u.location_id,u.password_ready,
   CASE WHEN u.role='admin' THEN to_jsonb(u)->'organization_access' ELSE to_jsonb(g)->'organization_access' END AS organization_access,
   gym_account_enabled(u.id) AS account_enabled,gym_subscription_active(CASE WHEN u.role='admin' THEN u.id ELSE u.created_by END) AS subscription_active
  FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN users g ON g.id=u.created_by AND g.role='admin'
  WHERE s.token_hash=${tokenHash(token)} AND s.expires_at>NOW()
 ), eligible AS (
  SELECT m.id,m.name,m.phone,l.name AS location,a.first_in_at AS first_in,a.last_out_at AS last_out,COALESCE(a.status='Present' AND a.source IN ('qr','biometric'),FALSE) AS is_present
  FROM identity i JOIN members m ON m.admin_id=CASE WHEN i.role='admin' THEN i.id ELSE i.created_by END
  LEFT JOIN gym_locations l ON l.id=m.location_id AND ${status!==null}
  LEFT JOIN attendance a ON a.member_id=m.id AND a.attended_on=${date}::date
  WHERE i.role IN ('admin','manager') AND i.account_enabled AND i.password_ready AND i.subscription_active
   AND (i.role='admin' OR i.created_by>0 AND i.location_id>0 AND m.location_id=i.location_id)
   AND m.archived_at IS NULL AND m.joined<=${date}::date AND m.status='Active' AND m.valid_from<=${date}::date AND m.valid_to>=${date}::date
 ) SELECT (SELECT to_jsonb(i) FROM identity i) AS identity,
  count(*) FILTER(WHERE is_present)::int AS present,count(*) FILTER(WHERE NOT is_present)::int AS absent,
  COALESCE(jsonb_agg(jsonb_build_object('id',id,'name',name,'phone',phone,'location',location,'firstIn',first_in,'lastOut',last_out) ORDER BY lower(name),id) FILTER(WHERE ${status!==null} AND is_present=${status==='Present'}),'[]'::jsonb) AS members FROM eligible`;
 const user=data?.identity,denied=staffSessionError(user);if(denied){const {status:code,...body}=denied;return reply(body,code);}
 if(!gymWorkspaceScope(user))return reply({error:'Organization admin or assigned manager access required'},403);
 const featureDenied=organizationActionError(user,'today-attendance');if(featureDenied){const {status:code,...body}=featureDenied;return reply(body,code);}
 if(!status)return reply({date,present:data.present||0,absent:data.absent||0});
 const members=data.members||[];return reply({date,status,count:members.length,members});
}
