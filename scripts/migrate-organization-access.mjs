import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureOrganizationAccessSchema} from './organization-access-schema.mjs';
if(!process.env.DATABASE_URL)process.loadEnvFile('.env.local');
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required');
const sql=neon(process.env.DATABASE_URL);
await ensureOrganizationAccessSchema(sql);
console.log('Organization role and feature settings installed. Existing accounts retain their current access.');
