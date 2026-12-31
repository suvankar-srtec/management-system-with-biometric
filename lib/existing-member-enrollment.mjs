// Uses the same device lock as new-account enrollment. It never allocates a new
// public ID or reads/copies fingerprint templates.
export async function startExistingMemberEnrollment(sql,{hash,deviceId,gym,actor,branch,memberId,method='fingerprint'}){
 if(!['fingerprint','face'].includes(method))throw Error('Invalid enrollment method');
 const results=await sql.transaction([
  sql`SELECT pg_advisory_xact_lock(8941,${deviceId})`,
  sql`WITH target AS MATERIALIZED (
   SELECT m.public_id AS pin,d.id AS device_id,d.location_id FROM members m JOIN biometric_devices d ON d.admin_id=m.admin_id AND d.location_id=m.location_id
   WHERE m.id=${memberId} AND m.admin_id=${gym} AND m.archived_at IS NULL AND d.id=${deviceId} AND d.enabled AND d.remote_enrollment_enabled
   AND (m.status='Active' AND m.valid_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND m.valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date
    OR m.status='Inactive' AND NOT EXISTS(SELECT 1 FROM membership_assignments history WHERE history.member_id=m.id))
   AND gym_subscription_active(m.admin_id) AND gym_account_enabled(m.admin_id)
   AND (${method!=='face'} OR COALESCE(to_jsonb(d)->'capabilities'->'methods'->>'face','false')='true')
   AND (${method!=='face'} OR NOT COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE))
   AND NOT EXISTS(SELECT 1 FROM biometric_vault_jobs v WHERE v.device_id=d.id AND v.subject_kind='member' AND v.subject_id=m.id AND v.state<>'complete')
   AND (${branch===null} OR m.location_id=${branch}) AND m.public_id ~ '^[A-Za-z0-9_-]{1,24}$'
   AND NOT EXISTS(SELECT 1 FROM biometric_mappings b WHERE b.device_id=d.id AND (b.member_id=m.id OR b.pin=m.public_id))
  ), added AS (
   INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin,account_prefix)
   SELECT ${hash},t.device_id,${gym},t.location_id,${actor},'member',t.pin,'ME' FROM target t
   WHERE NOT EXISTS(SELECT 1 FROM biometric_enrollments e WHERE e.device_id=t.device_id AND e.used_at IS NULL AND e.expires_at>now()
    AND (NOT EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=e.token_hash) OR EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=e.token_hash AND (j.expires_at>now() AND j.return_code IS NULL OR j.return_code=0))))
   ON CONFLICT(token_hash) DO NOTHING RETURNING token_hash,device_id,pin
  ), queued AS (INSERT INTO biometric_remote_jobs(token_hash,device_id,pin,enrollment_method) SELECT token_hash,device_id,pin,${method} FROM added RETURNING id,pin)
  SELECT pin FROM queued UNION ALL SELECT e.pin FROM biometric_enrollments e JOIN target t ON t.device_id=e.device_id AND t.pin=e.pin JOIN biometric_remote_jobs j ON j.token_hash=e.token_hash
   WHERE e.token_hash=${hash} AND e.admin_id=${gym} AND e.requested_by=${actor} AND e.kind='member' AND e.account_prefix='ME' AND e.used_at IS NULL AND e.expires_at>now() AND j.expires_at>now() AND j.return_code IS NULL LIMIT 1`
 ]);
 return results[1]?.[0]||null;
}

