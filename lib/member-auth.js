import {subscriptionDenial} from './subscription-notice.mjs';
import {organizationActionError} from './organization-access.mjs';
import {keepSessionCookie} from './session-cookie.mjs';
import {memberSessionRecord} from './session-records.mjs';
import {accountPlanApi} from './account-plan-api.js';
import {announcementsApi} from './announcements-api.js';
import {supportContact} from './support-contact.mjs';
import {memberQueriesApi} from './member-queries-api.js';
import {withAuditActor} from './audit-database.mjs';
import {commerceApi} from './commerce-api.js';
import {gymTimeCalendar} from './gym-time-report.js';
const videoApi=async(...args)=>(await import('./video-api.js')).videoApi(...args);
import {NextResponse} from 'next/server.js';
import {randomBytes} from 'node:crypto';
import {loginPhone} from './phone-auth.mjs';
import {verifyPassword,tokenHash} from './password.mjs';
const gatePassApi=async(...args)=>(await import('./gate-pass-api.js')).gatePassApi(...args);
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
import {memberProfile as profile,memberAccessError} from './member-access.mjs';
export {memberAccessError} from './member-access.mjs';
export async function memberLogin(request,sql){const b=await request.json(),phone=loginPhone(b.phone,b.country);if(!phone||typeof b.password!=='string'||!b.password)return reply({error:'Enter your mobile number and password'},400);
 const [rate]=await sql`INSERT INTO login_attempts(key,attempts) VALUES(${tokenHash('member-login:'+phone)},1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.started_at<NOW()-INTERVAL '10 minutes' THEN 1 ELSE login_attempts.attempts+1 END,started_at=CASE WHEN login_attempts.started_at<NOW()-INTERVAL '10 minutes' THEN NOW() ELSE login_attempts.started_at END RETURNING attempts`;if(rate.attempts>30)return reply({error:'Too many attempts. Try again in 10 minutes.'},429);
 const matches=await sql`SELECT (SELECT count(*)::integer FROM account_phone_registry WHERE phone=${phone}) AS contact_count,m.*,to_jsonb(g)->'organization_access' AS organization_access,gym_subscription_active(m.admin_id) AS subscription_active,COALESCE((SELECT p.name FROM plans p WHERE p.id=m.plan_id),m.plan) AS plan,to_char(m.valid_from,'YYYY-MM-DD') AS valid_from,to_char(m.valid_to,'YYYY-MM-DD') AS valid_to,g.gym_name,g.gym_logo,COALESCE(NULLIF(g.gym_phone,''),g.phone) AS gym_phone,g.archived_at AS gym_archived FROM members m JOIN users g ON g.id=m.admin_id JOIN account_phone_registry r ON r.source_table='members' AND r.record_id=m.id AND r.phone=m.phone WHERE m.phone=${phone} AND (${!b.userId} OR lower(m.public_id)=${String(b.userId||'').trim().toLowerCase()}) LIMIT 2`;
 const m=matches[0];
 if(!b.userId&&(matches.length>1||m?.contact_count>1))return reply({error:'This number is linked to multiple accounts. Sign in with your User ID.',code:'ACCOUNT_SELECTION_REQUIRED'},409);
 if(!m)return reply({error:'Invalid mobile number or password'},401);
 if(!m.password_ready)return reply({error:'Verify your registered email address and set your password first.',code:'PASSWORD_SETUP_REQUIRED'},403);
 if(!m.password||!await verifyPassword(b.password,m.password))return reply({error:'Invalid mobile number or password'},401);
 if(m.subscription_active===false)return reply(subscriptionDenial(m),403);
 const denied=memberAccessError(m);if(denied)return reply(denied,403);
 const token='m.'+randomBytes(32).toString('hex');const inserted=await withAuditActor(sql,m)`INSERT INTO member_sessions(token_hash,user_id,phone,expires_at) SELECT ${tokenHash(token)},id,phone,'infinity'::timestamptz FROM members WHERE id=${m.id} AND phone=${phone} AND password=${m.password} AND gym_member_enabled(id) AND gym_subscription_active(admin_id) RETURNING user_id`;if(!inserted.length)return reply({error:'Membership changed. Please sign in again.'},403);
 const result=reply(profile(m));return keepSessionCookie(result,token);
}
export async function memberSession(action,request,sql,token){const m=await memberSessionRecord(sql,token);if(!m)return null;
 if(action==='logout'){await withAuditActor(sql,m)`DELETE FROM member_sessions WHERE token_hash=${tokenHash(token)}`;const r=reply({ok:true});r.cookies.delete('session');return r;}
 if(m.subscription_active===false)return reply(subscriptionDenial(m),403);
 const denied=memberAccessError(m);if(denied)return reply(denied,403);
 const accessError=organizationActionError({...m,role:'member'},action);if(accessError)return reply(accessError,403);
 if(['announcements','announcement-file'].includes(action))return announcementsApi(action,request,{...m,role:'member'},sql);
 if(action==='account-plan')return accountPlanApi(request,{...m,role:'member'},sql);
 if(action==='support'&&request.method==='GET')return reply(await supportContact(sql));
 if(action==='member-queries')return memberQueriesApi(request,{...m,role:'member'},withAuditActor(sql,m));
 if(['supplement-image','supplements','supplement-cart','supplement-orders','payment-info'].includes(action))return commerceApi(action,request,{...m,role:'member'},withAuditActor(sql,m));
 if(['videos','video-stream'].includes(action))return videoApi(action,request,{...m,role:'member'},sql);
 if(action==='member-time-calendar')return gymTimeCalendar(request,{...m,role:'member'},sql);
 if(action==='me'&&request.method==='GET')return reply(profile(m));
 if(action==='member-pass'&&request.method==='GET'){const url=new URL(request.url);url.searchParams.set('id',String(m.id));return gatePassApi('gate-pass',new Request(url),{role:'admin',id:m.admin_id},sql);}
 return reply({error:'Member access is limited to your own pass'},403);
}
