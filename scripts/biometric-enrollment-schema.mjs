import {accountEnrollmentDDL} from './biometric-account-id-schema.mjs';
import {remoteEnrollmentDDL} from './biometric-remote-schema.mjs';
import {faceEnrollmentDDL} from './biometric-face-schema.mjs';
export async function ensureBiometricEnrollmentSchema(sql){
 await sql.transaction([
  sql`CREATE TABLE IF NOT EXISTS biometric_enrollments(
   token_hash TEXT PRIMARY KEY,device_id INTEGER NOT NULL REFERENCES biometric_devices(id),
   admin_id INTEGER NOT NULL REFERENCES users(id),location_id INTEGER NOT NULL REFERENCES gym_locations(id),
   requested_by INTEGER NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('member','staff')),
   pin TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '20 minutes',
   fingerprint_event_id BIGINT UNIQUE REFERENCES biometric_events(id),verified_at TIMESTAMPTZ,used_at TIMESTAMPTZ,
   member_id INTEGER REFERENCES members(id),user_id INTEGER REFERENCES users(id))`,
  sql`CREATE INDEX IF NOT EXISTS biometric_enrollments_pending ON biometric_enrollments(device_id,pin,expires_at) WHERE used_at IS NULL`,
  ...remoteEnrollmentDDL(sql),
  ...faceEnrollmentDDL(sql),
  ...accountEnrollmentDDL(sql),
  sql`CREATE OR REPLACE FUNCTION start_automatic_biometric_enrollment(ticket_hash TEXT,device INTEGER,gym INTEGER,actor INTEGER,person_kind TEXT,fixed_branch INTEGER) RETURNS BOOLEAN LANGUAGE plpgsql AS $fn$
   BEGIN
    PERFORM pg_advisory_xact_lock(8941,device);
    IF person_kind NOT IN ('member','staff') OR NOT EXISTS(SELECT 1 FROM biometric_devices WHERE id=device AND admin_id=gym AND enabled AND NOT remote_enrollment_enabled AND (fixed_branch IS NULL OR location_id=fixed_branch)) THEN RETURN FALSE;END IF;
    IF EXISTS(SELECT 1 FROM biometric_enrollments WHERE token_hash=ticket_hash AND requested_by=actor AND device_id=device AND admin_id=gym AND kind=person_kind AND used_at IS NULL AND expires_at>now()) THEN RETURN TRUE;END IF;
    IF EXISTS(SELECT 1 FROM biometric_enrollments WHERE device_id=device AND used_at IS NULL AND expires_at>now()) THEN RETURN FALSE;END IF;
    INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin)
     SELECT ticket_hash,id,admin_id,location_id,actor,person_kind,'' FROM biometric_devices WHERE id=device;
    RETURN TRUE;
   END $fn$`,
  sql`CREATE OR REPLACE FUNCTION bind_biometric_enrollment(ticket_hash TEXT,person_kind TEXT,person_id INTEGER,gym INTEGER,branch INTEGER,actor INTEGER) RETURNS JSONB LANGUAGE plpgsql VOLATILE AS $fn$
   DECLARE ticket biometric_enrollments;matched INTEGER;
   BEGIN
    IF ticket_hash IS NULL OR ticket_hash='' THEN
     IF EXISTS(SELECT 1 FROM biometric_devices WHERE admin_id=gym AND location_id=branch AND enabled) THEN RAISE EXCEPTION 'BIOMETRIC_ENROLLMENT_REQUIRED';END IF;
     RETURN NULL;
    END IF;
    SELECT * INTO ticket FROM biometric_enrollments WHERE token_hash=ticket_hash AND requested_by=actor AND admin_id=gym AND location_id=branch AND kind=person_kind FOR UPDATE;
    IF NOT FOUND OR ticket.used_at IS NOT NULL OR ticket.expires_at<=now() THEN RAISE EXCEPTION 'BIOMETRIC_ENROLLMENT_EXPIRED';END IF;
    IF NOT EXISTS(SELECT 1 FROM biometric_devices WHERE id=ticket.device_id AND admin_id=gym AND location_id=branch AND enabled) THEN RAISE EXCEPTION 'BIOMETRIC_DEVICE_UNAVAILABLE';END IF;
    IF ticket.verified_at IS NULL THEN RAISE EXCEPTION 'BIOMETRIC_ENROLLMENT_UNVERIFIED';END IF;
    IF NOT (EXISTS(SELECT 1 FROM biometric_events WHERE id=ticket.fingerprint_event_id AND device_id=ticket.device_id AND pin=ticket.pin AND verify='1' AND received_at>=ticket.created_at) OR EXISTS(SELECT 1 FROM biometric_remote_jobs WHERE token_hash=ticket.token_hash AND device_id=ticket.device_id AND pin=ticket.pin AND return_code=0 AND completed_at IS NOT NULL)) THEN RAISE EXCEPTION 'BIOMETRIC_ENROLLMENT_UNVERIFIED';END IF;
    IF person_kind='member' THEN SELECT count(*) INTO matched FROM members WHERE id=person_id AND admin_id=gym AND location_id=branch AND archived_at IS NULL;
    ELSE SELECT count(*) INTO matched FROM users WHERE id=person_id AND created_by=gym AND location_id=branch AND role IN ('manager','supervisor') AND archived_at IS NULL;END IF;
    IF matched<>1 THEN RAISE EXCEPTION 'BIOMETRIC_ENROLLMENT_SCOPE';END IF;
    IF ticket.account_prefix IS NOT NULL THEN
     IF person_kind='member' AND (ticket.account_prefix<>'ME' OR NOT EXISTS(SELECT 1 FROM members WHERE id=person_id AND public_id=ticket.pin)) THEN RAISE EXCEPTION 'BIOMETRIC_ENROLLMENT_SCOPE';END IF;
     IF person_kind='staff' AND NOT EXISTS(SELECT 1 FROM users WHERE id=person_id AND public_id=ticket.pin AND (role='manager' AND ticket.account_prefix='MA' OR role='supervisor' AND (ticket.account_prefix='EM' OR ticket.account_prefix='TR' AND EXISTS(SELECT 1 FROM employee_roles r WHERE r.id=users.employee_role_id AND r.admin_id=gym AND lower(r.name)='trainer')))) THEN RAISE EXCEPTION 'BIOMETRIC_ENROLLMENT_SCOPE';END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM biometric_mappings WHERE device_id=ticket.device_id AND pin=ticket.pin) THEN RAISE EXCEPTION 'BIOMETRIC_ALREADY_LINKED';END IF;
    INSERT INTO biometric_mappings(device_id,pin,admin_id,location_id,member_id,user_id) VALUES(ticket.device_id,ticket.pin,gym,branch,CASE WHEN person_kind='member' THEN person_id END,CASE WHEN person_kind='staff' THEN person_id END);
    UPDATE biometric_enrollments SET used_at=now(),member_id=CASE WHEN person_kind='member' THEN person_id END,user_id=CASE WHEN person_kind='staff' THEN person_id END WHERE token_hash=ticket_hash;
    IF ticket.fingerprint_event_id IS NOT NULL THEN PERFORM process_biometric_event(ticket.fingerprint_event_id);END IF;
    RETURN jsonb_build_object('deviceId',ticket.device_id,'pin',ticket.pin,'verified',true);
   END $fn$`
 ]);
}
