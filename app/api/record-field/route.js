import {after} from 'next/server';
import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {withAuditActor} from '../../../lib/audit-database.mjs';
import {boundedJson} from '../../../lib/biometric-events.mjs';
import {sameRequestOrigin} from '../../../lib/request-origin.mjs';
import {recordFieldApi} from '../../../lib/record-field-api.js';
import {subscriptionError} from '../../../lib/gym-subscription.mjs';
import {biometricEnrollmentError} from '../../../lib/biometric-enrollment.mjs';
import {notifyBiometricWorker} from '../../../lib/biometric-wake.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function PATCH(request){
 const reply=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!sameRequestOrigin(request)||!request.headers.get('content-type')?.includes('application/json'))return reply({error:'Invalid request origin or content type'},403);
 try{
  const sql=database(),session=await resolveSessionAccess(request,sql);if(session.error)return reply({error:session.error,code:session.code},session.status);
  const body=await boundedJson(request,3000000),response=await recordFieldApi(body,session.user,withAuditActor(sql,session.user),{sessionToken:request.cookies.get('session')?.value||''});
  if(response.ok&&['name','biometricEnrollment','organizationAccess','locationName','membership'].includes(body.field))after(()=>notifyBiometricWorker());
  return response;
 }catch(error){
  if(error.message==='Request too large')return reply({error:'Upload an image up to 2 MB'},413);
  if(error.message==='Request body required')return reply({error:'Enter a field value'},400);
  if(error.fieldValidation)return reply({error:error.message},400);
  if(error.message==='BRANCH_PHONE_IN_USE'||error.constraint==='account_branch_phone')return reply({error:'Number already used'},409);
  const subscription=subscriptionError(error);if(subscription)return reply({error:subscription},409);
  const enrollment=biometricEnrollmentError(error);if(enrollment)return reply(enrollment,409);
  if(error.message==='INVALID_PICTURE')return reply({error:'Choose a valid JPG, PNG or WebP picture up to 2 MB'},400);
  if(['INVALID_GYM_LOCATION','GYM_LOCATION_REQUIRED'].includes(error.message))return reply({error:'Select a valid location in this organization'},400);
  if(error.message?.startsWith('Limits must')||error.message?.startsWith('Unknown organization')||error.message?.startsWith('Invalid')||error.message?.startsWith('Enter ')||error.message?.startsWith('Select ')||error.message?.includes('must remain enabled')||error.message?.includes('Subscription end date'))return reply({error:error.message},400);
  if(error.code==='23505')return reply({error:'This value is already used'},409);
  if(error instanceof SyntaxError||error.code==='22P02')return reply({error:'Enter a valid value'},400);
  console.error('Field save failed',{code:error.code||'SAVE_FAILED'});return reply({error:'Unable to confirm this change. Please retry.'},503);
 }
}
