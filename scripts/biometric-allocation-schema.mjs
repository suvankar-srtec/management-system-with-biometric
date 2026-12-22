export async function ensureDeviceAllocationSchema(sql){
 await sql.transaction([
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ`,
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS reset_confirmed BOOLEAN NOT NULL DEFAULT FALSE`,
  sql`ALTER TABLE biometric_devices DROP CONSTRAINT IF EXISTS biometric_devices_serial_key`,
  sql`CREATE UNIQUE INDEX IF NOT EXISTS biometric_devices_active_serial ON biometric_devices(serial) WHERE released_at IS NULL`,
  sql`CREATE OR REPLACE FUNCTION guard_biometric_reallocation() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
   BEGIN
    IF EXISTS(SELECT 1 FROM biometric_devices WHERE serial=NEW.serial AND released_at IS NOT NULL) AND NOT NEW.reset_confirmed THEN
     RAISE EXCEPTION 'BIOMETRIC_RESET_CONFIRMATION_REQUIRED';
    END IF;
    RETURN NEW;
   END $fn$`,
  sql`DROP TRIGGER IF EXISTS biometric_reallocation_guard ON biometric_devices`,
  sql`CREATE TRIGGER biometric_reallocation_guard BEFORE INSERT ON biometric_devices FOR EACH ROW EXECUTE FUNCTION guard_biometric_reallocation()`
 ]);
}
