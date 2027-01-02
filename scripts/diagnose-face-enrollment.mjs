import env from '@next/env';
import {createDatabaseClient} from '../lib/database-client.mjs';
import {faceEnrollmentReadiness} from '../lib/face-enrollment-readiness.mjs';

env.loadEnvConfig(process.cwd());
const serial = process.argv[2];
if (!/^[A-Za-z0-9_-]{1,64}$/.test(serial || '')) throw Error('Usage: node scripts/diagnose-face-enrollment.mjs DEVICE_SERIAL');
const sql = createDatabaseClient();
try {
  const report = await faceEnrollmentReadiness(sql, serial);
  const jobs = report.schemaInstalled && report.found ? await sql`SELECT j.id,j.enrollment_method AS method,j.created_at,j.dispatched_at,j.completed_at,j.return_code,j.face_upload_verified_at,
    t.used_at IS NOT NULL AS linked,t.expires_at<=now() AS expired
    FROM biometric_remote_jobs j JOIN biometric_devices d ON d.id=j.device_id JOIN biometric_enrollments t ON t.token_hash=j.token_hash
    WHERE d.serial=${serial} AND d.released_at IS NULL ORDER BY j.id DESC LIMIT 10` : [];
  console.log(JSON.stringify({readOnly: true, ...report, recentFaceRequests: jobs.filter(job=>job.method==='face'),recentEnrollmentRequests:jobs}, null, 2));
} catch (error) {
  console.error(JSON.stringify({readOnly: true, inspectionFailed: true, code: error.code || 'DATABASE_UNAVAILABLE'}));
  process.exitCode = 1;
} finally {if (sql.end) await sql.end();}
