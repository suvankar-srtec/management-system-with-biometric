import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {branchPhoneCheckApi} from '../../../lib/branch-phone-check-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request){try{const sql=database(),session=await resolveSessionAccess(request,sql);if(session.error)return Response.json({error:session.error},{status:session.status});return await branchPhoneCheckApi(request,session.user,sql);}catch{return Response.json({error:'Unable to check this mobile number. Retry before creating the account.'},{status:503});}}
