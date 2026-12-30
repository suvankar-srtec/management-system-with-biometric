export async function ensureBiometricNameSchema(sql){
 await sql.transaction([
  sql`CREATE TABLE IF NOT EXISTS biometric_name_updates(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,device_id INTEGER NOT NULL,pin TEXT NOT NULL,queued_at TIMESTAMPTZ NOT NULL DEFAULT now(),acknowledged_at TIMESTAMPTZ,return_code INTEGER,UNIQUE(device_id,pin),FOREIGN KEY(device_id,pin) REFERENCES biometric_mappings(device_id,pin))`,
  sql`ALTER TABLE biometric_name_updates ADD COLUMN IF NOT EXISTS access_enabled BOOLEAN`,
  sql`CREATE OR REPLACE FUNCTION queue_biometric_display_name() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$ BEGIN INSERT INTO biometric_name_updates(device_id,pin) VALUES(NEW.device_id,NEW.pin) ON CONFLICT(device_id,pin) DO NOTHING;RETURN NEW;END $fn$`,
  sql`DROP TRIGGER IF EXISTS biometric_display_name ON biometric_mappings`,
  sql`CREATE TRIGGER biometric_display_name AFTER INSERT ON biometric_mappings FOR EACH ROW EXECUTE FUNCTION queue_biometric_display_name()`,
  sql`INSERT INTO biometric_name_updates(device_id,pin) SELECT device_id,pin FROM biometric_mappings ON CONFLICT(device_id,pin) DO NOTHING`,
  sql`CREATE OR REPLACE FUNCTION queue_biometric_renamed_person() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
   BEGIN
    IF NEW.name IS DISTINCT FROM OLD.name THEN
     INSERT INTO biometric_name_updates(device_id,pin)
      SELECT device_id,pin FROM biometric_mappings WHERE
       (TG_TABLE_NAME='members' AND member_id=NEW.id) OR (TG_TABLE_NAME='users' AND user_id=NEW.id)
      ON CONFLICT(device_id,pin) DO UPDATE SET id=DEFAULT,queued_at=now(),acknowledged_at=NULL,return_code=NULL;
    END IF;
    RETURN NEW;
   END $fn$`,
  sql`DROP TRIGGER IF EXISTS biometric_member_name_changed ON members`,
  sql`CREATE TRIGGER biometric_member_name_changed AFTER UPDATE OF name ON members FOR EACH ROW EXECUTE FUNCTION queue_biometric_renamed_person()`,
  sql`DROP TRIGGER IF EXISTS biometric_staff_name_changed ON users`,
  sql`CREATE TRIGGER biometric_staff_name_changed AFTER UPDATE OF name ON users FOR EACH ROW EXECUTE FUNCTION queue_biometric_renamed_person()`
 ]);
}
