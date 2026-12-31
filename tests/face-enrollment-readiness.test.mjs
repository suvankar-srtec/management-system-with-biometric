import test from 'node:test';
import assert from 'node:assert/strict';
import {faceEnrollmentReadiness, enableFaceEnrollment} from '../lib/face-enrollment-readiness.mjs';
const now = Date.now();
const serial = 'FACE-TEST';
function fixture({installed = true, device = {}, history = []} = {}) {
  let writes = 0;
  const row = device === null ? null : {serial, enabled: true, assigned: true, released: false, remote_enrollment_enabled: true, organization_enabled: true, receiver_ready: true, face_support: 'true', device_contact_at: new Date(now).toISOString(), ...device};
  const sql = async (parts, ...values) => {
    const query = parts.join('?');
    if (query.includes('information_schema.columns')) return [{installed}];
    assert.deepEqual(values, [serial]);
    assert.doesNotMatch(query, /SELECT\s+(?:d\.)?(?:token_hash|receiver_config_ciphertext)|template|password/i);
    if (query.startsWith('UPDATE')) {assert.match(query, /d.serial=/);assert.match(query, /AND d.enabled AND d.released_at IS NULL/);writes++;row.remote_enrollment_enabled = true;return [{serial}];}
    return [...history, ...(row ? [row] : [])];
  };
  return {sql, writes: () => writes};
}
test('current allocation takes precedence over stale released reader history', async () => {
  const f = fixture({history: [{serial, released: true, enabled: false, face_support: null, device_contact_at: new Date(0).toISOString()}]});
  const result = await faceEnrollmentReadiness(f.sql, serial, now);
  assert.equal(result.code, 'READY_FOR_PHYSICAL_TEST');
  assert.equal(result.online, true);
  assert.equal(result.faceSupport, 'reported_supported');
  assert.equal(result.activeAllocations, 1);
  assert.equal(result.releasedRecords, 1);
  assert.equal(f.writes(), 0);
});
test('released-only reader remains blocked with no current allocation', async () => {
  const f = fixture({device: {released: true}});
  const result = await faceEnrollmentReadiness(f.sql, serial, now);
  assert.equal(result.code, 'DEVICE_RELEASED');
  assert.equal(result.activeAllocations, 0);
  assert.equal(result.releasedRecords, 1);
});
test('face readiness requires reported support and still needs a physical camera test', async () => {
  for (const face_support of ['true', null]) {
    const {sql} = fixture({device: {face_support}});
    const result = await faceEnrollmentReadiness(sql, serial, now);
    assert.equal(result.ready, !!face_support);
    assert.equal(result.code, face_support ? 'READY_FOR_PHYSICAL_TEST' : 'FACE_CAPABILITIES_UNKNOWN');
    assert.equal(result.faceSupport, face_support ? 'reported_supported' : 'unknown');
    assert.equal(result.physicalCameraVerified, false);
  }
});
test('only the selected enabled and assigned reader gets remote enrollment enabled', async () => {
  const f = fixture({device: {remote_enrollment_enabled: false}});
  const result = await enableFaceEnrollment(f.sql, serial);
  assert.equal(result.changed, true);
  assert.equal(result.remoteEnrollmentEnabled, true);
  assert.equal(f.writes(), 1);
});
test('activation is a no-op when remote enrollment is already enabled', async () => {
  const f = fixture();
  assert.equal((await enableFaceEnrollment(f.sql, serial)).changed, false);
  assert.equal(f.writes(), 0);
});
test('unsupported, released, unassigned, disabled or unmigrated readers are not enabled', async () => {
  for (const options of [{installed: false}, {device: null}, {device: {face_support: null}}, {device: {face_support: 'false'}}, {device: {released: true}}, {device: {assigned: false}}, {device: {enabled: false}}, {device: {organization_enabled: false}}, {device: {fingerprint_expiry_guard: true}}]) {
    const f = fixture(options);
    const result = await enableFaceEnrollment(f.sql, serial);
    assert.equal(result.ready, false);
    assert.equal(result.changed, false);
    assert.equal(f.writes(), 0);
  }
});
test('offline or unregistered receivers remain unverified after activation', async () => {
  for (const device of [{device_contact_at: new Date(0).toISOString()}, {receiver_ready: false}]) {
    const f = fixture({device});
    const result = await enableFaceEnrollment(f.sql, serial);
    assert.equal(result.ready, false);
    assert.equal(result.physicalCameraVerified, false);
    assert.ok(['READER_OFFLINE','RECEIVER_NOT_REGISTERED'].includes(result.code));
  }
});
test('invalid device serials cannot query or modify the database', async () => {
  await assert.rejects(faceEnrollmentReadiness(() => {throw Error('Must not query');}, 'bad\nserial'), /INVALID_DEVICE_SERIAL/);
});
