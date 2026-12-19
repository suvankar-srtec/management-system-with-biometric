// Runs the real PostgreSQL projection in an isolated schema and rolls back all
// fixtures and DDL. Existing application records are never modified.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {biometricEnrollmentApi} from '../lib/biometric-enrollment-api.js';
import {tokenHash} from '../lib/password.mjs';
import {ensureBiometricSchema} from './biometric-schema.mjs';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL),ddl=[];
const capture=(strings,...values)=>sql(strings,...values);
capture.transaction=queries=>{ddl.push(...queries);return Promise.resolve([]);};
await ensureBiometricSchema(capture);
const automaticHash=tokenHash('a'.repeat(64)),claimQueries=[];
await biometricEnrollmentApi(new Request('https://app.test/api/biometric-enrollment',{method:'POST',headers:{Origin:'https://app.test','Content-Type':'application/json'},body:JSON.stringify({action:'status',token:'a'.repeat(64)})}),{id:1,role:'admin'},async(strings,...values)=>{claimQueries.push(sql(strings,...values));return [{verified_at:null,expires_at:new Date(Date.now()+60000),enabled:true}];});
try{
 await sql.transaction([
  sql`CREATE SCHEMA biometric_rollback_test`,
  sql`SET LOCAL search_path TO biometric_rollback_test`,
  sql`CREATE TABLE users(id INTEGER PRIMARY KEY,created_by INTEGER,location_id INTEGER,role TEXT,archived_at TIMESTAMPTZ)`,
  sql`CREATE TABLE gym_locations(id INTEGER PRIMARY KEY,admin_id INTEGER)`,
  sql`CREATE TABLE members(id INTEGER PRIMARY KEY,admin_id INTEGER,location_id INTEGER,archived_at TIMESTAMPTZ,status TEXT,joined DATE,valid_from DATE,valid_to DATE)`,
  sql`CREATE TABLE attendance(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,member_id INTEGER,attended_on DATE,status TEXT,marked_by INTEGER,source TEXT,first_in_at TIMESTAMPTZ,last_out_at TIMESTAMPTZ,updated_at TIMESTAMPTZ,UNIQUE(member_id,attended_on))`,
  sql`CREATE TABLE staff_attendance(user_id INTEGER,admin_id INTEGER,location_id INTEGER,attended_on DATE,marked_by INTEGER,first_in_at TIMESTAMPTZ,last_out_at TIMESTAMPTZ,UNIQUE(user_id,attended_on))`,
  sql`CREATE FUNCTION gym_subscription_active(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,
  sql`CREATE FUNCTION gym_account_enabled(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,
  ...ddl,
  sql`INSERT INTO users VALUES(1,NULL,NULL,'admin',NULL),(2,1,10,'supervisor',NULL),(3,NULL,NULL,'admin',NULL),(4,1,10,'manager',NULL),(8,1,10,'supervisor',NULL),(9,1,11,'supervisor',NULL),(10,NULL,NULL,'superadmin',NULL)`,
  sql`INSERT INTO gym_locations VALUES(10,1),(11,1)`,
  sql`INSERT INTO members VALUES(5,1,10,NULL,'Active','2020-01-01','2020-01-01','2099-01-01'),(6,1,11,NULL,'Active','2020-01-01','2020-01-01','2099-01-01'),(7,1,10,NULL,'Inactive','2020-01-01','2020-01-01','2099-01-01')`,
  sql`INSERT INTO biometric_devices(serial,name,admin_id,location_id,token_hash) VALUES('TEST','Test',1,10,'hash')`,
  sql`INSERT INTO biometric_mappings(device_id,pin,admin_id,location_id,member_id,user_id) VALUES(1,'5',1,10,5,NULL),(1,'6',1,10,6,NULL),(1,'7',1,10,7,NULL),(1,'2',1,10,NULL,2)`,
  sql`INSERT INTO biometric_events(device_id,admin_id,location_id,pin,device_time,status,verify,workcode) VALUES
   (1,1,10,'5','2020-12-19 12:00:00','0','1','0'),(1,1,10,'5','2020-12-19 11:00:00','0','1','0'),
   (1,1,10,'6','2020-12-19 12:00:00','0','1','0'),(1,1,10,'7','2020-12-19 12:00:00','0','1','0'),
   (1,1,10,'2','2020-12-19 12:00:00','0','1','0'),(1,1,10,'99','2020-12-19 12:00:00','0','1','0')`,
  sql`SELECT process_biometric_event(id) FROM biometric_events ORDER BY id`,
  sql`SELECT process_biometric_event(id) FROM biometric_events ORDER BY id`,
  sql`DO $fn$ BEGIN
   IF (SELECT count(*) FROM attendance)<>1 THEN RAISE EXCEPTION 'Unexpected member attendance';END IF;
   IF (SELECT count(*) FROM staff_attendance)<>1 THEN RAISE EXCEPTION 'Missing staff attendance';END IF;
   IF NOT EXISTS(SELECT 1 FROM attendance WHERE member_id=5 AND first_in_at='2020-12-19 05:30:00Z' AND last_out_at='2020-12-19 06:30:00Z') THEN RAISE EXCEPTION 'Incorrect timezone or out-of-order merge';END IF;
   IF NOT EXISTS(SELECT 1 FROM biometric_events WHERE pin='99' AND processed_at IS NULL) THEN RAISE EXCEPTION 'Unmapped event was lost';END IF;
  END $fn$`,
  sql`INSERT INTO biometric_mappings(device_id,pin,admin_id,location_id,member_id,user_id) VALUES(1,'99',1,10,NULL,1)`,
  sql`SELECT process_biometric_event(id) FROM biometric_events WHERE pin='99'`,
  sql`DO $fn$ BEGIN
   IF NOT EXISTS(SELECT 1 FROM biometric_events WHERE pin='99' AND result='Applied') THEN RAISE EXCEPTION 'Company admin attendance missing';END IF;
   IF NOT EXISTS(SELECT 1 FROM staff_attendance WHERE user_id=1 AND admin_id=1 AND location_id=10) THEN RAISE EXCEPTION 'Company admin branch attribution incorrect';END IF;
  END $fn$`
  ,sql`INSERT INTO biometric_mappings(device_id,pin,admin_id,location_id,member_id,user_id) VALUES(1,'manager',1,10,NULL,4),(1,'trainer',1,10,NULL,8),(1,'foreignadmin',1,10,NULL,3),(1,'otherbranch',1,10,NULL,9),(1,'platform',1,10,NULL,10)`
  ,sql`INSERT INTO biometric_events(device_id,admin_id,location_id,pin,device_time,status,verify,workcode) VALUES(1,1,10,'manager','2020-12-19 12:00:00','0','1','0'),(1,1,10,'trainer','2020-12-19 12:00:00','0','1','0'),(1,1,10,'foreignadmin','2020-12-19 12:00:00','0','1','0'),(1,1,10,'otherbranch','2020-12-19 12:00:00','0','1','0'),(1,1,10,'platform','2020-12-19 12:00:00','0','1','0')`
  ,sql`SELECT process_biometric_event(id) FROM biometric_events ORDER BY id`
  ,sql`DO $fn$ BEGIN
   IF (SELECT count(*) FROM staff_attendance)<>4 THEN RAISE EXCEPTION 'Unexpected company user attendance';END IF;
   IF NOT EXISTS(SELECT 1 FROM staff_attendance WHERE user_id=4) OR NOT EXISTS(SELECT 1 FROM staff_attendance WHERE user_id=8) THEN RAISE EXCEPTION 'Manager or trainer attendance missing';END IF;
   IF EXISTS(SELECT 1 FROM staff_attendance WHERE user_id IN (3,9,10)) THEN RAISE EXCEPTION 'Foreign company, other branch or platform account accepted';END IF;
  END $fn$`
  ,sql`INSERT INTO biometric_events(device_id,admin_id,location_id,pin,device_time,status,verify,workcode) VALUES(1,1,10,'new-member',now() AT TIME ZONE 'Asia/Kolkata','0','1','0'),(1,1,10,'new-staff',now() AT TIME ZONE 'Asia/Kolkata','0','1','0')`
  ,sql`INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin,fingerprint_event_id,verified_at) SELECT 'ticket-member',1,1,10,1,'member','new-member',id,now() FROM biometric_events WHERE pin='new-member'`
  ,sql`INSERT INTO biometric_enrollments(token_hash,device_id,admin_id,location_id,requested_by,kind,pin,fingerprint_event_id,verified_at) SELECT 'ticket-staff',1,1,10,1,'staff','new-staff',id,now() FROM biometric_events WHERE pin='new-staff'`
  ,sql`WITH created AS (INSERT INTO members VALUES(20,1,10,NULL,'Active','2020-01-01','2020-01-01','2099-01-01') RETURNING id) SELECT bind_biometric_enrollment('ticket-member','member',id,1,10,1) FROM created`
  ,sql`WITH created AS (INSERT INTO users VALUES(21,1,10,'manager',NULL) RETURNING id) SELECT bind_biometric_enrollment('ticket-staff','staff',id,1,10,1) FROM created`
  ,sql`DO $fn$ BEGIN
   IF start_automatic_biometric_enrollment('foreign-auto',1,3,3,'member',NULL) THEN RAISE EXCEPTION 'Foreign company accepted';END IF;
   IF start_automatic_biometric_enrollment('wrong-branch',1,1,1,'member',11) THEN RAISE EXCEPTION 'Wrong branch accepted';END IF;
  END $fn$`
  ,sql`SELECT start_automatic_biometric_enrollment(${automaticHash},1,1,1,'member',NULL)`
  ,sql`DO $fn$ BEGIN
   IF start_automatic_biometric_enrollment('competing',1,1,4,'staff',10) THEN RAISE EXCEPTION 'Two registrations accepted on one device';END IF;
  END $fn$`
  ,sql`INSERT INTO biometric_events(device_id,admin_id,location_id,pin,device_time,status,verify,workcode) VALUES(1,1,10,'card-only',now() AT TIME ZONE 'Asia/Kolkata','0','0','0'),(1,1,10,'5',now() AT TIME ZONE 'Asia/Kolkata','0','1','0'),(1,1,10,'auto-captured',now() AT TIME ZONE 'Asia/Kolkata','0','1','0')`
  ,...claimQueries
  ,sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_enrollments WHERE token_hash=encode(sha256(repeat('a',64)::bytea),'hex') AND pin='auto-captured' AND verified_at IS NOT NULL) THEN RAISE EXCEPTION 'Automatic ID capture failed';END IF;END $fn$`
  ,sql`WITH created AS (INSERT INTO members VALUES(23,1,10,NULL,'Active','2020-01-01','2020-01-01','2099-01-01') RETURNING id) SELECT bind_biometric_enrollment(${automaticHash},'member',id,1,10,1) FROM created`
  ,sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE member_id=23 AND pin='auto-captured') THEN RAISE EXCEPTION 'Automatic mapping failed';END IF;END $fn$`
  ,sql`DO $fn$ DECLARE matched JSONB;BEGIN
   IF (SELECT count(*) FROM biometric_name_updates)<>(SELECT count(*) FROM biometric_mappings) THEN RAISE EXCEPTION 'Saved mappings did not queue display names';END IF;
   IF NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE pin='new-member' AND member_id=20) OR NOT EXISTS(SELECT 1 FROM biometric_mappings WHERE pin='new-staff' AND user_id=21) THEN RAISE EXCEPTION 'Account creation did not link verified fingerprints';END IF;
   IF NOT EXISTS(SELECT 1 FROM attendance WHERE member_id=20) OR NOT EXISTS(SELECT 1 FROM staff_attendance WHERE user_id=21) THEN RAISE EXCEPTION 'Verified scan was not projected';END IF;
   BEGIN PERFORM bind_biometric_enrollment('ticket-member','member',20,1,10,1);RAISE EXCEPTION 'Replay accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BIOMETRIC_ENROLLMENT_EXPIRED' THEN RAISE;END IF;END;
   BEGIN PERFORM bind_biometric_enrollment(NULL,'member',20,1,10,1);RAISE EXCEPTION 'Missing verification accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BIOMETRIC_ENROLLMENT_REQUIRED' THEN RAISE;END IF;END;
   BEGIN
    WITH created AS (INSERT INTO users VALUES(22,1,10,'supervisor',NULL) RETURNING id) SELECT bind_biometric_enrollment(NULL,'staff',id,1,10,1) INTO STRICT matched FROM created;
    RAISE EXCEPTION 'Unverified account creation accepted';
   EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'BIOMETRIC_ENROLLMENT_REQUIRED' THEN RAISE;END IF;END;
   IF EXISTS(SELECT 1 FROM users WHERE id=22) THEN RAISE EXCEPTION 'Unverified account was partially created';END IF;
   RAISE EXCEPTION 'BIOMETRIC_TEST_ROLLBACK_OK';
  END $fn$`
 ]);
 throw new Error('Test did not roll back');
}catch(error){if(error.message?.includes('BIOMETRIC_TEST_ROLLBACK_OK'))console.log('PostgreSQL biometric checks passed; fixtures and schema rolled back.');else{console.error('Biometric database test failed',{code:error.code,message:error.message});process.exitCode=1;}}
