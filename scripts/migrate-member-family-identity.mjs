import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureMemberFamilyIdentitySchema} from './member-family-identity-schema.mjs';
env.loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('Database is not configured');
await ensureMemberFamilyIdentitySchema(neon(process.env.DATABASE_URL));
console.log('Parent names and company ID types are ready. Existing member records are preserved.');
