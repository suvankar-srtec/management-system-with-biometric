import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureBranchPhoneSchema} from './branch-phone-schema.mjs';
env.loadEnvConfig(process.cwd());await ensureBranchPhoneSchema(neon(process.env.DATABASE_URL));console.log('Branch phone guard installed. Existing accounts are preserved.');
