import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
env.loadEnvConfig(process.cwd());
await neon(process.env.DATABASE_URL).query('ALTER TABLE biometric_devices ADD COLUMN IF NOT EXISTS ip_address INET');
console.log('Device IP address field installed.');
