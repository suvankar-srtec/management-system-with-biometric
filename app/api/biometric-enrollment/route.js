import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {withAuditActor} from '../../../lib/audit-database.mjs';
import {biometricEnrollmentApi} from '../../../lib/biometric-enrollment-api.js';
import {after} from 'next/server';
import {notifyBiometricWorker} from '../../../lib/biometric-wake.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request){try{const sql=database(),session=await resolveSessionAccess(request,sql);if(session.error)return Response.json({error:session.error},{status:session.status});const result=await biometricEnrollmentApi(request,session.user,withAuditActor(sql,session.user));if(result.enrollmentQueued)after(()=>notifyBiometricWorker());return result;}catch{return Response.json({error:'Fingerprint verification is unavailable'},{status:503});}}
export const GET=handle;
export const POST=handle;
