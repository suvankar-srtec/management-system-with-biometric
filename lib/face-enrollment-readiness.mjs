// Operational metadata only: never return device credentials or face templates.
export async function faceEnrollmentReadiness(sql, serial, now = Date.now()) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(serial || '')) throw Error('INVALID_DEVICE_SERIAL');
  const [schema] = await sql`SELECT
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='biometric_remote_jobs' AND column_name='enrollment_method')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='biometric_remote_jobs' AND column_name='face_upload_verified_at')
    AND to_regprocedure('public.start_account_biometric_enrollment(text,integer,integer,integer,text,integer,text)') IS NOT NULL AS installed`;
  const devices = await sql`SELECT d.serial,d.enabled,d.remote_enrollment_enabled,d.released_at IS NOT NULL AS released,
    d.admin_id IS NOT NULL AND d.location_id IS NOT NULL AS assigned,
    d.receiver_registered_hash=d.token_hash AS receiver_ready,d.device_contact_at,
    to_jsonb(d)->'capabilities'->>'model' AS model,to_jsonb(d)->'capabilities'->>'firmware' AS firmware,
    to_jsonb(d)->'capabilities'->>'faceVersion' AS face_version,
    to_jsonb(d)->'capabilities'->'methods'->>'face' AS face_support,
    COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE) AS fingerprint_expiry_guard,
    gym_account_enabled(d.admin_id) AND gym_subscription_active(d.admin_id) AS organization_enabled
    FROM biometric_devices d WHERE d.serial=${serial} ORDER BY d.id DESC`;
  // Released allocations are retained as history after a reader is reassigned.
  const device = devices.find(row => row.released === false) || devices[0];
  if (!device) return {serial, schemaInstalled: schema?.installed === true, found: false, ready: false, code: 'DEVICE_NOT_REGISTERED'};
  const age = now - Date.parse(device.device_contact_at || '');
  const online = Number.isFinite(age) && age >= -300000 && age <= 120000;
  const code = !schema?.installed ? 'FACE_MIGRATION_REQUIRED' : device.released ? 'DEVICE_RELEASED' : !device.assigned ? 'DEVICE_NOT_ASSIGNED' : !device.enabled ? 'DEVICE_DISABLED' : !device.organization_enabled ? 'ORGANIZATION_DISABLED' : device.face_support === 'false' ? 'FACE_UNSUPPORTED' : device.face_support !== 'true' ? 'FACE_CAPABILITIES_UNKNOWN' : device.fingerprint_expiry_guard ? 'FACE_EXPIRY_GUARD_REVIEW_REQUIRED' : !device.remote_enrollment_enabled ? 'REMOTE_ENROLLMENT_DISABLED' : !device.receiver_ready ? 'RECEIVER_NOT_REGISTERED' : !online ? 'READER_OFFLINE' : 'READY_FOR_PHYSICAL_TEST';
  return {
    serial, found: true, schemaInstalled: schema?.installed === true,
    activeAllocations: devices.filter(row => row.released === false).length,
    releasedRecords: devices.filter(row => row.released === true).length,
    model: device.model || null, firmware: device.firmware || null, faceVersion: device.face_version || null,
    faceSupport: device.face_support === 'true' ? 'reported_supported' : device.face_support === 'false' ? 'reported_unsupported' : 'unknown',
    remoteEnrollmentEnabled: device.remote_enrollment_enabled === true,
    receiverReady: device.receiver_ready === true, online, deviceContactAt: device.device_contact_at,
    fingerprintOnlyExpiryGuard: device.fingerprint_expiry_guard === true,
    ready: code === 'READY_FOR_PHYSICAL_TEST', code, physicalCameraVerified: false
  };
}

export async function enableFaceEnrollment(sql, serial) {
  const before = await faceEnrollmentReadiness(sql, serial);
  if (!['REMOTE_ENROLLMENT_DISABLED', 'RECEIVER_NOT_REGISTERED', 'READER_OFFLINE', 'READY_FOR_PHYSICAL_TEST'].includes(before.code)) return {...before, changed: false};
  if (before.remoteEnrollmentEnabled) return {...before, changed: false};
  const rows = await sql`UPDATE biometric_devices d SET remote_enrollment_enabled=TRUE
    WHERE d.serial=${serial} AND d.enabled AND d.released_at IS NULL
    AND d.admin_id IS NOT NULL AND d.location_id IS NOT NULL
    AND gym_account_enabled(d.admin_id) AND gym_subscription_active(d.admin_id)
    AND COALESCE(to_jsonb(d)->'capabilities'->'methods'->>'face','false')='true'
    AND NOT COALESCE((to_jsonb(d)->>'member_expiry_guard')::boolean,FALSE)
    AND NOT d.remote_enrollment_enabled RETURNING serial`;
  return {...await faceEnrollmentReadiness(sql, serial), changed: rows.length > 0};
}
