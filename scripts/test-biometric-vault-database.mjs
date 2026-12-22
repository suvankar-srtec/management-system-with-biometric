// Real lifecycle queries against synthetic accounts/templates in a rolled-back schema.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureBiometricVaultSchema} from './biometric-vault-schema.mjs';
import {ensureBiometricRestoreSchema} from './biometric-restore-schema.mjs';
import {biometricVaultApi} from '../lib/biometric-vault-api.js';
import {snapshotDigest} from '../lib/biometric-template-vault.mjs';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL),ddl=[];
const captureDdl=(parts,...values)=>sql(parts,...values);captureDdl.transaction=async queries=>{ddl.push(...queries);return [];};await ensureBiometricVaultSchema(captureDdl);
await ensureBiometricRestoreSchema((parts,...values)=>{ddl.push(sql(parts,...values));return Promise.resolve([]);});
const device={id:4,serial:'TEST',admin_id:7,location_id:3},snapshot={format:'zk-finger-vx10',serial:'TEST',pin:'ME-TEST-42',profile:{name:'Test',password:'',card:'0',privilege:0,enabled:true},fingers:[{index:1,flag:1,length:4,template:'dGVzdA=='}]};
let phase=1,ciphertext,backedUp=false;const queries=[];
const fixture=()=>({id:phase,device_id:4,pin:'ME-TEST-42',admin_id:7,location_id:3,subject_kind:'member',subject_id:42,operation:phase===1?'remove':'restore',backup_saved:backedUp});
const capture=(parts,...values)=>{
 const text=parts.join('?'),query=sql(parts,...values);
 if(text.startsWith('INSERT INTO biometric_template_backups')||text.startsWith('UPDATE biometric_vault_jobs SET backup_saved'))return {query,values};
 queries.push(query);
 if(text.startsWith('SELECT ciphertext'))return Promise.resolve([{ciphertext}]);
 if(text.startsWith('SELECT digest'))return Promise.resolve([{digest:snapshotDigest(snapshot)}]);
 if(text.startsWith('UPDATE biometric_vault_jobs SET state=\'complete\''))return Promise.resolve([{id:phase}]);
 return Promise.resolve([fixture()]);
};
capture.transaction=async statements=>{for(const item of statements)queries.push(item.query);ciphertext=statements[0].values.find(value=>typeof value==='string'&&value.length>100&&/^[a-f0-9]+$/.test(value));return [[{ciphertext}],[{id:phase}]];};
const request=body=>new Request('https://app.test/api/biometric-vault',{method:'POST',body:JSON.stringify(body)});
let claim=await(await biometricVaultApi(request({action:'claim'}),device,capture)).json();
let response=await biometricVaultApi(request({action:'backup',id:1,leaseToken:claim.job.leaseToken,snapshot}),device,capture);if(response.status!==200)throw Error('Synthetic backup capture failed');backedUp=true;
response=await biometricVaultApi(request({action:'complete',id:1,leaseToken:claim.job.leaseToken,verified:true}),device,capture);if(response.status!==200)throw Error('Synthetic deletion completion failed');
const removalQueries=queries.splice(0);phase=2;
claim=await(await biometricVaultApi(request({action:'claim'}),device,capture)).json();
response=await biometricVaultApi(request({action:'complete',id:2,leaseToken:claim.job.leaseToken,verified:true,digest:snapshotDigest(snapshot)}),device,capture);if(response.status!==200)throw Error('Synthetic restoration capture failed');
const cloudClaims=[];await biometricVaultApi(request({action:'claim',restoreOnly:true}),device,async(parts,...values)=>{cloudClaims.push(sql(parts,...values));return [];});
try{
 await sql.transaction([
 sql`CREATE SCHEMA template_vault_rollback_test`,sql`SET LOCAL search_path TO template_vault_rollback_test`,
 sql`CREATE TABLE users(id INTEGER PRIMARY KEY,archived_at TIMESTAMPTZ,phone TEXT)`,
 sql`CREATE TABLE members(id INTEGER PRIMARY KEY,admin_id INTEGER DEFAULT 7,archived_at TIMESTAMPTZ,phone TEXT,status TEXT DEFAULT 'Active',valid_from DATE DEFAULT CURRENT_DATE,valid_to DATE DEFAULT CURRENT_DATE+30)`,
 sql`CREATE TABLE biometric_devices(id INTEGER PRIMARY KEY)`,
 sql`CREATE TABLE biometric_mappings(device_id INTEGER,pin TEXT,admin_id INTEGER,location_id INTEGER,member_id INTEGER,user_id INTEGER)`,
 sql`CREATE TABLE biometric_remote_jobs(device_id INTEGER,dispatched_at TIMESTAMPTZ,return_code INTEGER,expires_at TIMESTAMPTZ)`,sql`CREATE FUNCTION gym_account_enabled(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,...ddl,
 sql`INSERT INTO users VALUES(7,NULL,'+919876543210'),(43,NULL,'+919876543211')`,sql`INSERT INTO members(id,archived_at,phone) VALUES(42,NULL,'+919876543210')`,sql`INSERT INTO biometric_devices VALUES(4)`,
 sql`INSERT INTO biometric_mappings VALUES(4,'ME-TEST-42',7,3,42,NULL),(4,'EM-TEST-43',7,3,NULL,43)`,
 sql`DO $fn$ BEGIN IF (SELECT count(*) FROM biometric_vault_jobs WHERE operation='backup')<>2 THEN RAISE EXCEPTION 'Initial backups not queued';END IF;END $fn$`,
 sql`DELETE FROM biometric_vault_jobs`,sql`ALTER TABLE biometric_vault_jobs ALTER COLUMN id RESTART WITH 1`,
 sql`UPDATE members SET archived_at=now() WHERE id=42`,...removalQueries,
 sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE id=1 AND state='complete' AND backup_saved) THEN RAISE EXCEPTION 'Removal did not complete';END IF;
 IF NOT EXISTS(SELECT 1 FROM biometric_template_backups WHERE subject_id=42 AND mobile_snapshot='+919876543210' AND fingerprint_count=1 AND ciphertext~'^[a-f0-9]+$') THEN RAISE EXCEPTION 'Encrypted backup missing';END IF;END $fn$`,
 sql`UPDATE members SET archived_at=NULL WHERE id=42`,...queries,
 sql`UPDATE users SET archived_at=now() WHERE id=43`,
 sql`DO $fn$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE id=2 AND operation='restore' AND state='complete') THEN RAISE EXCEPTION 'Restore did not complete';END IF;
 IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE subject_kind='staff' AND subject_id=43 AND operation='remove' AND state='queued') THEN RAISE EXCEPTION 'Staff cleanup not queued';END IF;
 IF (SELECT count(*) FROM biometric_template_backups)<>1 OR (SELECT count(*) FROM biometric_mappings)<>2 THEN RAISE EXCEPTION 'Backups or mappings changed unexpectedly';END IF;
 END $fn$`,
 sql`UPDATE members SET archived_at=now() WHERE id=42`,
 sql`UPDATE members SET valid_to=CURRENT_DATE-1 WHERE id=42`,
 sql`UPDATE members SET archived_at=NULL WHERE id=42`,
 sql`DO $fn$ BEGIN IF (SELECT count(*) FROM biometric_vault_jobs WHERE operation='restore')<>1 THEN RAISE EXCEPTION 'Expired fingerprint restoration was queued';END IF;END $fn$`,
 sql`UPDATE members SET archived_at=now() WHERE id=42`,
 sql`UPDATE members SET valid_from=CURRENT_DATE+3,valid_to=CURRENT_DATE+33 WHERE id=42`,
 sql`UPDATE members SET archived_at=NULL WHERE id=42`,
 sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE operation='restore' AND next_attempt_at=(CURRENT_DATE+3)::timestamp AT TIME ZONE 'Asia/Kolkata') THEN RAISE EXCEPTION 'Future fingerprint restore was not deferred';END IF; END $fn$`,
 sql`UPDATE members SET valid_from=CURRENT_DATE,valid_to=CURRENT_DATE+30 WHERE id=42`,
 sql`INSERT INTO biometric_vault_jobs(device_id,pin,admin_id,location_id,subject_kind,subject_id,operation) VALUES(4,'ME-TEST-42',7,3,'member',42,'remove'),(4,'ME-TEST-42',7,3,'member',42,'restore')`,
 ...cloudClaims,
 sql`DO $fn$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE id=(SELECT max(id) FROM biometric_vault_jobs) AND operation='restore' AND state='leased') THEN RAISE EXCEPTION 'Automatic cloud restoration was not claimed';END IF;
 IF EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE pin='ME-TEST-42' AND operation IN('remove','restore') AND state='queued') THEN RAISE EXCEPTION 'Stale state changes still block cloud restoration';END IF;
 IF biometric_restore_eligible('member',99999) THEN RAISE EXCEPTION 'Missing member was eligible';END IF;
 RAISE EXCEPTION 'VAULT_TEST_PASSED_ROLLBACK';END $fn$`
 ]);throw Error('Rollback sentinel missing');
}catch(error){if(error.message!=='VAULT_TEST_PASSED_ROLLBACK')throw error;console.log('Encrypted backup, member/staff lifecycle, leased deletion confirmation and restored fingerprint linkage verified; all fixtures rolled back.');}
