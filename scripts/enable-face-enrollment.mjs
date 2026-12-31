import env from '@next/env';
import {createDatabaseClient} from '../lib/database-client.mjs';
import {enableFaceEnrollment} from '../lib/face-enrollment-readiness.mjs';

env.loadEnvConfig(process.cwd());
const serial = process.argv[2];
if (!/^[A-Za-z0-9_-]{1,64}$/.test(serial || '')) throw Error('Usage: node scripts/enable-face-enrollment.mjs DEVICE_SERIAL');
const sql = createDatabaseClient();
try {
  const report = await enableFaceEnrollment(sql, serial);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ready) process.exitCode = 2;
} catch (error) {
  console.error(JSON.stringify({activationFailed: true, code: error.code || 'DATABASE_UNAVAILABLE'}));
  process.exitCode = 1;
} finally {if (sql.end) await sql.end();}
