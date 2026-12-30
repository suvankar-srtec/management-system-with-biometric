import {randomBytes} from 'node:crypto';
import {tokenHash} from './password.mjs';
import {boundedJson} from './biometric-events.mjs';
import {templateSnapshot,snapshotDigest,sealTemplate,openTemplate,vaultContext,vaultKey} from './biometric-template-vault.mjs';
import {finishManualCopy} from './biometric-manual-copy.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function biometricVaultApi(request,device,sql){
 try{
  vaultKey();
  const body=await boundedJson(request,280*1024);
  if(body.action==='claim'){
   if(device.member_expiry_guard===true)await sql`SELECT reconcile_member_expiry_guard(${device.id})`;
   const restoreOnly=body.restoreOnly===true;
   const archivedRemoval=restoreOnly&&body.archivedRemoval===true;
   const manualCopy=restoreOnly&&body.manualCopy===true;
   if(restoreOnly&&!archivedRemoval&&(device.enabled===false||device.allowed===false))return reply({job:null});
   const lease=randomBytes(32).toString('hex');
   const [job]=await sql`WITH cancelled AS (
    UPDATE biometric_vault_jobs q SET state='complete',completed_at=now(),error_code='ACCOUNT_ARCHIVED',lease_hash=NULL,lease_until=NULL
    WHERE q.device_id=${device.id} AND q.admin_id=${device.admin_id} AND q.location_id=${device.location_id}
    AND (q.copy_target_device_id IS NOT NULL OR q.copy_source_job_id IS NOT NULL) AND q.operation IN('backup','restore')
    AND (q.state='queued' OR q.state='leased' AND q.lease_until<now())
    AND (q.subject_kind='member' AND EXISTS(SELECT 1 FROM members p WHERE p.id=q.subject_id AND p.archived_at IS NOT NULL)
     OR q.subject_kind='staff' AND EXISTS(SELECT 1 FROM users p WHERE p.id=q.subject_id AND p.archived_at IS NOT NULL)) RETURNING q.id
   ), superseded AS (
    UPDATE biometric_vault_jobs old SET state='complete',completed_at=now(),error_code='SUPERSEDED_BY_NEWER_STATE',lease_hash=NULL,lease_until=NULL
    WHERE ${restoreOnly} AND old.copy_target_device_id IS NULL AND old.copy_source_job_id IS NULL AND old.device_id=${device.id} AND old.admin_id=${device.admin_id} AND old.location_id=${device.location_id} AND (old.state='queued' OR old.state='leased' AND old.lease_until<now()) AND old.operation IN('remove','restore','backup')
    AND EXISTS(SELECT 1 FROM biometric_vault_jobs latest WHERE latest.device_id=old.device_id AND latest.pin=old.pin AND latest.subject_kind=old.subject_kind AND latest.subject_id=old.subject_id AND latest.id>old.id AND latest.operation='restore' AND latest.state='queued' AND biometric_restore_eligible(latest.subject_kind,latest.subject_id)
     AND NOT EXISTS(SELECT 1 FROM biometric_vault_jobs newer WHERE newer.device_id=latest.device_id AND newer.pin=latest.pin AND newer.id>latest.id)) RETURNING old.id
   ), candidate AS (
    SELECT q.id FROM biometric_vault_jobs q JOIN biometric_mappings m ON m.device_id=q.device_id AND m.pin=q.pin AND m.admin_id=q.admin_id AND m.location_id=q.location_id AND (q.subject_kind='member' AND m.member_id=q.subject_id OR q.subject_kind='staff' AND m.user_id=q.subject_id)
    WHERE q.device_id=${device.id} AND q.admin_id=${device.admin_id} AND q.location_id=${device.location_id} AND q.state<>'complete' AND q.next_attempt_at<=now() AND (q.lease_until IS NULL OR q.lease_until<now())
    AND (${!restoreOnly} OR q.operation='restore' OR ${archivedRemoval} AND q.operation='remove' AND (
     q.subject_kind='member' AND EXISTS(SELECT 1 FROM members p WHERE p.id=q.subject_id AND p.admin_id=q.admin_id AND (p.archived_at IS NOT NULL OR ${device.member_expiry_guard===true} AND COALESCE(to_jsonb(q)->>'expiry_guard','false')='true' AND NOT biometric_restore_eligible('member',p.id)))
     OR q.subject_kind='staff' AND EXISTS(SELECT 1 FROM users p WHERE p.id=q.subject_id AND p.archived_at IS NOT NULL))
     OR ${manualCopy} AND q.operation='backup' AND q.copy_target_device_id IS NOT NULL AND ${device.enabled!==false&&device.allowed!==false} AND biometric_restore_eligible(q.subject_kind,q.subject_id))
    AND (q.operation<>'restore' OR ${device.enabled!==false&&device.allowed!==false} AND biometric_restore_eligible(q.subject_kind,q.subject_id))
    AND NOT EXISTS(SELECT 1 FROM biometric_vault_jobs prior WHERE prior.device_id=q.device_id AND prior.pin=q.pin AND prior.id<q.id AND prior.state<>'complete' AND prior.id NOT IN(SELECT id FROM superseded) AND prior.id NOT IN(SELECT id FROM cancelled)
     AND NOT ((${archivedRemoval} AND q.operation='remove' OR ${manualCopy} AND q.operation='backup' AND q.copy_target_device_id IS NOT NULL) AND prior.operation='backup' AND prior.copy_target_device_id IS NULL AND (prior.lease_until IS NULL OR prior.lease_until<now())))
    AND NOT EXISTS(SELECT 1 FROM biometric_remote_jobs r WHERE r.device_id=q.device_id AND r.dispatched_at IS NOT NULL AND r.return_code IS NULL AND r.expires_at>now())
    ORDER BY q.id FOR UPDATE OF q SKIP LOCKED LIMIT 1
   ) UPDATE biometric_vault_jobs q SET state='leased',lease_hash=${tokenHash(lease)},lease_until=now()+interval '2 minutes',attempts=attempts+1,error_code=NULL FROM candidate WHERE q.id=candidate.id RETURNING q.*`;
   if(!job)return reply({job:null});
   const context=vaultContext(job);
   let snapshot=null;
   if(job.operation==='restore'||job.backup_saved){
    const [backup]=await sql`SELECT ciphertext FROM biometric_template_backups WHERE device_id=${device.id} AND pin=${job.pin} AND subject_kind=${job.subject_kind} AND subject_id=${job.subject_id} AND admin_id=${job.admin_id}`;
    if(backup)snapshot=templateSnapshot(openTemplate(backup.ciphertext,context),{serial:device.serial,pin:job.pin});
   }
   return reply({job:{id:job.id,pin:job.pin,operation:job.operation,serial:device.serial,leaseToken:lease,backupSaved:job.backup_saved,snapshot,manualCopy:job.copy_target_device_id!=null,...(job.expiry_guard===true?{expiryGuard:true}:{})}});
  }
  if(!Number.isSafeInteger(body.id)||body.id<1||typeof body.leaseToken!=='string'||!/^[a-f0-9]{64}$/.test(body.leaseToken))return reply({error:'Invalid lifecycle request'},400);
  const [job]=await sql`SELECT q.* FROM biometric_vault_jobs q JOIN biometric_mappings m ON m.device_id=q.device_id AND m.pin=q.pin AND m.admin_id=q.admin_id AND m.location_id=q.location_id AND (q.subject_kind='member' AND m.member_id=q.subject_id OR q.subject_kind='staff' AND m.user_id=q.subject_id)
   WHERE q.id=${body.id} AND q.device_id=${device.id} AND q.admin_id=${device.admin_id} AND q.location_id=${device.location_id} AND q.state='leased' AND q.lease_hash=${tokenHash(body.leaseToken)} AND q.lease_until>now() AND (q.operation<>'restore' OR biometric_restore_eligible(q.subject_kind,q.subject_id)) AND (COALESCE(to_jsonb(q)->>'expiry_guard','false')<>'true' OR q.operation<>'remove' OR NOT biometric_restore_eligible('member',q.subject_id))`;
  if(!job)return reply({error:'Lifecycle lease expired'},409);
  if(job.copy_target_device_id&&body.action!=='failed'&&(device.enabled===false||device.allowed===false||!(await sql`SELECT biometric_restore_eligible(${job.subject_kind},${job.subject_id}) AS eligible`)[0]?.eligible))return reply({error:'Source account or device disabled'},409);
  if(job.operation==='restore'&&(device.enabled===false||device.allowed===false))return reply({error:'Device or organization disabled'},409);
  if(body.action==='renew'){
   const rows=await sql`UPDATE biometric_vault_jobs SET lease_until=now()+interval '2 minutes' WHERE id=${job.id} AND device_id=${device.id} AND state='leased' AND lease_hash=${tokenHash(body.leaseToken)} AND lease_until>now() RETURNING id`;
   return rows.length?reply({renewed:true}):reply({error:'Lifecycle lease expired'},409);
  }
  if(body.action==='backup'&&['remove','backup'].includes(job.operation)){
   const snapshot=templateSnapshot(body.snapshot,{serial:device.serial,pin:job.pin}),digest=snapshotDigest(snapshot),encoded=sealTemplate(snapshot,vaultContext(job));
   // Store only ciphertext. The request payload is never passed to audit/logging.
   const saved=await sql.transaction([
    sql`INSERT INTO biometric_template_backups(device_id,pin,admin_id,location_id,subject_kind,subject_id,mobile_snapshot,ciphertext,fingerprint_count,digest)
     SELECT q.device_id,q.pin,q.admin_id,q.location_id,q.subject_kind,q.subject_id,COALESCE(p.phone,u.phone,''),${encoded},${snapshot.fingers.length},${digest} FROM biometric_vault_jobs q LEFT JOIN members p ON q.subject_kind='member' AND p.id=q.subject_id LEFT JOIN users u ON q.subject_kind='staff' AND u.id=q.subject_id
     WHERE q.id=${job.id} AND q.device_id=${device.id} AND q.lease_hash=${tokenHash(body.leaseToken)} AND q.lease_until>now() AND q.state='leased'
     ON CONFLICT(device_id,pin) DO UPDATE SET mobile_snapshot=excluded.mobile_snapshot,ciphertext=excluded.ciphertext,fingerprint_count=excluded.fingerprint_count,digest=excluded.digest,updated_at=now()
     WHERE biometric_template_backups.subject_kind=excluded.subject_kind AND biometric_template_backups.subject_id=excluded.subject_id AND biometric_template_backups.admin_id=excluded.admin_id RETURNING ciphertext`,
    sql`UPDATE biometric_vault_jobs SET backup_saved=TRUE WHERE id=${job.id} AND device_id=${device.id} AND state='leased' AND lease_hash=${tokenHash(body.leaseToken)} AND lease_until>now() RETURNING id`
   ]);
   if(!saved[0]?.[0]||!saved[1]?.[0])return reply({error:'Backup was not confirmed'},409);
   const restored=templateSnapshot(openTemplate(saved[0][0].ciphertext,vaultContext(job)),{serial:device.serial,pin:job.pin});
   if(snapshotDigest(restored)!==digest)throw Error('BACKUP_VERIFICATION_FAILED');
   return reply({backupVerified:true,digest,fingerprintCount:restored.fingers.length});
  }
  if(body.action==='complete'){
   if(body.verified!==true||['remove','backup'].includes(job.operation)&&!job.backup_saved&&!(job.operation==='remove'&&body.absent===true))return reply({error:'Backup and device verification required'},409);
   if(job.operation==='restore'&&typeof body.digest!=='string')return reply({error:'Restoration verification required'},400);
   if(job.operation==='backup'&&job.copy_target_device_id)return reply(await finishManualCopy(sql,job,device,body.leaseToken));
   if(job.operation==='restore'){
    const [backup]=await sql`SELECT digest FROM biometric_template_backups WHERE device_id=${device.id} AND pin=${job.pin} AND subject_kind=${job.subject_kind} AND subject_id=${job.subject_id}`;
    if(!backup||backup.digest!==body.digest)return reply({error:'Restored backup did not match'},409);
   }
   const done=await sql`UPDATE biometric_vault_jobs SET state='complete',completed_at=now(),lease_until=NULL,lease_hash=NULL,error_code=NULL WHERE id=${job.id} AND device_id=${device.id} AND state='leased' AND lease_hash=${tokenHash(body.leaseToken)} AND lease_until>now() RETURNING id`;
   return done.length?reply({completed:true}):reply({error:'Lifecycle lease expired'},409);
  }
  if(body.action==='failed'){
   const code=typeof body.code==='string'&&/^[A-Z_]{1,40}$/.test(body.code)?body.code:'DEVICE_OPERATION_FAILED';
   await sql`UPDATE biometric_vault_jobs SET state='queued',lease_until=NULL,lease_hash=NULL,next_attempt_at=now()+interval '30 seconds',error_code=${code} WHERE id=${job.id} AND device_id=${device.id} AND lease_hash=${tokenHash(body.leaseToken)}`;
   return reply({retryQueued:true});
  }
  return reply({error:'Unsupported lifecycle request'},400);
 }catch(error){console.error('Biometric lifecycle unavailable',{code:['BACKUP_KEY_UNAVAILABLE','INVALID_TEMPLATE_BACKUP','UNSUPPORTED_DEVICE_USER'].includes(error.message)?error.message:'VAULT_UNAVAILABLE'});return reply({error:'Fingerprint backup service unavailable'},503);}
}
