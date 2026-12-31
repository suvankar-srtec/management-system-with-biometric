import test from 'node:test';
import assert from 'node:assert/strict';
import {readerEnrollmentMethods} from '../lib/biometric-enrollment-methods.mjs';

test('each reader advertises only its own confirmed face capability', () => {
  const devices = [
    {id: 1, remote_enrollment_enabled: true, capabilities: {methods: {face: true, fingerprint: true}}},
    {id: 2, remote_enrollment_enabled: true, capabilities: {methods: {face: false, fingerprint: true}}},
    {id: 3, remote_enrollment_enabled: true, capabilities: {methods: {face: null, fingerprint: true}}},
    {id: 4, remote_enrollment_enabled: true, capabilities: {methods: {face: true, fingerprint: false}}}
  ];
  assert.deepEqual(devices.map(d => readerEnrollmentMethods(d).face), [true, false, false, true]);
  assert.deepEqual(devices.map(d => readerEnrollmentMethods(d).fingerprint), [true, true, true, false]);
  assert.deepEqual(devices.map(d => readerEnrollmentMethods(d).faceKnown), [true, true, false, true]);
});

test('a face reader does not enable face on an unreported or nonremote reader', () => {
  assert.equal(readerEnrollmentMethods({remote_enrollment_enabled: true}).face, false);
  assert.equal(readerEnrollmentMethods({capabilities: {methods: {face: true}}}).face, false);
  assert.equal(readerEnrollmentMethods({remote_enrollment_enabled: true, capabilities: {methods: {face: 'true'}}}).face, false);
  assert.equal(readerEnrollmentMethods().fingerprint, false);
});

test('fingerprint-only expiry restoration cannot be bypassed by choosing Face', () => {
  const result = readerEnrollmentMethods({remote_enrollment_enabled: true, fingerprint_expiry_guard: true, capabilities: {methods: {face: true, fingerprint: true}}});
  assert.equal(result.face, false);
  assert.equal(result.fingerprint, true);
});

test('remote enrollment never defaults to fingerprint before a method is chosen',async()=>{
 const {selectedEnrollmentMethod}=await import('../lib/biometric-enrollment-methods.mjs');
 for(const face of [true,false,null]){
  const methods=readerEnrollmentMethods({remote_enrollment_enabled:true,capabilities:{methods:{face,fingerprint:true}}});
  assert.equal(selectedEnrollmentMethod(methods,''),'');
  assert.equal(selectedEnrollmentMethod(methods,'fingerprint'),'fingerprint');
  assert.equal(selectedEnrollmentMethod(methods,'face'),face===true?'face':'');
 }
 assert.equal(selectedEnrollmentMethod(readerEnrollmentMethods({remote_enrollment_enabled:false}),''),'fingerprint');
});
