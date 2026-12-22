import {archiveLifecycleQuery} from './biometric-archive-schema.mjs';
export async function ensureManualSyncSchema(sql){
 await sql.transaction([
  sql`ALTER TABLE biometric_mappings ADD COLUMN IF NOT EXISTS manual_copy BOOLEAN NOT NULL DEFAULT FALSE`,
  sql`ALTER TABLE biometric_vault_jobs ADD COLUMN IF NOT EXISTS copy_target_device_id INTEGER REFERENCES biometric_devices(id)`,
  sql`ALTER TABLE biometric_vault_jobs ADD COLUMN IF NOT EXISTS copy_source_job_id INTEGER REFERENCES biometric_vault_jobs(id)`,
  sql`CREATE UNIQUE INDEX IF NOT EXISTS biometric_manual_copy_child ON biometric_vault_jobs(copy_source_job_id) WHERE copy_source_job_id IS NOT NULL`,
  sql`CREATE UNIQUE INDEX IF NOT EXISTS biometric_manual_copy_pending ON biometric_vault_jobs(device_id,pin,copy_target_device_id) WHERE copy_target_device_id IS NOT NULL AND state<>'complete'`,
  archiveLifecycleQuery(sql)
 ]);
}
