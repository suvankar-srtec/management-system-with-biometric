import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureScanEventSchema} from './scan-event-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureScanEventSchema(neon(process.env.DATABASE_URL));
console.log('Dashboard scan reset schema ready. Attendance history is unchanged.');
