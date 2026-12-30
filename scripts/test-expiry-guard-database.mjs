// Synthetic lifecycle fixtures only; the transaction always rolls back.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {expiryGuardDDL} from './biometric-expiry-guard-schema.mjs';
import {biometricVaultApi} from '../lib/biometric-vault-api.js';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL),claims=[];
await biometricVaultApi(new Request('https://app.test/api/biometric-vault',{method:'POST',body:JSON.stringify({action:'claim',restoreOnly:true,archivedRemoval:true})}),{id:4,admin_id:8,location_id:3,member_expiry_guard:true},async(parts,...values)=>{claims.push({parts,values});return [];});
if(claims.length!==2)throw Error('CLAIM_NOT_CAPTURED');
try{await sql.transaction([
 sql`CREATE SCHEMA expiry_guard_rollback_test`,sql`SET LOCAL search_path TO expiry_guard_rollback_test`,
 sql`CREATE TABLE biometric_devices(id INTEGER PRIMARY KEY,enabled BOOLEAN,released_at TIMESTAMPTZ,admin_id INTEGER DEFAULT 8)`,
 sql`CREATE TABLE members(id INTEGER PRIMARY KEY,admin_id INTEGER,location_id INTEGER,archived_at TIMESTAMPTZ,status TEXT,valid_to DATE)`,
 sql`CREATE TABLE users(id INTEGER PRIMARY KEY,archived_at TIMESTAMPTZ)`,
 sql`CREATE TABLE biometric_mappings(device_id INTEGER,pin TEXT,admin_id INTEGER,location_id INTEGER,member_id INTEGER,user_id INTEGER)`,
 sql`CREATE TABLE biometric_vault_jobs(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,device_id INTEGER,pin TEXT,admin_id INTEGER,location_id INTEGER,subject_kind TEXT,subject_id INTEGER,operation TEXT,backup_saved BOOLEAN DEFAULT FALSE,state TEXT DEFAULT 'queued',copy_target_device_id INTEGER,copy_source_job_id INTEGER,next_attempt_at TIMESTAMPTZ DEFAULT now(),lease_until TIMESTAMPTZ,lease_hash TEXT,completed_at TIMESTAMPTZ,attempts INTEGER DEFAULT 0,error_code TEXT)`,
 sql`CREATE TABLE biometric_template_backups(device_id INTEGER,pin TEXT,subject_kind TEXT,subject_id INTEGER,fingerprint_count INTEGER)`,
 sql`CREATE TABLE biometric_remote_jobs(device_id INTEGER,dispatched_at TIMESTAMPTZ,return_code INTEGER,expires_at TIMESTAMPTZ)`,
 sql`CREATE FUNCTION biometric_restore_eligible(TEXT,INTEGER) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$ SELECT EXISTS(SELECT 1 FROM members WHERE id=$2 AND archived_at IS NULL AND status='Active' AND valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date) $$`,
 sql`CREATE FUNCTION gym_subscription_active(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,sql`CREATE FUNCTION gym_account_enabled(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,
 ...expiryGuardDDL(sql),
 sql`INSERT INTO biometric_devices(id,enabled,member_expiry_guard) VALUES(4,TRUE,TRUE),(7,TRUE,FALSE)`,
 sql`INSERT INTO members VALUES(42,8,3,NULL,'Active',(now() AT TIME ZONE 'Asia/Kolkata')::date-1),(43,8,3,NULL,'Active',(now() AT TIME ZONE 'Asia/Kolkata')::date+30)`,
 sql`INSERT INTO biometric_mappings VALUES(4,'ME-TEST-42',8,3,42,NULL),(4,'ME-TEST-43',8,3,43,NULL),(7,'ME-TEST-42',8,3,42,NULL)`,
 sql`INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation) VALUES(4,'ME-TEST-42',8,3,'member',42,'backup')`,
 sql`SELECT reconcile_member_expiry_guard(4),reconcile_member_expiry_guard(7)`,
 sql`DO $$ BEGIN IF (SELECT count(*) FROM biometric_vault_jobs WHERE expiry_guard AND operation='remove')<>1 OR EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE device_id=7 OR subject_id=43) THEN RAISE EXCEPTION 'Expiry scope or initial removal incorrect';END IF;END $$`,
 sql(claims[1].parts,...claims[1].values),
 sql`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE operation='remove' AND state='leased') THEN RAISE EXCEPTION 'Expired removal did not bypass unstarted initial backup';END IF;END $$`,
 sql`UPDATE biometric_vault_jobs SET state='complete',backup_saved=TRUE,lease_until=NULL WHERE operation='remove'`,
 sql`INSERT INTO biometric_template_backups VALUES(4,'ME-TEST-42','member',42,1)`,
 sql`UPDATE members SET valid_to=(now() AT TIME ZONE 'Asia/Kolkata')::date+30 WHERE id=42`,
 sql`SELECT reconcile_member_expiry_guard(4)`,sql`SELECT reconcile_member_expiry_guard(4)`,
 sql`DO $$ BEGIN IF (SELECT count(*) FROM biometric_vault_jobs WHERE expiry_guard AND operation='restore')<>1 THEN RAISE EXCEPTION 'Renewal restoration missing or duplicated';END IF;END $$`,
 sql(claims[1].parts,...claims[1].values),
 sql`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE operation='restore' AND state='leased') THEN RAISE EXCEPTION 'Renewal restore could not claim';END IF;END $$`,
 sql`UPDATE biometric_vault_jobs SET state='complete',lease_until=NULL WHERE operation='restore'`,
 sql`UPDATE members SET valid_to=(now() AT TIME ZONE 'Asia/Kolkata')::date-1 WHERE id=42`,sql`SELECT reconcile_member_expiry_guard(4)`,
 sql`UPDATE members SET valid_to=(now() AT TIME ZONE 'Asia/Kolkata')::date+30 WHERE id=42`,sql`SELECT reconcile_member_expiry_guard(4)`,
 sql`UPDATE members SET valid_to=(now() AT TIME ZONE 'Asia/Kolkata')::date-1 WHERE id=42`,sql`SELECT reconcile_member_expiry_guard(4)`,sql`SELECT reconcile_member_expiry_guard(4)`,
 sql`DO $$ BEGIN IF (SELECT count(*) FROM biometric_vault_jobs WHERE operation='remove' AND state='queued')<>1 THEN RAISE EXCEPTION 'Expiry after cancelled removal failed or duplicated';END IF;RAISE EXCEPTION 'EXPIRY_GUARD_ROLLBACK_OK';END $$`
]);throw Error('Missing rollback');}catch(error){if(error.message!=='EXPIRY_GUARD_ROLLBACK_OK')throw error;console.log('Scoped expiry removal, renewal restoration, cancellation and repeated expiry passed; all fixtures rolled back.');}
