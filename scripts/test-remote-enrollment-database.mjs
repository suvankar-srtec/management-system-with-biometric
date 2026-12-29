// Isolated real PostgreSQL test; fixture accounts, commands and DDL are rolled back.
import env from '@next/env';import {neon} from '@neondatabase/serverless';
import {ensureAccountIdSchema} from './account-id-schema.mjs';
import {ensureBiometricSchema} from './biometric-schema.mjs';
import {claimRemoteEnrollment,syncRemoteEnrollments} from '../lib/biometric-remote-enrollment.mjs';
env.loadEnvConfig(process.cwd());const sql=neon(process.env.DATABASE_URL),ddl=[];
const capture=(strings,...values)=>sql(strings,...values);capture.transaction=queries=>{ddl.push(...queries);return Promise.resolve([]);};await ensureBiometricSchema(capture);
async function commands(id,code){const queries=[];const collect=async(strings,...values)=>{queries.push(sql(strings,...values));return [];};await claimRemoteEnrollment(collect,{id:1},id);const claim=queries.splice(0);await syncRemoteEnrollments(collect,{id:1},[{id,returnCode:code}]);return {claim,result:queries};}
const accountDDL=[];const accountCapture=(strings,...values)=>sql(strings,...values);accountCapture.transaction=queries=>{accountDDL.push(...queries);return Promise.resolve([]);};await ensureAccountIdSchema(accountCapture);
const websiteMember=await commands(1000000004,0),websiteManager=await commands(1000000005,0),websiteEmployee=await commands(1000000006,0),websiteTrainer=await commands(1000000007,0);
const cancelled=await commands(1000000000,0),member=await commands(1000000001,0),staffCancelled=await commands(1000000002,6),staff=await commands(1000000003,0);
try{await sql.transaction([
 sql`CREATE SCHEMA remote_enrollment_rollback_test`,sql`SET LOCAL search_path TO remote_enrollment_rollback_test`,
 sql`CREATE TABLE users(id INTEGER PRIMARY KEY,created_by INTEGER,location_id INTEGER,role TEXT,archived_at TIMESTAMPTZ,name TEXT DEFAULT 'Test Company')`,sql`CREATE TABLE gym_locations(id INTEGER PRIMARY KEY,admin_id INTEGER)`,
 sql`CREATE TABLE members(id INTEGER PRIMARY KEY,admin_id INTEGER,location_id INTEGER,archived_at TIMESTAMPTZ,status TEXT,joined DATE,valid_from DATE,valid_to DATE,name TEXT DEFAULT 'Test Member')`,
 sql`CREATE TABLE attendance(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,member_id INTEGER,attended_on DATE,status TEXT,marked_by INTEGER,source TEXT,first_in_at TIMESTAMPTZ,last_out_at TIMESTAMPTZ,updated_at TIMESTAMPTZ,UNIQUE(member_id,attended_on))`,
 sql`CREATE TABLE staff_attendance(user_id INTEGER,admin_id INTEGER,location_id INTEGER,attended_on DATE,marked_by INTEGER,first_in_at TIMESTAMPTZ,last_out_at TIMESTAMPTZ,UNIQUE(user_id,attended_on))`,
 sql`CREATE FUNCTION gym_subscription_active(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,sql`CREATE FUNCTION gym_account_enabled(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,...ddl,
 sql`INSERT INTO users VALUES(1,NULL,NULL,'admin',NULL),(2,1,10,'manager',NULL)`,sql`INSERT INTO gym_locations VALUES(10,1),(11,1)`,sql`INSERT INTO biometric_devices(serial,name,admin_id,location_id,token_hash,remote_enrollment_enabled) VALUES('TEST','Test',1,10,'hash',TRUE)`,
 sql`DO $fn$ BEGIN IF start_remote_biometric_enrollment('foreign',1,9,9,'member',NULL) IS NOT NULL OR start_remote_biometric_enrollment('branch',1,1,2,'member',11) IS NOT NULL THEN RAISE EXCEPTION 'Scope bypass';END IF;END $fn$`,
 sql`SELECT start_remote_biometric_enrollment('cancel',1,1,1,'member',NULL)`,sql`UPDATE biometric_enrollments SET expires_at=now() WHERE token_hash='cancel'`,...cancelled.claim,...cancelled.result,
 sql`DO $fn$ BEGIN IF EXISTS(SELECT 1 FROM biometric_remote_jobs WHERE token_hash='cancel' AND dispatched_at IS NOT NULL) OR EXISTS(SELECT 1 FROM biometric_enrollments WHERE token_hash='cancel' AND verified_at IS NOT NULL) THEN RAISE EXCEPTION 'Cancelled form dispatched or verified';END IF;END $fn$`,
 sql`SELECT start_remote_biometric_enrollment('member',1,1,1,'member',NULL)`,
 sql`DO $fn$ BEGIN IF start_remote_biometric_enrollment('competing',1,1,2,'staff',10) IS NOT NULL THEN RAISE EXCEPTION 'Device exclusivity bypass';END IF;END $fn$`,
 ...member.result,
 sql`DO $fn$ BEGIN IF EXISTS(SELECT 1 FROM biometric_enrollments WHERE token_hash='member' AND verified_at IS NOT NULL) THEN RAISE EXCEPTION 'Undispatched result accepted';END IF;END $fn$`,
 ...member.claim,...member.result,
 sql`WITH created AS (INSERT INTO members VALUES(100,1,10,NULL,'Active','2020-01-01','2020-01-01','2099-01-01') RETURNING id) SELECT bind_biometric_enrollment('member','member',id,1,10,1) FROM created`,
 sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE member_id=100 AND pin='700002') THEN RAISE EXCEPTION 'Member mapping missing';END IF;
 IF EXISTS(SELECT 1 FROM attendance WHERE member_id=100) THEN RAISE EXCEPTION 'Enrollment was counted as attendance';END IF;
 BEGIN PERFORM bind_biometric_enrollment('member','member',100,1,10,1);RAISE EXCEPTION 'Replay accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BIOMETRIC_ENROLLMENT_EXPIRED' THEN RAISE;END IF;END;END $fn$`,
 sql`SELECT start_remote_biometric_enrollment('staff-cancel',1,1,2,'staff',10)`,...staffCancelled.claim,...staffCancelled.result,
 sql`DO $fn$ BEGIN IF EXISTS(SELECT 1 FROM biometric_enrollments WHERE token_hash='staff-cancel' AND verified_at IS NOT NULL) THEN RAISE EXCEPTION 'Device cancellation verified';END IF;END $fn$`,
 sql`SELECT start_remote_biometric_enrollment('staff',1,1,2,'staff',10)`,...staff.claim,...staff.result,
 sql`WITH created AS (INSERT INTO users VALUES(101,1,10,'supervisor',NULL) RETURNING id) SELECT bind_biometric_enrollment('staff','staff',id,1,10,2) FROM created`,
 sql`CREATE TABLE employee_roles(id INTEGER PRIMARY KEY,admin_id INTEGER,name TEXT)`,sql`ALTER TABLE users ADD COLUMN employee_role_id INTEGER`,
 sql`ALTER TABLE users ADD COLUMN public_id TEXT,ADD COLUMN gym_name TEXT DEFAULT 'Test Company'`,sql`ALTER TABLE members ADD COLUMN public_id TEXT`,sql`ALTER TABLE gym_locations ADD COLUMN name TEXT DEFAULT 'Default branch'`,...accountDDL,
 sql`DO $fn$ BEGIN IF start_automatic_biometric_enrollment('old-client',1,1,1,'member',NULL) THEN RAISE EXCEPTION 'Old client created scan-only session';END IF;END $fn$`,
 sql`INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin) VALUES('other-legacy',1,1,10,2,'member','')`,
 sql`DO $fn$ BEGIN IF start_account_biometric_enrollment('must-not-steal',1,1,1,'member',NULL,'ME') IS NOT NULL OR NOT EXISTS(SELECT 1 FROM biometric_enrollments WHERE token_hash='other-legacy' AND expires_at>now()) THEN RAISE EXCEPTION 'Another operator session was replaced';END IF;END $fn$`,
 sql`UPDATE biometric_enrollments SET expires_at=now() WHERE token_hash='other-legacy'`,
 sql`INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin) VALUES('own-legacy',1,1,10,1,'member','')`,
 sql`SELECT start_account_biometric_enrollment('website-member',1,1,1,'member',NULL,'ME')`,...websiteMember.claim,...websiteMember.result,
 sql`DO $fn$ BEGIN IF EXISTS(SELECT 1 FROM biometric_enrollments WHERE token_hash='own-legacy' AND expires_at>now()) THEN RAISE EXCEPTION 'Own stale session was not replaced';END IF;END $fn$`,
 sql`INSERT INTO members(id,admin_id,location_id,status,joined,valid_from,valid_to,public_id) VALUES(102,1,10,'Active','2020-01-01','2020-01-01','2099-01-01','WRONG-ID')`,
 sql`DO $fn$ BEGIN BEGIN PERFORM bind_biometric_enrollment('website-member','member',102,1,10,1);RAISE EXCEPTION 'Mismatched account ID accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BIOMETRIC_ENROLLMENT_SCOPE' THEN RAISE;END IF;END;END $fn$`,
 sql`UPDATE members SET public_id=(SELECT pin FROM biometric_enrollments WHERE token_hash='website-member') WHERE id=102`,sql`SELECT bind_biometric_enrollment('website-member','member',102,1,10,1)`,
 sql`SELECT start_account_biometric_enrollment('website-manager',1,1,1,'staff',NULL,'MA')`,...websiteManager.claim,...websiteManager.result,
 sql`INSERT INTO users(id,created_by,location_id,role,public_id) SELECT 103,1,10,'manager',pin FROM biometric_enrollments WHERE token_hash='website-manager'`,sql`SELECT bind_biometric_enrollment('website-manager','staff',103,1,10,1)`,
 sql`SELECT start_account_biometric_enrollment('website-employee',1,1,1,'staff',NULL,'EM')`,...websiteEmployee.claim,...websiteEmployee.result,
 sql`INSERT INTO users(id,created_by,location_id,role,public_id) SELECT 104,1,10,'supervisor',pin FROM biometric_enrollments WHERE token_hash='website-employee'`,sql`SELECT bind_biometric_enrollment('website-employee','staff',104,1,10,1)`,
 sql`INSERT INTO employee_roles(id,admin_id,name) VALUES(5,1,'Trainer')`,
 sql`SELECT start_account_biometric_enrollment('website-trainer',1,1,1,'staff',NULL,'TR')`,...websiteTrainer.claim,...websiteTrainer.result,
 sql`INSERT INTO users(id,created_by,location_id,role,public_id,employee_role_id) SELECT 105,1,10,'supervisor',pin,5 FROM biometric_enrollments WHERE token_hash='website-trainer'`,sql`SELECT bind_biometric_enrollment('website-trainer','staff',105,1,10,1)`,
 sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_mappings m JOIN users u ON u.id=m.user_id WHERE u.id=105 AND u.public_id=m.pin AND m.pin='TR-TEDE-01') THEN RAISE EXCEPTION 'Trainer website/device IDs did not match';END IF;END $fn$`,
 sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_mappings m JOIN members p ON p.id=m.member_id WHERE p.id=102 AND p.public_id=m.pin AND m.pin='ME-TEDE-01') OR NOT EXISTS(SELECT 1 FROM biometric_mappings m JOIN users u ON u.id=m.user_id WHERE u.id=103 AND u.public_id=m.pin AND m.pin='MA-TEDE-01') OR NOT EXISTS(SELECT 1 FROM biometric_mappings m JOIN users u ON u.id=m.user_id WHERE u.id=104 AND u.public_id=m.pin AND m.pin='EM-TEDE-01') THEN RAISE EXCEPTION 'Website/device IDs did not match';END IF;END $fn$`,
 sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE user_id=101 AND pin='700004') OR (SELECT count(*) FROM biometric_name_updates)<>6 THEN RAISE EXCEPTION 'Staff mapping or names not queued';END IF;RAISE EXCEPTION 'REMOTE_TEST_ROLLBACK_OK';END $fn$`
]);throw Error('Test did not roll back');}catch(error){if(error.message?.includes('REMOTE_TEST_ROLLBACK_OK'))console.log('Remote enrollment PostgreSQL checks passed; all fixtures rolled back.');else{console.error('Remote enrollment database checks failed',{code:error.code,message:error.message});process.exitCode=1;}}
