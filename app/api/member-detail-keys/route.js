import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {memberDetailKeysApi} from '../../../lib/member-detail-keys-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request){try{const sql=database(),session=await resolveSessionAccess(request,sql);if(session.error)return Response.json({error:session.error},{status:session.status});return await memberDetailKeysApi(request,session.user,sql);}catch{return Response.json({error:'Unable to load or save member keys. Please retry.'},{status:503});}}
export const GET=handle;
export const POST=handle;
