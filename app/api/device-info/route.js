import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {deviceInfoApi} from '../../../lib/device-info-api.js';
import {withAuditActor} from '../../../lib/audit-database.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request){
 try{
  const sql=database(),session=await resolveSessionAccess(request,sql,{light:true});
  if(session.error)return Response.json({error:session.error},{status:session.status,headers:{'Cache-Control':'no-store'}});
  return await deviceInfoApi(request,session.user,withAuditActor(sql,session.user));
 }catch{ return Response.json({error:'Unable to load device information. Please retry.'},{status:503,headers:{'Cache-Control':'no-store'}}); }
}
export const GET=handle;
export const PATCH=handle;
