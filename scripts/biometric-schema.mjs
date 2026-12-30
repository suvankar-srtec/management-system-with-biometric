import {expiryGuardDDL} from './biometric-expiry-guard-schema.mjs';
import {ensureBiometricVaultSchema} from './biometric-vault-schema.mjs';
import {ensureBiometricRestoreSchema} from './biometric-restore-schema.mjs';
import {ensureBiometricEnrollmentSchema} from './biometric-enrollment-schema.mjs';
import {ensureBiometricNameSchema} from './biometric-name-schema.mjs';
import {ensureDeviceAllocationSchema} from './biometric-allocation-schema.mjs';
import {ensureReceiverRegistrySchema} from './biometric-registry-schema.mjs';
export async function ensureBiometricSchema(sql){
 await sql.transaction([
  sql`CREATE TABLE IF NOT EXISTS biometric_devices(
   id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
   serial TEXT NOT NULL UNIQUE CHECK(serial ~ '^[A-Za-z0-9_-]{1,64}$'),
   name TEXT NOT NULL,admin_id INTEGER NOT NULL REFERENCES users(id),
   location_id INTEGER NOT NULL REFERENCES gym_locations(id),
   token_hash TEXT NOT NULL,enabled BOOLEAN NOT NULL DEFAULT TRUE,
   last_seen_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS ip_address INET`,
  sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS capabilities JSONB,ADD COLUMN IF NOT EXISTS capabilities_seen_at TIMESTAMPTZ`,
  sql`CREATE TABLE IF NOT EXISTS biometric_mappings(
   device_id INTEGER NOT NULL REFERENCES biometric_devices(id),pin TEXT NOT NULL,
   admin_id INTEGER NOT NULL REFERENCES users(id),location_id INTEGER NOT NULL REFERENCES gym_locations(id),
   member_id INTEGER REFERENCES members(id),user_id INTEGER REFERENCES users(id),
   created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
   PRIMARY KEY(device_id,pin),CHECK((member_id IS NULL)<>(user_id IS NULL)),
   UNIQUE(device_id,member_id),UNIQUE(device_id,user_id))`,
  sql`CREATE TABLE IF NOT EXISTS biometric_events(
   id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
   device_id INTEGER NOT NULL REFERENCES biometric_devices(id),
   admin_id INTEGER NOT NULL REFERENCES users(id),location_id INTEGER NOT NULL REFERENCES gym_locations(id),
   pin TEXT NOT NULL,device_time TIMESTAMP NOT NULL,status TEXT NOT NULL,verify TEXT NOT NULL,workcode TEXT NOT NULL,
   received_at TIMESTAMPTZ NOT NULL DEFAULT now(),processed_at TIMESTAMPTZ,
   result TEXT NOT NULL DEFAULT 'Unmapped',member_id INTEGER REFERENCES members(id),user_id INTEGER REFERENCES users(id),
   UNIQUE(device_id,pin,device_time,status,verify,workcode))`,
  sql`CREATE INDEX IF NOT EXISTS biometric_events_scope ON biometric_events(admin_id,device_id,id DESC)`,
  sql`ALTER TABLE staff_attendance ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'qr'`,
  sql`CREATE OR REPLACE FUNCTION process_biometric_event(event_id BIGINT) RETURNS TEXT LANGUAGE plpgsql AS $fn$
  DECLARE e biometric_events;d biometric_devices;m biometric_mappings;t TIMESTAMPTZ;day DATE;n INTEGER;
  BEGIN
   SELECT * INTO e FROM biometric_events WHERE id=event_id FOR UPDATE;
   IF NOT FOUND THEN RETURN 'Missing';END IF;
   IF e.processed_at IS NOT NULL THEN RETURN e.result;END IF;
   SELECT * INTO d FROM biometric_devices WHERE id=e.device_id;
   IF NOT d.enabled OR NOT gym_subscription_active(d.admin_id) OR NOT gym_account_enabled(d.admin_id) THEN RETURN 'Device or organization disabled';END IF;
   SELECT * INTO m FROM biometric_mappings WHERE device_id=d.id AND pin=e.pin AND admin_id=d.admin_id AND location_id=d.location_id;
   IF NOT FOUND THEN RETURN 'Unmapped';END IF;
   t:=e.device_time AT TIME ZONE 'Asia/Kolkata';day:=e.device_time::date;
   IF t>now()+interval '5 minutes' THEN UPDATE biometric_events SET result='Future device time' WHERE id=e.id;RETURN 'Future device time';END IF;
   IF m.member_id IS NOT NULL THEN
    IF EXISTS(SELECT 1 FROM members WHERE id=m.member_id AND admin_id=d.admin_id AND location_id=d.location_id AND valid_to<day) THEN
     UPDATE biometric_events SET result='Membership expired',processed_at=now(),member_id=m.member_id WHERE id=e.id;RETURN 'Membership expired';
    END IF;
    INSERT INTO attendance(member_id,attended_on,status,marked_by,source,first_in_at)
    SELECT id,day,'Present',d.admin_id,'biometric',t FROM members
    WHERE id=m.member_id AND admin_id=d.admin_id AND location_id=d.location_id AND archived_at IS NULL
     AND status='Active' AND joined<=day AND valid_from<=day AND valid_to>=day
    ON CONFLICT(member_id,attended_on) DO UPDATE SET status='Present',source=CASE WHEN attendance.source='qr' THEN 'qr' ELSE 'biometric' END,
     first_in_at=LEAST(COALESCE(attendance.first_in_at,excluded.first_in_at),excluded.first_in_at),
     last_out_at=CASE WHEN GREATEST(COALESCE(attendance.last_out_at,attendance.first_in_at,excluded.first_in_at),excluded.first_in_at)-LEAST(COALESCE(attendance.first_in_at,excluded.first_in_at),excluded.first_in_at)>=interval '60 seconds'
      THEN GREATEST(COALESCE(attendance.last_out_at,attendance.first_in_at,excluded.first_in_at),excluded.first_in_at) ELSE attendance.last_out_at END,updated_at=now();
   ELSE
    INSERT INTO staff_attendance(user_id,admin_id,location_id,attended_on,marked_by,source,first_in_at)
    SELECT id,d.admin_id,d.location_id,day,d.admin_id,'biometric',t FROM users
    WHERE id=m.user_id AND archived_at IS NULL AND gym_account_enabled(id) AND (
     role='admin' AND id=d.admin_id AND (location_id IS NULL OR location_id=d.location_id)
     OR role IN ('manager','supervisor') AND created_by=d.admin_id AND location_id=d.location_id
    )
    ON CONFLICT(user_id,attended_on) DO UPDATE SET
     first_in_at=LEAST(staff_attendance.first_in_at,excluded.first_in_at),
     last_out_at=CASE WHEN GREATEST(COALESCE(staff_attendance.last_out_at,staff_attendance.first_in_at),excluded.first_in_at)-LEAST(staff_attendance.first_in_at,excluded.first_in_at)>=interval '60 seconds'
      THEN GREATEST(COALESCE(staff_attendance.last_out_at,staff_attendance.first_in_at),excluded.first_in_at) ELSE staff_attendance.last_out_at END
    WHERE staff_attendance.admin_id=d.admin_id AND staff_attendance.location_id=d.location_id;
   END IF;
   GET DIAGNOSTICS n=ROW_COUNT;
   UPDATE biometric_events SET result=CASE WHEN n>0 THEN 'Applied' ELSE 'Ineligible or assignment changed' END,
    processed_at=now(),member_id=m.member_id,user_id=m.user_id WHERE id=e.id;
   RETURN CASE WHEN n>0 THEN 'Applied' ELSE 'Ineligible or assignment changed' END;
  END $fn$`,
  sql`DO $fn$ DECLARE item TEXT;BEGIN
   IF to_regprocedure('capture_business_audit()') IS NOT NULL THEN
    FOREACH item IN ARRAY ARRAY['biometric_devices','biometric_mappings','biometric_events'] LOOP
     EXECUTE format('DROP TRIGGER IF EXISTS business_audit ON %I',item);
     EXECUTE format('CREATE TRIGGER business_audit BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION capture_business_audit()',item);
    END LOOP;
   END IF;
  END $fn$`
 ]);
 await ensureDeviceAllocationSchema(sql);
 await ensureReceiverRegistrySchema(sql);
 await ensureBiometricEnrollmentSchema(sql);
 await ensureBiometricNameSchema(sql);
 await ensureBiometricVaultSchema(sql);
 await ensureBiometricRestoreSchema(sql);
 await sql.transaction(expiryGuardDDL(sql));
}
