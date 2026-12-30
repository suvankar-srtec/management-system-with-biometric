import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureMemberDetailKeysSchema} from './member-detail-keys-schema.mjs';
env.loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('Database is not configured');
await ensureMemberDetailKeysSchema(neon(process.env.DATABASE_URL));
console.log('Company member keys are ready. Member values are unchanged.');
