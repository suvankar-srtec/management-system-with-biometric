import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureDeviceAllocationSchema} from './biometric-allocation-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureDeviceAllocationSchema(neon(process.env.DATABASE_URL));
console.log('Device release and reallocation schema installed; no assignment was changed.');
