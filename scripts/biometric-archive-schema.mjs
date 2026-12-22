export function archiveLifecycleQuery(sql){
 return sql`CREATE OR REPLACE FUNCTION queue_biometric_archive() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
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
  AND (operation_name='remove' OR NOT m.manual_copy)
  AND (operation_name='remove' OR EXISTS(SELECT 1 FROM biometric_template_backups b WHERE b.device_id=m.device_id AND b.pin=m.pin) OR EXISTS(SELECT 1 FROM biometric_vault_jobs j WHERE j.device_id=m.device_id AND j.pin=m.pin AND j.operation='remove' AND j.state<>'complete'));
  RETURN NEW;
 END $fn$`;
}
