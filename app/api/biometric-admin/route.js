import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {withAuditActor} from '../../../lib/audit-database.mjs';
import {biometricAdminApi} from '../../../lib/biometric-admin-api.js';
import {after} from 'next/server';
import {notifyBiometricWorker} from '../../../lib/biometric-wake.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request){
 try{
  const sql=database(),session=await resolveSessionAccess(request,sql);
  if(session.error)return Response.json({error:session.error},{status:session.status,headers:{'Cache-Control':'no-store'}});
  const result=await biometricAdminApi(request,session.user,withAuditActor(sql,session.user));
  if(result.ok&&request.method==='POST')after(()=>notifyBiometricWorker());
  return result;
 }catch(error){console.error('Biometric authorization failed',{code:error.code||'AUTH_FAILED'});return Response.json({error:'Biometric setup unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
export const GET=handle;
export const POST=handle;
