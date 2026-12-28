import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureScanEventSchema} from './scan-event-schema.mjs';
env.loadEnvConfig(process.cwd());
await ensureScanEventSchema(neon(process.env.DATABASE_URL));
console.log('Dashboard scan reset schema ready. Attendance history is unchanged.');
