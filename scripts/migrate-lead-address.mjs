import {createDatabaseClient as neon} from '../lib/database-client.mjs';
if(!process.env.DATABASE_URL)process.loadEnvFile('.env.local');
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required');
await neon(process.env.DATABASE_URL)`ALTER TABLE gym_leads ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT ''`;
console.log('Optional lead address field installed. Existing lead records preserved.');
