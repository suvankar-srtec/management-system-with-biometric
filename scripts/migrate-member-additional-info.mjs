import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureMemberAdditionalInfoSchema} from './member-additional-info-schema.mjs';
env.loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('Database is not configured');
await ensureMemberAdditionalInfoSchema(neon(process.env.DATABASE_URL));
console.log('Member key/value details are ready. Existing profile fields are preserved.');
