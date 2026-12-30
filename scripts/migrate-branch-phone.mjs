import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureBranchPhoneSchema} from './branch-phone-schema.mjs';
env.loadEnvConfig(process.cwd());await ensureBranchPhoneSchema(neon(process.env.DATABASE_URL));console.log('Branch phone guard installed. Existing accounts are preserved.');
