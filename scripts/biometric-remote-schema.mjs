export function remoteEnrollmentDDL(sql){return [
 sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS remote_enrollment_enabled BOOLEAN NOT NULL DEFAULT FALSE`,
 sql`CREATE SEQUENCE IF NOT EXISTS biometric_remote_pin_seq START 700001 MAXVALUE 899999 NO CYCLE`,
 sql`CREATE TABLE IF NOT EXISTS biometric_remote_jobs(id INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1000000000 MAXVALUE 1899999999) PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE REFERENCES biometric_enrollments(token_hash),device_id INTEGER NOT NULL REFERENCES biometric_devices(id),pin TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '2 minutes',dispatched_at TIMESTAMPTZ,completed_at TIMESTAMPTZ,return_code INTEGER)`,
 sql`CREATE OR REPLACE FUNCTION start_remote_biometric_enrollment(ticket_hash TEXT,device INTEGER,gym INTEGER,actor INTEGER,person_kind TEXT,fixed_branch INTEGER) RETURNS JSONB LANGUAGE plpgsql AS $fn$
 DECLARE target_pin TEXT;job INTEGER;
 BEGIN
  PERFORM pg_advisory_xact_lock(8941,device);
  IF person_kind NOT IN ('member','staff') OR NOT EXISTS(SELECT 1 FROM biometric_devices WHERE id=device AND admin_id=gym AND enabled AND remote_enrollment_enabled AND (fixed_branch IS NULL OR location_id=fixed_branch)) THEN RETURN NULL;END IF;
  IF EXISTS(SELECT 1 FROM biometric_enrollments t JOIN biometric_remote_jobs j ON j.token_hash=t.token_hash WHERE t.token_hash=ticket_hash AND t.requested_by=actor AND t.device_id=device AND t.admin_id=gym AND t.kind=person_kind AND t.used_at IS NULL AND t.expires_at>now() AND j.expires_at>now()) THEN SELECT pin INTO target_pin FROM biometric_enrollments WHERE token_hash=ticket_hash;RETURN jsonb_build_object('pin',target_pin);END IF;
  IF EXISTS(SELECT 1 FROM biometric_enrollments t WHERE t.device_id=device AND t.used_at IS NULL AND t.expires_at>now() AND (NOT EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=t.token_hash) OR EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=t.token_hash AND (j.expires_at>now() AND j.return_code IS NULL OR j.return_code=0)))) THEN RETURN NULL;END IF;
  LOOP
   target_pin:=nextval('biometric_remote_pin_seq')::TEXT;
   EXIT WHEN NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE pin=target_pin) AND NOT EXISTS(SELECT 1 FROM biometric_enrollments WHERE pin=target_pin);
  END LOOP;
  INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin) SELECT ticket_hash,id,admin_id,location_id,actor,person_kind,target_pin FROM biometric_devices WHERE id=device;
  INSERT INTO biometric_remote_jobs(token_hash,device_id,pin) VALUES(ticket_hash,device,target_pin) RETURNING id INTO job;
  RETURN jsonb_build_object('pin',target_pin,'commandId',job);
 END $fn$`
];}
