export function accountEnrollmentDDL(sql){return [
 sql`ALTER TABLE biometric_enrollments ADD COLUMN IF NOT EXISTS account_prefix TEXT CHECK(account_prefix IN ('ME','MA','EM','TR'))`,
 sql`ALTER TABLE biometric_enrollments DROP CONSTRAINT IF EXISTS biometric_enrollments_account_prefix_check`,
 sql`ALTER TABLE biometric_enrollments ADD CONSTRAINT biometric_enrollments_account_prefix_check CHECK(account_prefix IN ('ME','MA','EM','TR'))`,
 sql`CREATE OR REPLACE FUNCTION start_account_biometric_enrollment(ticket_hash TEXT,device INTEGER,gym INTEGER,actor INTEGER,person_kind TEXT,fixed_branch INTEGER,prefix_code TEXT) RETURNS JSONB LANGUAGE plpgsql AS $fn$
 DECLARE target_pin TEXT;target_branch INTEGER;job INTEGER;
 BEGIN
  PERFORM pg_advisory_xact_lock(8941,device);
  IF person_kind NOT IN ('member','staff') OR NOT (person_kind='member' AND prefix_code='ME' OR person_kind='staff' AND prefix_code IN ('MA','EM','TR')) THEN RETURN NULL;END IF;
  SELECT location_id INTO target_branch FROM biometric_devices WHERE id=device AND admin_id=gym AND enabled AND remote_enrollment_enabled AND (fixed_branch IS NULL OR location_id=fixed_branch);
  IF NOT FOUND THEN RETURN NULL;END IF;
  UPDATE biometric_enrollments t SET expires_at=now() WHERE t.device_id=device AND t.admin_id=gym AND t.requested_by=actor AND t.pin='' AND t.verified_at IS NULL AND t.fingerprint_event_id IS NULL AND t.used_at IS NULL AND t.expires_at>now() AND NOT EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=t.token_hash);
  IF EXISTS(SELECT 1 FROM biometric_enrollments t JOIN biometric_remote_jobs j ON j.token_hash=t.token_hash WHERE t.token_hash=ticket_hash AND t.requested_by=actor AND t.device_id=device AND t.admin_id=gym AND t.kind=person_kind AND t.account_prefix=prefix_code AND t.used_at IS NULL AND t.expires_at>now() AND j.expires_at>now()) THEN SELECT pin INTO target_pin FROM biometric_enrollments WHERE token_hash=ticket_hash;RETURN jsonb_build_object('pin',target_pin);END IF;
  IF EXISTS(SELECT 1 FROM biometric_enrollments t WHERE t.device_id=device AND t.used_at IS NULL AND t.expires_at>now() AND (NOT EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=t.token_hash) OR EXISTS(SELECT 1 FROM biometric_remote_jobs j WHERE j.token_hash=t.token_hash AND (j.expires_at>now() AND j.return_code IS NULL OR j.return_code=0)))) THEN RETURN NULL;END IF;
  LOOP
   target_pin:=gym_new_account_id(prefix_code,gym,target_branch);
   IF length(target_pin)>24 OR target_pin!~'^(ME|MA|EM|TR)-[A-Z0-9]{4}-[0-9]{2,}$' THEN RAISE EXCEPTION 'BIOMETRIC_ACCOUNT_ID_INVALID';END IF;
   EXIT WHEN NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE pin=target_pin) AND NOT EXISTS(SELECT 1 FROM biometric_enrollments WHERE pin=target_pin) AND NOT EXISTS(SELECT 1 FROM users WHERE public_id=target_pin) AND NOT EXISTS(SELECT 1 FROM members WHERE public_id=target_pin);
  END LOOP;
  INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin,account_prefix) VALUES(ticket_hash,device,gym,target_branch,actor,person_kind,target_pin,prefix_code);
  INSERT INTO biometric_remote_jobs(token_hash,device_id,pin) VALUES(ticket_hash,device,target_pin) RETURNING id INTO job;
  RETURN jsonb_build_object('pin',target_pin,'commandId',job);
 END $fn$`
];}
