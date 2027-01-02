// Operator-requested linking of an existing reader identity, backed by a recent
// successful Face punch. Never enrolls, copies templates or changes other links.
export async function linkExistingFaceMember(sql,{serial,memberId,apply=false}){
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||'')||!/^ME-[A-Z0-9]{4}-\d{2,}$/.test(memberId||''))throw Error('INVALID_LINK_TARGET');
 const [target]=await sql`SELECT d.id AS "deviceId",m.id AS "memberRecordId",
  d.enabled AND gym_account_enabled(d.admin_id) AND gym_subscription_active(d.admin_id) AND m.status='Active' AND m.valid_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND m.valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date AND NOT COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE) AS eligible,
  EXISTS(SELECT 1 FROM biometric_events e WHERE e.device_id=d.id AND e.admin_id=m.admin_id AND e.location_id=m.location_id AND e.pin=m.public_id AND e.verify='15' AND e.received_at>now()-interval '24 hours' AND e.device_time AT TIME ZONE 'Asia/Kolkata' BETWEEN now()-interval '24 hours' AND now()+interval '5 minutes') AS "faceScanFound",
  EXISTS(SELECT 1 FROM biometric_mappings b WHERE b.device_id=d.id AND (b.pin=m.public_id OR b.member_id=m.id) AND (b.pin<>m.public_id OR b.member_id IS DISTINCT FROM m.id OR b.admin_id<>m.admin_id OR b.location_id<>m.location_id)) AS conflict,
  EXISTS(SELECT 1 FROM biometric_mappings b WHERE b.device_id=d.id AND b.pin=m.public_id AND b.member_id=m.id AND b.admin_id=m.admin_id AND b.location_id=m.location_id) AS linked
  FROM biometric_devices d JOIN members m ON m.admin_id=d.admin_id AND m.location_id=d.location_id
  WHERE d.serial=${serial} AND d.released_at IS NULL AND m.public_id=${memberId} AND m.archived_at IS NULL`;
 const code=!target?'MEMBER_READER_ASSIGNMENT_MISMATCH':target.conflict?'LINK_CONFLICT':!target.eligible?'MEMBER_OR_READER_INELIGIBLE':!target.faceScanFound?'RECENT_FACE_SCAN_REQUIRED':'READY_TO_LINK';
 if(code!=='READY_TO_LINK'||!apply)return {readOnly:true,serial,memberId,code,alreadyLinked:target?.linked===true};
 const results=await sql.transaction([
  sql`SELECT pg_advisory_xact_lock(8941,${target.deviceId})`,
  sql`WITH target AS MATERIALIZED (
   SELECT d.id AS device_id,d.admin_id,d.location_id,m.id AS member_id,m.public_id AS pin FROM biometric_devices d JOIN members m ON m.admin_id=d.admin_id AND m.location_id=d.location_id
   WHERE d.id=${target.deviceId} AND d.serial=${serial} AND d.released_at IS NULL AND d.enabled AND m.id=${target.memberRecordId} AND m.public_id=${memberId} AND m.archived_at IS NULL
   AND gym_account_enabled(d.admin_id) AND gym_subscription_active(d.admin_id) AND m.status='Active' AND m.valid_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND m.valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date
   AND NOT COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE)
   AND NOT EXISTS(SELECT 1 FROM biometric_mappings b WHERE b.device_id=d.id AND (b.pin=m.public_id OR b.member_id=m.id) AND (b.pin<>m.public_id OR b.member_id IS DISTINCT FROM m.id OR b.admin_id<>m.admin_id OR b.location_id<>m.location_id))
   AND EXISTS(SELECT 1 FROM biometric_events e WHERE e.device_id=d.id AND e.admin_id=m.admin_id AND e.location_id=m.location_id AND e.pin=m.public_id AND e.verify='15' AND e.received_at>now()-interval '24 hours' AND e.device_time AT TIME ZONE 'Asia/Kolkata' BETWEEN now()-interval '24 hours' AND now()+interval '5 minutes')
   FOR SHARE OF d,m)
   INSERT INTO biometric_mappings(device_id,pin,admin_id,location_id,member_id) SELECT device_id,pin,admin_id,location_id,member_id FROM target ON CONFLICT DO NOTHING RETURNING device_id`,
  sql`SELECT e.id,process_biometric_event(e.id) AS result FROM biometric_events e JOIN biometric_mappings b ON b.device_id=e.device_id AND b.pin=e.pin AND b.admin_id=e.admin_id AND b.location_id=e.location_id
   WHERE b.device_id=${target.deviceId} AND b.member_id=${target.memberRecordId} AND b.pin=${memberId} AND e.verify='15' AND e.result='Unmapped' AND e.processed_at IS NULL AND e.received_at>now()-interval '24 hours' ORDER BY e.id LIMIT 100`,
  sql`SELECT EXISTS(SELECT 1 FROM biometric_mappings WHERE device_id=${target.deviceId} AND member_id=${target.memberRecordId} AND pin=${memberId}) AS linked`
 ]);
 return {readOnly:false,serial,memberId,linked:results[3]?.[0]?.linked===true,mappingAdded:results[1]?.length>0,reprocessedScans:results[2]||[]};
}
