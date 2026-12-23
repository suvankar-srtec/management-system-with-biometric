export async function ensureReceiverRegistrySchema(sql){
 await sql.transaction([
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS receiver_config_ciphertext TEXT`,
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS receiver_registered_hash TEXT`,
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS receiver_registered_at TIMESTAMPTZ`,
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS device_contact_at TIMESTAMPTZ`
 ]);
}
