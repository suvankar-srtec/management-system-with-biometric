import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureReceiverRegistrySchema} from './biometric-registry-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureReceiverRegistrySchema(neon(process.env.DATABASE_URL));
console.log('Automatic receiver registration schema installed; device credentials unchanged.');
