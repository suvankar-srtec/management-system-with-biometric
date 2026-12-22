// Synthetic templates and accounts only; the sentinel rolls the whole schema back.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureBiometricVaultSchema} from './biometric-vault-schema.mjs';
import {ensureBiometricRestoreSchema} from './biometric-restore-schema.mjs';
import {finishManualCopy} from '../lib/biometric-manual-copy.mjs';
import {manualSyncApi} from '../lib/biometric-manual-sync-api.js';
import {biometricVaultApi} from '../lib/biometric-vault-api.js';
import {sealTemplate,vaultContext,snapshotDigest,templateSnapshot} from '../lib/biometric-template-vault.mjs';
import {tokenHash} from '../lib/password.mjs';
env.loadEnvConfig(process.cwd());const sql=neon(process.env.DATABASE_URL),ddl=[],copyQueries=[],claimQueries=[];
const captureDdl=(parts,...values)=>sql(parts,...values);captureDdl.transaction=async rows=>{ddl.push(...rows);return [];};await ensureBiometricVaultSchema(captureDdl);await ensureBiometricRestoreSchema((parts,...values)=>{ddl.push(sql(parts,...values));return [];});
const job={id:1,device_id:4,copy_target_device_id:5,admin_id:7,location_id:3,subject_kind:'member',subject_id:42,pin:'ME-TEST-42'},lease='b'.repeat(64);
const snapshot=templateSnapshot({format:'zk-finger-vx10',serial:'SOURCE',pin:job.pin,profile:{name:'Synthetic',password:'',card:'0',privilege:0,enabled:true},fingers:[{index:1,flag:1,length:4,template:'dGVz'}]},{serial:'SOURCE',pin:job.pin});
const ciphertext=sealTemplate(snapshot,vaultContext(job)),digest=snapshotDigest(snapshot);
await finishManualCopy(async(parts,...values)=>{const text=parts.join('?');if(text.startsWith('SELECT id,serial'))return [{id:5,serial:'TARGET',admin_id:7,location_id:3}];if(text.startsWith('SELECT ciphertext'))return [{ciphertext,digest,mobile_snapshot:'synthetic'}];copyQueries.push(sql(parts,...values));return [{id:1}];},job,{serial:'SOURCE'},lease);
const queueQueries=[];let calls=0;const capture=(parts,...values)=>{if(++calls===1)return [{id:4,serial:'SOURCE',location_id:3,enabled:true},{id:5,serial:'TARGET',location_id:3,enabled:true}];if(calls===2)return [{pin:job.pin,member_id:42,user_id:null}];return sql(parts,...values);};capture.transaction=async rows=>{queueQueries.push(...rows);return [[{id:1}]];};
const queued=await manualSyncApi(new Request('https://app.test/api/biometric-manual-sync?adminId=7',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify({sourceDeviceId:4,targetDeviceId:5,pins:[job.pin]})}),{role:'admin',id:7},capture);if(queued.status!==202)throw Error('Synthetic manual request failed');
await biometricVaultApi(new Request('https://app.test/api/biometric-vault',{method:'POST',body:JSON.stringify({action:'claim',restoreOnly:true,archivedRemoval:true,manualCopy:true})}),{id:4,serial:'SOURCE',admin_id:7,location_id:3,enabled:true,allowed:true},async(parts,...values)=>{claimQueries.push(sql(parts,...values));return [];});
const targetClaims=[];await biometricVaultApi(new Request('https://app.test/api/biometric-vault',{method:'POST',body:JSON.stringify({action:'claim',restoreOnly:true,archivedRemoval:true,manualCopy:true})}),{id:5,serial:'TARGET',admin_id:7,location_id:3,enabled:true,allowed:true},async(parts,...values)=>{targetClaims.push(sql(parts,...values));return [];});
try{
 await sql.transaction([
  sql`CREATE SCHEMA biometric_manual_copy_rollback_test`,sql`SET LOCAL search_path TO biometric_manual_copy_rollback_test`,
  sql`CREATE TABLE users(id INTEGER PRIMARY KEY,archived_at TIMESTAMPTZ,phone TEXT)`,
  sql`CREATE TABLE members(id INTEGER PRIMARY KEY,admin_id INTEGER DEFAULT 7,archived_at TIMESTAMPTZ,phone TEXT,status TEXT DEFAULT 'Active',valid_from DATE DEFAULT CURRENT_DATE,valid_to DATE DEFAULT CURRENT_DATE+30)`,
  sql`CREATE TABLE biometric_devices(id INTEGER PRIMARY KEY,serial TEXT,admin_id INTEGER,location_id INTEGER,enabled BOOLEAN DEFAULT TRUE)`,
  sql`CREATE TABLE biometric_mappings(device_id INTEGER,pin TEXT,admin_id INTEGER,location_id INTEGER,member_id INTEGER,user_id INTEGER,PRIMARY KEY(device_id,pin),UNIQUE(device_id,member_id),UNIQUE(device_id,user_id))`,
  sql`CREATE TABLE biometric_remote_jobs(device_id INTEGER,dispatched_at TIMESTAMPTZ,return_code INTEGER,expires_at TIMESTAMPTZ)`,
  sql`CREATE FUNCTION gym_account_enabled(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,sql`CREATE FUNCTION gym_subscription_active(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,...ddl,
  sql`INSERT INTO users VALUES(7,NULL,'synthetic')`,sql`INSERT INTO members(id,phone) VALUES(42,'synthetic')`,sql`INSERT INTO biometric_devices(id,serial,admin_id,location_id) VALUES(4,'SOURCE',7,3),(5,'TARGET',7,3)`,
  sql`INSERT INTO biometric_mappings VALUES(4,'ME-TEST-42',7,3,42,NULL)`,sql`DELETE FROM biometric_vault_jobs`,sql`ALTER TABLE biometric_vault_jobs ALTER COLUMN id RESTART WITH 1`,
  ...queueQueries,...claimQueries,
  sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE id=1 AND state='leased' AND copy_target_device_id=5) THEN RAISE EXCEPTION 'Manual source backup was not claimed';END IF;END $fn$`,
  sql`UPDATE biometric_vault_jobs SET state='leased',backup_saved=TRUE,lease_hash=${tokenHash(lease)},lease_until=now()+interval '2 minutes' WHERE id=1`,
  sql`INSERT INTO biometric_template_backups(device_id,pin,admin_id,location_id,subject_kind,subject_id,mobile_snapshot,ciphertext,fingerprint_count,digest) VALUES(4,'ME-TEST-42',7,3,'member',42,'synthetic',${ciphertext},1,${digest})`,
  ...copyQueries,
  sql`SELECT 1/(CASE WHEN EXISTS(SELECT 1 FROM biometric_template_backups WHERE device_id=4 AND digest=${digest}) THEN 1 ELSE 0 END) AS source_unchanged`,
  sql`DO $fn$ BEGIN
   IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE id=1 AND state='complete') THEN RAISE EXCEPTION 'Source backup not complete';END IF;
   IF (SELECT count(*) FROM biometric_vault_jobs WHERE copy_source_job_id=1 AND device_id=5 AND operation='restore' AND state='queued')<>1 THEN RAISE EXCEPTION 'Destination restore not queued exactly once';END IF;
   IF (SELECT count(*) FROM biometric_mappings WHERE member_id=42)<>2 THEN RAISE EXCEPTION 'Source mapping changed';END IF;
   IF NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE device_id=5 AND manual_copy) OR EXISTS(SELECT 1 FROM biometric_mappings WHERE device_id=4 AND manual_copy) THEN RAISE EXCEPTION 'Origin device tracking changed';END IF;
   IF EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE operation='remove') THEN RAISE EXCEPTION 'Copy attempted removal';END IF;
  END $fn$`,
  sql`UPDATE members SET archived_at=now() WHERE id=42`,...claimQueries,...targetClaims,
  sql`DO $fn$ BEGIN
   IF (SELECT count(*) FROM biometric_vault_jobs WHERE operation='remove' AND state='leased')<>2 THEN RAISE EXCEPTION 'Manual copy blocked deletion cleanup';END IF;
   IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE copy_source_job_id=1 AND state='complete' AND error_code='ACCOUNT_ARCHIVED') THEN RAISE EXCEPTION 'Archived manual restore was not cancelled';END IF;
  END $fn$`,
  sql`UPDATE biometric_vault_jobs SET state='complete',lease_hash=NULL,lease_until=NULL WHERE operation='remove'`,sql`UPDATE members SET archived_at=NULL WHERE id=42`,
  sql`DO $fn$ BEGIN
   IF EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE device_id=5 AND operation='restore' AND state<>'complete') THEN RAISE EXCEPTION 'Copied reader restored without a manual request';END IF;
   IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE device_id=4 AND operation='restore' AND state='queued') THEN RAISE EXCEPTION 'Origin reader restoration changed';END IF;
   RAISE EXCEPTION 'MANUAL_COPY_TEST_PASSED_ROLLBACK';END $fn$`
 ]);throw Error('Rollback sentinel missing');
}catch(error){if(error.message!=='MANUAL_COPY_TEST_PASSED_ROLLBACK')throw error;console.log('Manual source backup claim, atomic destination mapping/backup/restore, and unchanged source verified; all fixtures rolled back.');}
