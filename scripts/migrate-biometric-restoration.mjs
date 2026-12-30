import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureBiometricRestoreSchema} from './biometric-restore-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureBiometricRestoreSchema(neon(process.env.DATABASE_URL));
console.log('Cloud restoration eligibility checks installed; no device command was issued.');
