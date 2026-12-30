import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureDeviceAllocationSchema} from './biometric-allocation-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureDeviceAllocationSchema(neon(process.env.DATABASE_URL));
console.log('Device release and reallocation schema installed; no assignment was changed.');
