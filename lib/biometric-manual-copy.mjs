import {templateSnapshot,snapshotDigest,openTemplate,sealTemplate,vaultContext} from './biometric-template-vault.mjs';
import {tokenHash} from './password.mjs';
// Only a confirmed source backup can produce a destination restore. The source
// mapping, user and fingerprint remain intact throughout this copy operation.
export async function finishManualCopy(sql,job,source,leaseToken){
 const [target]=await sql`SELECT id,serial,admin_id,location_id FROM biometric_devices WHERE id=${job.copy_target_device_id} AND admin_id=${job.admin_id} AND location_id=${job.location_id} AND enabled=TRUE AND id<>${job.device_id}`;
 if(!target)throw Error('TARGET_DEVICE_UNAVAILABLE');
 const [backup]=await sql`SELECT ciphertext,digest,mobile_snapshot FROM biometric_template_backups WHERE device_id=${job.device_id} AND pin=${job.pin} AND admin_id=${job.admin_id} AND location_id=${job.location_id} AND subject_kind=${job.subject_kind} AND subject_id=${job.subject_id}`;
 if(!backup)throw Error('SOURCE_BACKUP_UNAVAILABLE');
 const original=templateSnapshot(openTemplate(backup.ciphertext,vaultContext(job)),{serial:source.serial,pin:job.pin});
 if(!original.fingers.length||!original.profile.enabled||snapshotDigest(original)!==backup.digest)throw Error('SOURCE_FINGERPRINT_UNAVAILABLE');
 const context={...job,device_id:target.id},snapshot=templateSnapshot({...original,serial:target.serial,profile:{...original.profile,password:'',card:'0'}},{serial:target.serial,pin:job.pin});
 const ciphertext=sealTemplate(snapshot,vaultContext(context)),digest=snapshotDigest(snapshot);
 const rows=await sql`WITH valid AS (
  SELECT q.* FROM biometric_vault_jobs q JOIN biometric_devices s ON s.id=q.device_id AND s.admin_id=q.admin_id AND s.location_id=q.location_id
  JOIN biometric_devices t ON t.id=q.copy_target_device_id AND t.admin_id=q.admin_id AND t.location_id=q.location_id
  WHERE q.id=${job.id} AND q.state='leased' AND q.lease_hash=${tokenHash(leaseToken)} AND q.lease_until>now() AND q.backup_saved=TRUE
  AND s.enabled AND t.enabled AND q.operation='backup' AND q.device_id<>t.id AND biometric_restore_eligible(q.subject_kind,q.subject_id)
  AND gym_subscription_active(q.admin_id) AND gym_account_enabled(q.admin_id)
  AND EXISTS(SELECT 1 FROM biometric_template_backups b WHERE b.device_id=q.device_id AND b.pin=q.pin AND b.admin_id=q.admin_id AND b.subject_kind=q.subject_kind AND b.subject_id=q.subject_id AND b.digest=${backup.digest})
 ), mapping AS (
  INSERT INTO biometric_mappings(device_id,pin,admin_id,location_id,member_id,user_id,manual_copy)
  SELECT copy_target_device_id,pin,admin_id,location_id,CASE WHEN subject_kind='member' THEN subject_id END,CASE WHEN subject_kind='staff' THEN subject_id END,TRUE FROM valid
  ON CONFLICT(device_id,pin) DO UPDATE SET pin=biometric_mappings.pin
  WHERE biometric_mappings.admin_id=excluded.admin_id AND biometric_mappings.location_id=excluded.location_id AND biometric_mappings.member_id IS NOT DISTINCT FROM excluded.member_id AND biometric_mappings.user_id IS NOT DISTINCT FROM excluded.user_id RETURNING *
 ), saved AS (
  INSERT INTO biometric_template_backups(device_id,pin,admin_id,location_id,subject_kind,subject_id,mobile_snapshot,ciphertext,fingerprint_count,digest)
  SELECT m.device_id,m.pin,m.admin_id,m.location_id,v.subject_kind,v.subject_id,${backup.mobile_snapshot},${ciphertext},${snapshot.fingers.length},${digest} FROM mapping m JOIN valid v ON m.device_id=v.copy_target_device_id AND m.pin=v.pin
  ON CONFLICT(device_id,pin) DO UPDATE SET ciphertext=excluded.ciphertext,fingerprint_count=excluded.fingerprint_count,digest=excluded.digest,mobile_snapshot=excluded.mobile_snapshot,updated_at=now()
  WHERE biometric_template_backups.admin_id=excluded.admin_id AND biometric_template_backups.subject_kind=excluded.subject_kind AND biometric_template_backups.subject_id=excluded.subject_id
  AND (biometric_template_backups.digest=excluded.digest OR biometric_template_backups.fingerprint_count=0) RETURNING *
 ), queued AS (
  INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation,backup_saved,copy_source_job_id)
  SELECT b.device_id,b.pin,b.admin_id,b.location_id,b.subject_kind,b.subject_id,'restore',TRUE,v.id FROM saved b JOIN valid v ON b.device_id=v.copy_target_device_id AND b.pin=v.pin
  ON CONFLICT(copy_source_job_id) WHERE copy_source_job_id IS NOT NULL DO UPDATE SET copy_source_job_id=excluded.copy_source_job_id RETURNING id
 ) UPDATE biometric_vault_jobs SET state='complete',completed_at=now(),lease_hash=NULL,lease_until=NULL,error_code=NULL
 WHERE id=${job.id} AND id IN(SELECT id FROM valid) AND EXISTS(SELECT 1 FROM queued) RETURNING id`;
 if(!rows.length)throw Error('MANUAL_COPY_NOT_QUEUED');
 return {completed:true,copyQueued:true};
}
