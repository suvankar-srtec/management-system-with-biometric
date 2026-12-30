import {adminPasswordVaultConfigured,sealAdminPassword,openAdminPassword} from './admin-password-vault.mjs';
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
 if(body.action==='reveal'){
  if(Object.keys(body).some(key=>!['id','action'].includes(key)))return reply({error:'Invalid reveal request'},400);
  if(!adminPasswordVaultConfigured())return reply({error:'Password reveal is not configured'},409);
  try{const [stored]=await sql`SELECT v.ciphertext,v.password_hash FROM admin_password_vault v JOIN users u ON u.id=v.admin_id AND u.password=v.password_hash WHERE v.admin_id=${body.id} AND u.role='admin' AND u.archived_at IS NULL`;
   if(!stored)return reply({error:'Original password unavailable. Reset it once to enable reveal.'},409);
   const original=openAdminPassword(stored.ciphertext,body.id,stored.password_hash);
   await sql`INSERT INTO audit_records(admin_id,actor_id,actor_user_id,actor_name,source_table,entity,record_id,operation) VALUES(${body.id},${user.id},${user.public_id},${user.name||'Superadmin'},'admin_password_vault','Admin password',${String(body.id)},'REVEAL')`;
   return reply({password:original});
  }catch{return reply({error:'Unable to reveal password'},503);}
 }
 if(body.action!==undefined)return reply({error:'Invalid password action'},400);
 if(typeof body.password!=='string'||!body.password.length)return reply({error:'Enter a password'},400);
 if(body.password!==body.confirmPassword)return reply({error:'Passwords do not match'},400);
 const password=await hashPassword(body.password);
 // The account change and invalidation of sessions/reset links commit together.
 // Only active admin records can be targeted, including when a record changes mid-request.
 const encrypted=adminPasswordVaultConfigured()?sealAdminPassword(body.password,body.id,password):null;
 const rows=encrypted?await sql`WITH updated AS (
  UPDATE users SET password=${password},password_ready=TRUE WHERE id=${body.id} AND role='admin' AND archived_at IS NULL RETURNING id
 ),saved_copy AS (
  INSERT INTO admin_password_vault(admin_id,password_hash,ciphertext) SELECT id,${password},${encrypted} FROM updated ON CONFLICT(admin_id) DO UPDATE SET password_hash=excluded.password_hash,ciphertext=excluded.ciphertext,updated_at=now()
 ),revoked AS (DELETE FROM sessions WHERE user_id IN(SELECT id FROM updated)),invalidated AS (DELETE FROM phone_otp_challenges WHERE user_id IN(SELECT id FROM updated)) SELECT id FROM updated`:await sql`WITH updated AS (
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
