import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {withAuditActor} from '../../../lib/audit-database.mjs';
import {biometricEnrollmentApi} from '../../../lib/biometric-enrollment-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request){try{const sql=database(),session=await resolveSessionAccess(request,sql);if(session.error)return Response.json({error:session.error},{status:session.status});return biometricEnrollmentApi(request,session.user,withAuditActor(sql,session.user));}catch{return Response.json({error:'Fingerprint verification is unavailable'},{status:503});}}
export const GET=handle;
export const POST=handle;
