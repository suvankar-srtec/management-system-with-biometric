// Reader contact and capability observations are operational telemetry. They must
// not create business audit events or invalidate every company's dashboard.
export function deviceHeartbeatAuditQuery(sql){
 return sql`CREATE OR REPLACE FUNCTION capture_business_audit() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
 BEGIN
  IF TG_OP='UPDATE' AND TG_TABLE_NAME='biometric_devices' AND
   (to_jsonb(OLD)-ARRAY['last_seen_at','device_contact_at','capabilities','capabilities_seen_at','receiver_registered_at','receiver_registered_hash']) IS NOT DISTINCT FROM
   (to_jsonb(NEW)-ARRAY['last_seen_at','device_contact_at','capabilities','capabilities_seen_at','receiver_registered_at','receiver_registered_hash'])
  THEN RETURN NEW;END IF;
  IF TG_OP='DELETE' THEN PERFORM record_business_audit(TG_TABLE_NAME,to_jsonb(OLD),TG_OP,to_jsonb(OLD),NULL);RETURN OLD;
  ELSIF TG_OP='INSERT' THEN PERFORM record_business_audit(TG_TABLE_NAME,to_jsonb(NEW),TG_OP,NULL,to_jsonb(NEW));RETURN NEW;
  ELSE PERFORM record_business_audit(TG_TABLE_NAME,to_jsonb(NEW),TG_OP,to_jsonb(OLD),to_jsonb(NEW));RETURN NEW;END IF;
 END $fn$`;
}
