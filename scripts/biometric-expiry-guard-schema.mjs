export function expiryGuardDDL(sql){return [
 sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS member_expiry_guard BOOLEAN NOT NULL DEFAULT FALSE`,
 sql`ALTER TABLE biometric_vault_jobs ADD COLUMN IF NOT EXISTS expiry_guard BOOLEAN NOT NULL DEFAULT FALSE`,
 sql`CREATE OR REPLACE FUNCTION reconcile_member_expiry_guard(reader INTEGER) RETURNS VOID LANGUAGE plpgsql AS $fn$
 BEGIN
  PERFORM id FROM biometric_devices WHERE id=reader AND enabled AND released_at IS NULL AND member_expiry_guard AND gym_subscription_active(admin_id) AND gym_account_enabled(admin_id) FOR UPDATE;
  IF NOT FOUND THEN RETURN;END IF;
  UPDATE biometric_vault_jobs q SET state='complete',completed_at=now(),error_code='MEMBER_RENEWED',lease_hash=NULL,lease_until=NULL
   WHERE q.device_id=reader AND q.expiry_guard AND q.operation='remove' AND (q.state='queued' OR q.state='leased' AND q.lease_until<now()) AND biometric_restore_eligible('member',q.subject_id);
  UPDATE biometric_vault_jobs q SET state='complete',completed_at=now(),error_code='MEMBER_EXPIRED',lease_hash=NULL,lease_until=NULL
   WHERE q.device_id=reader AND q.expiry_guard AND q.operation='restore' AND (q.state='queued' OR q.state='leased' AND q.lease_until<now()) AND NOT biometric_restore_eligible('member',q.subject_id);
  INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation,expiry_guard)
   SELECT m.device_id,m.pin,m.admin_id,m.location_id,'member',p.id,
    CASE WHEN biometric_restore_eligible('member',p.id) THEN 'restore' ELSE 'remove' END,TRUE
   FROM biometric_mappings m JOIN members p ON p.id=m.member_id AND p.admin_id=m.admin_id AND p.location_id=m.location_id
   LEFT JOIN LATERAL(SELECT operation,backup_saved,state,error_code FROM biometric_vault_jobs j WHERE j.device_id=m.device_id AND j.pin=m.pin AND j.copy_target_device_id IS NULL AND j.copy_source_job_id IS NULL ORDER BY j.id DESC LIMIT 1) latest ON TRUE
   WHERE m.device_id=reader AND p.archived_at IS NULL AND (
    NOT biometric_restore_eligible('member',p.id) AND (latest.operation IS DISTINCT FROM 'remove' OR latest.operation='remove' AND latest.state='complete' AND latest.error_code='MEMBER_RENEWED')
    OR biometric_restore_eligible('member',p.id) AND latest.operation='remove' AND latest.backup_saved
     AND EXISTS(SELECT 1 FROM biometric_template_backups b WHERE b.device_id=m.device_id AND b.pin=m.pin AND b.subject_kind='member' AND b.subject_id=p.id AND b.fingerprint_count>0)
   );
 END $fn$`
];}
