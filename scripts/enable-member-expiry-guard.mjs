import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {vaultKey} from '../lib/biometric-template-vault.mjs';
import {expiryGuardDDL} from './biometric-expiry-guard-schema.mjs';
env.loadEnvConfig(process.cwd());
const [serial,confirmation]=process.argv.slice(2);
if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||'')||confirmation!=='--fingerprint-only')throw Error('Usage: node scripts/enable-member-expiry-guard.mjs SERIAL --fingerprint-only');
vaultKey(); // Refuse enrollment removal if encrypted backup is not configured.
const sql=neon(process.env.DATABASE_URL);
const [device]=await sql`SELECT id,capabilities->'methods'->>'face' AS face FROM biometric_devices WHERE serial=${serial} AND enabled AND released_at IS NULL`;
if(!device)throw Error('Enabled allocated reader not found; nothing changed.');
if(device.face==='true')throw Error('Fingerprint-only expiry guard cannot be enabled on a reader reporting face support.');
await sql.transaction(expiryGuardDDL(sql));
await sql.transaction([
 sql`UPDATE biometric_devices SET member_expiry_guard=TRUE WHERE id=${device.id} AND serial=${serial} AND enabled AND released_at IS NULL`,
 sql`SELECT reconcile_member_expiry_guard(${device.id})`
]);
console.log(JSON.stringify({serial,expiryGuardEnabled:true,mode:'verified encrypted backup before reader removal; restore after renewal',otherReadersUnchanged:true}));
