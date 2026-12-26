import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {hashPassword} from './password.mjs';
import {canUseFeature} from './organization-access.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function companyPasswordApi(request,user,sql){
 if(user?.role!=='admin'||!Number.isSafeInteger(user.id))return reply({error:'Company admin access required'},403);
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 if(!sameRequestOrigin(request)||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request origin or content type'},403);
 let body;try{body=await boundedJson(request,4096);}catch{return reply({error:'Invalid password request'},400);}
 if(!body||!['member','staff'].includes(body.kind)||!Number.isSafeInteger(body.id)||body.id<1||body.id>2147483647)return reply({error:'Select a valid account'},400);
 if(typeof body.password!=='string'||!body.password.length)return reply({error:'Enter a password'},400);
 if(body.password!==body.confirmPassword)return reply({error:'Passwords do not match'},400);
 const members=canUseFeature(user,'members'),managers=canUseFeature(user,'managers'),employees=canUseFeature(user,'employees');
 if(body.kind==='member'&&!members||body.kind==='staff'&&!managers&&!employees)return reply({error:'Account management is not enabled'},403);
 const password=await hashPassword(body.password);
 // Scope the UPDATE itself, rather than trusting a client ID or an earlier lookup.
 const rows=body.kind==='member'?await sql`WITH updated AS (
  UPDATE members SET password=${password},password_ready=TRUE
  WHERE id=${body.id} AND admin_id=${user.id} AND archived_at IS NULL RETURNING id
 ), revoked AS (DELETE FROM member_sessions WHERE user_id IN(SELECT id FROM updated)),
 invalidated AS (DELETE FROM member_otp_challenges WHERE user_id IN(SELECT id FROM updated))
 SELECT id FROM updated`:await sql`WITH updated AS (
  UPDATE users SET password=${password},password_ready=TRUE
  WHERE id=${body.id} AND created_by=${user.id} AND archived_at IS NULL
  AND (role='manager' AND ${managers} OR role='supervisor' AND ${employees}) RETURNING id
 ), revoked AS (DELETE FROM sessions WHERE user_id IN(SELECT id FROM updated)),
 invalidated AS (DELETE FROM phone_otp_challenges WHERE user_id IN(SELECT id FROM updated))
 SELECT id FROM updated`;
 return rows.length?reply({saved:true,id:rows[0].id}):reply({error:'Account not found in your company'},404);
}
