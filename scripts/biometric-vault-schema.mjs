export async function ensureBiometricVaultSchema(sql){
 await sql.transaction([
 sql`CREATE TABLE IF NOT EXISTS biometric_template_backups(device_id INTEGER NOT NULL REFERENCES biometric_devices(id),pin TEXT NOT NULL,admin_id INTEGER NOT NULL,location_id INTEGER NOT NULL,subject_kind TEXT NOT NULL CHECK(subject_kind IN('member','staff')),subject_id INTEGER NOT NULL,mobile_snapshot TEXT NOT NULL DEFAULT '',ciphertext TEXT NOT NULL CHECK(ciphertext~'^[a-f0-9]+$'),fingerprint_count INTEGER NOT NULL CHECK(fingerprint_count BETWEEN 0 AND 10),digest TEXT NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(device_id,pin))`,
 sql`CREATE TABLE IF NOT EXISTS biometric_vault_jobs(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,device_id INTEGER NOT NULL REFERENCES biometric_devices(id),pin TEXT NOT NULL,admin_id INTEGER NOT NULL,location_id INTEGER NOT NULL,subject_kind TEXT NOT NULL CHECK(subject_kind IN('member','staff')),subject_id INTEGER NOT NULL,operation TEXT NOT NULL CHECK(operation IN('remove','restore','backup')),state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN('queued','leased','complete')),lease_hash TEXT,lease_until TIMESTAMPTZ,next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),attempts INTEGER NOT NULL DEFAULT 0,backup_saved BOOLEAN NOT NULL DEFAULT FALSE,error_code TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),completed_at TIMESTAMPTZ)`,
 sql`ALTER TABLE biometric_vault_jobs DROP CONSTRAINT IF EXISTS biometric_vault_jobs_operation_check`,
 sql`ALTER TABLE biometric_vault_jobs ADD CONSTRAINT biometric_vault_jobs_operation_check CHECK(operation IN('remove','restore','backup'))`,
 sql`CREATE INDEX IF NOT EXISTS biometric_vault_pending ON biometric_vault_jobs(device_id,id) WHERE state<>'complete'`,
 sql`CREATE OR REPLACE FUNCTION queue_biometric_archive() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
 DECLARE operation_name TEXT;kind_name TEXT;restore_at TIMESTAMPTZ:=now();
 BEGIN
  IF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN operation_name:='remove';
  ELSIF OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL THEN operation_name:='restore';ELSE RETURN NEW;END IF;
  kind_name:=CASE WHEN TG_TABLE_NAME='members' THEN 'member' ELSE 'staff' END;
  IF kind_name='member' AND operation_name='restore' THEN
   IF NEW.status<>'Active' OR NEW.valid_to IS NULL OR NEW.valid_to<(now() AT TIME ZONE 'Asia/Kolkata')::date THEN RETURN NEW;END IF;
   IF NEW.valid_from>(now() AT TIME ZONE 'Asia/Kolkata')::date THEN restore_at:=NEW.valid_from::timestamp AT TIME ZONE 'Asia/Kolkata';END IF;
  END IF;
  INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation,next_attempt_at)
  SELECT m.device_id,m.pin,m.admin_id,m.location_id,kind_name,NEW.id,operation_name,restore_at FROM biometric_mappings m
  WHERE (kind_name='member' AND m.member_id=NEW.id OR kind_name='staff' AND m.user_id=NEW.id)
  AND (operation_name='remove' OR EXISTS(SELECT 1 FROM biometric_template_backups b WHERE b.device_id=m.device_id AND b.pin=m.pin) OR EXISTS(SELECT 1 FROM biometric_vault_jobs j WHERE j.device_id=m.device_id AND j.pin=m.pin AND j.operation='remove' AND j.state<>'complete'));
  RETURN NEW;
 END $fn$`,
 sql`DROP TRIGGER IF EXISTS biometric_archive_lifecycle ON members`,
 sql`CREATE TRIGGER biometric_archive_lifecycle AFTER UPDATE OF archived_at ON members FOR EACH ROW EXECUTE FUNCTION queue_biometric_archive()`,
 sql`DROP TRIGGER IF EXISTS biometric_archive_lifecycle ON users`,
 sql`CREATE TRIGGER biometric_archive_lifecycle AFTER UPDATE OF archived_at ON users FOR EACH ROW EXECUTE FUNCTION queue_biometric_archive()`,
 sql`CREATE OR REPLACE FUNCTION queue_biometric_backup() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$ BEGIN INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation) VALUES(NEW.device_id,NEW.pin,NEW.admin_id,NEW.location_id,CASE WHEN NEW.member_id IS NOT NULL THEN 'member' ELSE 'staff' END,COALESCE(NEW.member_id,NEW.user_id),'backup');RETURN NEW;END $fn$`,
 sql`DROP TRIGGER IF EXISTS biometric_initial_backup ON biometric_mappings`,
 sql`CREATE TRIGGER biometric_initial_backup AFTER INSERT ON biometric_mappings FOR EACH ROW EXECUTE FUNCTION queue_biometric_backup()`,
 sql`INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation) SELECT m.device_id,m.pin,m.admin_id,m.location_id,CASE WHEN m.member_id IS NOT NULL THEN 'member' ELSE 'staff' END,COALESCE(m.member_id,m.user_id),'backup' FROM biometric_mappings m WHERE NOT EXISTS(SELECT 1 FROM biometric_template_backups b WHERE b.device_id=m.device_id AND b.pin=m.pin) AND NOT EXISTS(SELECT 1 FROM biometric_vault_jobs q WHERE q.device_id=m.device_id AND q.pin=m.pin)`
 ]);
}
