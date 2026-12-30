import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL);
await sql`ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS capabilities JSONB,ADD COLUMN IF NOT EXISTS capabilities_seen_at TIMESTAMPTZ`;
console.log('Reader metadata schema installed; credentials and assignments unchanged.');
