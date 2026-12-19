export async function ensureBiometricNameSchema(sql){
 await sql.transaction([
  sql`CREATE TABLE IF NOT EXISTS biometric_name_updates(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,device_id INTEGER NOT NULL,pin TEXT NOT NULL,queued_at TIMESTAMPTZ NOT NULL DEFAULT now(),acknowledged_at TIMESTAMPTZ,return_code INTEGER,UNIQUE(device_id,pin),FOREIGN KEY(device_id,pin) REFERENCES biometric_mappings(device_id,pin))`,
  sql`CREATE OR REPLACE FUNCTION queue_biometric_display_name() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$ BEGIN INSERT INTO biometric_name_updates(device_id,pin) VALUES(NEW.device_id,NEW.pin) ON CONFLICT(device_id,pin) DO NOTHING;RETURN NEW;END $fn$`,
  sql`DROP TRIGGER IF EXISTS biometric_display_name ON biometric_mappings`,
  sql`CREATE TRIGGER biometric_display_name AFTER INSERT ON biometric_mappings FOR EACH ROW EXECUTE FUNCTION queue_biometric_display_name()`,
  sql`INSERT INTO biometric_name_updates(device_id,pin) SELECT device_id,pin FROM biometric_mappings ON CONFLICT(device_id,pin) DO NOTHING`
 ]);
}