export function existingEnrollmentIssue(state={}){
 if(!state.member_found)return {code:'MEMBER_CHANGED',error:'This member is no longer available in your organization. Close the editor and reopen the member.'};
 if(state.member_eligible===false)return {code:'MEMBERSHIP_RENEWAL_REQUIRED',error:'This membership is expired or inactive. Renew or reactivate it before enrolling again.'};
 if(!state.reader_found)return {code:'DEVICE_ASSIGNMENT_CHANGED',error:'This reader is not assigned to the member branch. Check its branch assignment in Device info.'};
 if(!state.reader_enabled||!state.remote_enabled)return {code:'DEVICE_ENROLLMENT_DISABLED',error:'Remote enrollment is not enabled on this reader. Check its Device info settings.'};
 if(!state.organization_enabled)return {code:'ORGANIZATION_DISABLED',error:'The organization account or subscription is inactive.'};
 if(!state.valid_pin)return {code:'DEVICE_USER_ID_INVALID',error:'The saved Member ID is not supported by this reader. Contact your administrator.'};
 if(state.face_unsupported)return {code:'FACE_UNSUPPORTED',error:'This reader does not support face registration. Select Fingerprint.'};
 if(state.face_unknown)return {code:'FACE_CAPABILITIES_UNKNOWN',error:'This reader has not reported face support. Refresh Device info after the reader reconnects.'};
 if(state.face_guard_review)return {code:'FACE_EXPIRY_GUARD_REVIEW_REQUIRED',error:'This reader uses fingerprint-only expiry restoration. Face enrollment needs a compatible expiry workflow before it can be enabled.'};
 if(state.lifecycle_pending)return {code:'BIOMETRIC_LIFECYCLE_PENDING',error:'A saved fingerprint backup, removal or restoration is still pending. Keep the receiver online and retry after it completes.'};
 if(state.linked)return {code:'BIOMETRIC_ALREADY_LINKED',error:'Enacsys still has a saved biometric link for this member or User ID. Deleting the user on the reader does not remove that link. Its saved mapping must be checked before re-enrollment.'};
 if(state.device_busy)return {code:'DEVICE_ENROLLMENT_BUSY',error:'Another registration is still using this reader. Close the other enrollment form or wait for it to expire, then retry.'};
 return {code:'ENROLLMENT_READY',error:null};
}
export async function diagnoseExistingMemberEnrollment(sql,{deviceId,gym,branch=null,memberId,method='fingerprint'}){
 const [state]=await sql`WITH target AS (SELECT id,admin_id,location_id,public_id,status,valid_from,valid_to FROM members WHERE id=${memberId} AND admin_id=${gym} AND archived_at IS NULL AND (${branch===null} OR location_id=${branch})), reader AS (SELECT d.* FROM biometric_devices d JOIN target m ON d.admin_id=m.admin_id AND d.location_id=m.location_id WHERE d.id=${deviceId})
 SELECT EXISTS(SELECT 1 FROM target) AS member_found,EXISTS(SELECT 1 FROM target m WHERE m.status='Active' AND m.valid_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND m.valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date OR m.status='Inactive' AND NOT EXISTS(SELECT 1 FROM membership_assignments history WHERE history.member_id=m.id)) AS member_eligible,EXISTS(SELECT 1 FROM reader) AS reader_found,
 COALESCE((SELECT enabled FROM reader),FALSE) AS reader_enabled,COALESCE((SELECT remote_enrollment_enabled FROM reader),FALSE) AS remote_enabled,
 gym_subscription_active(${gym}) AND gym_account_enabled(${gym}) AS organization_enabled,
 COALESCE((SELECT public_id ~ '^[A-Za-z0-9_-]{1,24}$' FROM target),FALSE) AS valid_pin,
 ${method==='face'} AND COALESCE((SELECT capabilities->'methods'->>'face' FROM reader),'unknown')='false' AS face_unsupported,
 ${method==='face'} AND COALESCE((SELECT capabilities->'methods'->>'face' FROM reader),'unknown') NOT IN ('true','false') AS face_unknown,
 ${method==='face'} AND COALESCE((SELECT (to_jsonb(reader)->>'member_expiry_guard')::boolean FROM reader),FALSE) AS face_guard_review,
 EXISTS(SELECT 1 FROM biometric_vault_jobs v JOIN reader d ON d.id=v.device_id JOIN target m ON m.id=v.subject_id WHERE v.subject_kind='member' AND v.state<>'complete') AS lifecycle_pending,
 EXISTS(SELECT 1 FROM biometric_mappings b JOIN reader d ON d.id=b.device_id JOIN target m ON b.member_id=m.id OR b.pin=m.public_id) AS linked,
 EXISTS(SELECT 1 FROM biometric_enrollments e JOIN reader d ON d.id=e.device_id WHERE e.used_at IS NULL AND e.expires_at>now() AND (NOT EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=e.token_hash) OR EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=e.token_hash AND (j.expires_at>now() AND j.return_code IS NULL OR j.return_code=0)))) AS device_busy`;
 return {state:state||{},...existingEnrollmentIssue(state)};
}
