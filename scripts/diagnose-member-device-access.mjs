// Read-only diagnosis. Never prints device tokens, biometrics or account secrets.
import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
env.loadEnvConfig(process.cwd());
const memberId=process.argv[2];
if(!memberId||!/^[A-Za-z0-9_-]{1,64}$/.test(memberId))throw Error('Usage: node scripts/diagnose-member-device-access.mjs MEMBER_ID');
if(!process.env.DATABASE_URL)throw Error('DATABASE_NOT_CONFIGURED');
const sql=neon(process.env.DATABASE_URL);
const [schema]=await sql`SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='biometric_name_updates' AND column_name='access_enabled') AS ready`;
if(!schema.ready){console.log(JSON.stringify({memberId,restrictionMigrationInstalled:false,nextStep:'Install the member access migration; the reader restriction is not configured.'},null,2));process.exitCode=1;}
else{
 const rows=await sql`SELECT p.public_id AS member_id,p.status,to_char(p.valid_from,'YYYY-MM-DD') AS valid_from,to_char(p.valid_to,'YYYY-MM-DD') AS valid_to,(now() AT TIME ZONE 'Asia/Kolkata')::date AS today,
 COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE) AS expiry_guard_enabled,(SELECT j.operation FROM biometric_vault_jobs j WHERE j.device_id=m.device_id AND j.pin=m.pin ORDER BY j.id DESC LIMIT 1) AS lifecycle_operation,(SELECT j.state FROM biometric_vault_jobs j WHERE j.device_id=m.device_id AND j.pin=m.pin ORDER BY j.id DESC LIMIT 1) AS lifecycle_state,(SELECT j.error_code FROM biometric_vault_jobs j WHERE j.device_id=m.device_id AND j.pin=m.pin ORDER BY j.id DESC LIMIT 1) AS lifecycle_error,(SELECT b.fingerprint_count FROM biometric_template_backups b WHERE b.device_id=m.device_id AND b.pin=m.pin) AS backup_fingerprint_count,
 d.serial,d.enabled AS reader_enabled,d.released_at IS NOT NULL AS reader_released,d.receiver_registered_hash=d.token_hash AS receiver_registered,d.device_contact_at,d.capabilities->>'model' AS model,d.capabilities->>'firmware' AS firmware,
 q.id AS command_id,q.access_enabled,q.queued_at,q.acknowledged_at,q.return_code
 FROM members p LEFT JOIN biometric_mappings m ON m.member_id=p.id AND m.admin_id=p.admin_id
 LEFT JOIN biometric_devices d ON d.id=m.device_id LEFT JOIN biometric_name_updates q ON q.device_id=m.device_id AND q.pin=m.pin
 WHERE p.public_id=${memberId} ORDER BY d.id`;
 console.log(JSON.stringify({memberId,restrictionMigrationInstalled:true,devices:rows.map(row=>({...row,restrictionState:!row.serial?'not_linked':row.access_enabled!==false?'disable_not_queued':!row.acknowledged_at?'awaiting_device_ack':row.return_code!==0?'device_command_failed':'device_acknowledged_disable_requires_physical_test'}))},null,2));
}
