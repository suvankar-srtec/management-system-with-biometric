import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {deviceHeartbeatAuditQuery} from './biometric-audit-telemetry.mjs';
env.loadEnvConfig(process.cwd());
await deviceHeartbeatAuditQuery(neon(process.env.DATABASE_URL));
console.log('Heartbeat-only updates no longer create business audit records. Existing history is unchanged.');
