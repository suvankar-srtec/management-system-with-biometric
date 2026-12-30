import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureManualSyncSchema} from './biometric-manual-sync-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureManualSyncSchema(neon(process.env.DATABASE_URL));
console.log('Manual biometric copy schema installed; no users or device templates changed.');
