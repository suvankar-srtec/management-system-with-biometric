import env from '@next/env';import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {faceEnrollmentDDL} from './biometric-face-schema.mjs';
env.loadEnvConfig(process.cwd());const sql=neon(process.env.DATABASE_URL);
await sql.transaction(faceEnrollmentDDL(sql));
console.log('Face enrollment method and verification schema installed; existing requests remain fingerprint requests.');
