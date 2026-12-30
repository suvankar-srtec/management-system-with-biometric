import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureMemberIdentitySchema} from './member-identity-schema.mjs';
env.loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('Database is not configured');
await ensureMemberIdentitySchema(neon(process.env.DATABASE_URL));
console.log('Optional member ID field is ready. Existing member IDs are unchanged.');
