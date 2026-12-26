export function faceEnrollmentDDL(sql){return [
 sql`ALTER TABLE biometric_remote_jobs ADD COLUMN IF NOT EXISTS enrollment_method TEXT NOT NULL DEFAULT 'fingerprint' CHECK(enrollment_method IN('fingerprint','face')),ADD COLUMN IF NOT EXISTS face_upload_verified_at TIMESTAMPTZ`
];}
