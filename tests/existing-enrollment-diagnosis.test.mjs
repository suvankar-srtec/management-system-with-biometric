import test from 'node:test';import assert from 'node:assert/strict';import {existingEnrollmentIssue,diagnoseExistingMemberEnrollment} from '../lib/existing-member-enrollment.mjs';
const ready={member_found:true,reader_found:true,reader_enabled:true,remote_enabled:true,organization_enabled:true,valid_pin:true};
test('enrollment messages distinguish stale mapping, active registration and pending lifecycle work',()=>{assert.equal(existingEnrollmentIssue(ready).code,'ENROLLMENT_READY');assert.match(existingEnrollmentIssue({...ready,linked:true}).error,/Deleting the user on the reader does not remove/);assert.equal(existingEnrollmentIssue({...ready,device_busy:true}).code,'DEVICE_ENROLLMENT_BUSY');assert.equal(existingEnrollmentIssue({...ready,lifecycle_pending:true}).code,'BIOMETRIC_LIFECYCLE_PENDING');assert.equal(existingEnrollmentIssue({...ready,reader_found:false}).code,'DEVICE_ASSIGNMENT_CHANGED');});
test('diagnostic is read-only and scopes member, device and manager branch without returning secrets',async()=>{const result=await diagnoseExistingMemberEnrollment(async(parts,...values)=>{const query=parts.join('?');assert.match(query,/admin_id=\?/);assert.match(query,/location_id=\?/);assert.doesNotMatch(query,/INSERT INTO|UPDATE |DELETE FROM/);assert.ok(values.includes(7));assert.ok(values.includes(3));return [{...ready,linked:true}];},{gym:7,branch:3,memberId:42,deviceId:4});assert.equal(result.code,'BIOMETRIC_ALREADY_LINKED');});

test('expired assigned memberships remain blocked while eligible imported profiles can enroll',()=>{assert.equal(existingEnrollmentIssue({...ready,member_eligible:false}).code,'MEMBERSHIP_RENEWAL_REQUIRED');assert.equal(existingEnrollmentIssue({...ready,member_eligible:true}).code,'ENROLLMENT_READY');});
test('unsupported and unreported face support are separate from a supported reader',()=>{
 assert.equal(existingEnrollmentIssue({...ready,face_unsupported:true}).code,'FACE_UNSUPPORTED');
 assert.equal(existingEnrollmentIssue({...ready,face_unknown:true}).code,'FACE_CAPABILITIES_UNKNOWN');
 assert.equal(existingEnrollmentIssue({...ready,face_guard_review:true}).code,'FACE_EXPIRY_GUARD_REVIEW_REQUIRED');
 assert.equal(existingEnrollmentIssue({...ready,face_unsupported:false,face_unknown:false}).code,'ENROLLMENT_READY');
});
