import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {withAuditActor} from '../../../lib/audit-database.mjs';
import {companyDevicesApi} from '../../../lib/company-devices-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request){
 try{const sql=database(),session=await resolveSessionAccess(request,sql);if(session.error)return Response.json({error:session.error},{status:session.status,headers:{'Cache-Control':'no-store'}});return await companyDevicesApi(request,session.user,withAuditActor(sql,session.user));}
 catch{return Response.json({error:'Device management unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
export const GET=handle;
export const POST=handle;
export const PATCH=handle;
