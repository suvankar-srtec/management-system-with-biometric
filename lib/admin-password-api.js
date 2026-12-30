import {isMainSuperadmin} from './user-permissions.mjs';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {hashPassword} from './password.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function adminPasswordApi(request,user,sql){
 if(!isMainSuperadmin({role:user?.role,userId:user?.public_id}))return reply({error:'Only superadmin can set admin passwords'},403);
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 if(!sameRequestOrigin(request)||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request origin or content type'},403);
 let body;try{body=await boundedJson(request,4096);}catch{return reply({error:'Invalid password request'},400);}
 if(!body||!Number.isSafeInteger(body.id)||body.id<1||body.id>2147483647)return reply({error:'Select a valid administrator'},400);
 if(body.action!==undefined)return reply({error:'Invalid password action'},400);
 if(typeof body.password!=='string'||!body.password.length)return reply({error:'Enter a password'},400);
 if(body.password!==body.confirmPassword)return reply({error:'Passwords do not match'},400);
 const password=await hashPassword(body.password);
 // The account change and invalidation of sessions/reset links commit together.
 // Only active admin records can be targeted, including when a record changes mid-request.
 const rows=await sql`WITH updated AS (
  UPDATE users SET password=${password},password_ready=TRUE
  WHERE id=${body.id} AND role='admin' AND archived_at IS NULL RETURNING id
 ), revoked AS (
  DELETE FROM sessions WHERE user_id IN(SELECT id FROM updated)
 ), invalidated AS (
  DELETE FROM phone_otp_challenges WHERE user_id IN(SELECT id FROM updated)
 ) SELECT id FROM updated`;
 if(!rows.length)return reply({error:'Administrator not found'},404);
 return reply({saved:true,id:rows[0].id});
}
