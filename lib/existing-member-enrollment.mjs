// Uses the same device lock as new-account enrollment. It never allocates a new
// public ID or reads/copies fingerprint templates.
export async function startExistingMemberEnrollment(sql,{hash,deviceId,gym,actor,branch,memberId,method='fingerprint'}){
 if(!['fingerprint','face'].includes(method))throw Error('Invalid enrollment method');
 const results=await sql.transaction([
  sql`SELECT pg_advisory_xact_lock(8941,${deviceId})`,
  sql`WITH target AS MATERIALIZED (
   SELECT m.public_id AS pin,d.id AS device_id,d.location_id FROM members m JOIN biometric_devices d ON d.admin_id=m.admin_id AND d.location_id=m.location_id
   WHERE m.id=${memberId} AND m.admin_id=${gym} AND m.archived_at IS NULL AND d.id=${deviceId} AND d.enabled AND d.remote_enrollment_enabled
   AND m.status='Active' AND m.valid_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND m.valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date
   AND gym_subscription_active(m.admin_id) AND gym_account_enabled(m.admin_id)
   AND (${method!=='face'} OR COALESCE(to_jsonb(d)->'capabilities'->'methods'->>'face','unknown')<>'false')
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
