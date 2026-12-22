import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureBiometricRestoreSchema} from './biometric-restore-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureBiometricRestoreSchema(neon(process.env.DATABASE_URL));
console.log('Cloud restoration eligibility checks installed; no device command was issued.');
