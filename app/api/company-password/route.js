import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {withAuditActor} from '../../../lib/audit-database.mjs';
import {companyPasswordApi} from '../../../lib/company-password-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request){
 try{
  const sql=database(),session=await resolveSessionAccess(request,sql);
  if(session.error)return Response.json({error:session.error},{status:session.status,headers:{'Cache-Control':'no-store'}});
  return await companyPasswordApi(request,session.user,withAuditActor(sql,session.user));
 }catch{return Response.json({error:'Unable to save the password. Please retry.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
