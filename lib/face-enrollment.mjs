export async function startFaceEnrollment(sql,{hash,deviceId,gym,actor,kind,branch,prefix}){
 const results=await sql.transaction([
  sql`SELECT pg_advisory_xact_lock(8941,${deviceId})`,
  sql`SELECT start_account_biometric_enrollment(${hash},${deviceId},${gym},${actor},${kind},${branch},${prefix}) AS started
   WHERE EXISTS(SELECT 1 FROM biometric_devices d WHERE d.id=${deviceId} AND d.admin_id=${gym} AND d.enabled AND d.remote_enrollment_enabled AND d.released_at IS NULL
   AND COALESCE(to_jsonb(d)->'capabilities'->'methods'->>'face','false')='true' AND NOT COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE) FOR SHARE)`,
  sql`UPDATE biometric_remote_jobs j SET enrollment_method='face' FROM biometric_enrollments t,biometric_devices d
   WHERE j.token_hash=${hash} AND t.token_hash=j.token_hash AND j.device_id=${deviceId} AND t.admin_id=${gym} AND t.requested_by=${actor}
   AND t.kind=${kind} AND t.account_prefix=${prefix} AND t.used_at IS NULL AND t.expires_at>now() AND j.expires_at>now() AND j.return_code IS NULL
   AND d.id=j.device_id AND d.admin_id=${gym} AND d.enabled AND d.remote_enrollment_enabled AND d.released_at IS NULL
   AND COALESCE(to_jsonb(d)->'capabilities'->'methods'->>'face','false')='true' AND NOT COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE)
   AND (j.dispatched_at IS NULL OR j.enrollment_method='face') RETURNING j.pin`
 ]);
 return results[2]?.[0]||null;
}
