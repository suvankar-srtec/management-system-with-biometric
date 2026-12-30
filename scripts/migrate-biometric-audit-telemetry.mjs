import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {deviceHeartbeatAuditQuery} from './biometric-audit-telemetry.mjs';
env.loadEnvConfig(process.cwd());
await deviceHeartbeatAuditQuery(neon(process.env.DATABASE_URL));
console.log('Heartbeat-only updates no longer create business audit records. Existing history is unchanged.');
