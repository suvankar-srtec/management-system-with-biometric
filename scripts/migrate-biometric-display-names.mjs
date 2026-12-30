import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureBiometricNameSchema} from './biometric-name-schema.mjs';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL);
await ensureBiometricNameSchema(sql);
const rows=await sql`UPDATE biometric_name_updates q SET id=DEFAULT,queued_at=now(),acknowledged_at=NULL,return_code=NULL
 FROM biometric_devices d WHERE d.id=q.device_id AND d.enabled=TRUE AND d.released_at IS NULL RETURNING q.id`;
console.log('Display names queued for enabled assigned readers:',rows.length);
