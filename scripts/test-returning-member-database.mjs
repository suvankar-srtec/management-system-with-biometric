// Exercises real PostgreSQL statements in an isolated schema; always rolls back.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {returningMemberApi} from '../lib/returning-member-api.js';
import {startExistingMemberEnrollment} from '../lib/existing-member-enrollment.mjs';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL),statements=[];
const capture=(parts,...values)=>{statements.push(sql(parts,...values));return Promise.resolve([{id:42,memberId:'ME-TEST-42',archived:true,requiresRenewal:false}]);};
const request=(method,body)=>new Request('https://app.test/api/returning-member',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
await returningMemberApi(request('POST',{phone:'9876543210',country:'IN'}),{role:'manager',id:9,created_by:7,location_id:3},capture);
const lookup=statements.pop();
await returningMemberApi(request('PATCH',{id:42,phone:'+919876543210'}),{role:'manager',id:9,created_by:7,location_id:3},capture);
const restore=statements.pop();
const target=statements.pop();
const enrollmentSql=(parts,...values)=>sql(parts,...values);
const enrollment=[];enrollmentSql.transaction=async queries=>{enrollment.push(...queries);return [[],[]];};
for(const [memberId,hash,branch] of [[42,'linked',3],[45,'existing',3],[45,'retry',3],[44,'wrong-branch',3],[43,'wrong-company',null]])await startExistingMemberEnrollment(enrollmentSql,{hash,deviceId:4,gym:7,actor:9,branch,memberId});
try{
 await sql.transaction([
 sql`CREATE SCHEMA returning_member_rollback_test`,sql`SET LOCAL search_path TO returning_member_rollback_test`,
 sql`CREATE TABLE members(id INTEGER PRIMARY KEY,public_id TEXT,name TEXT,phone TEXT,admin_id INTEGER,location_id INTEGER,archived_at TIMESTAMPTZ,status TEXT,valid_from DATE,valid_to DATE)`,
 sql`CREATE TABLE gym_locations(id INTEGER PRIMARY KEY,admin_id INTEGER,name TEXT)`,
 sql`CREATE TABLE biometric_devices(id INTEGER PRIMARY KEY,admin_id INTEGER,location_id INTEGER,name TEXT,enabled BOOLEAN,remote_enrollment_enabled BOOLEAN)`,
 sql`CREATE TABLE biometric_mappings(device_id INTEGER,member_id INTEGER,pin TEXT,admin_id INTEGER,location_id INTEGER)`,
 sql`CREATE TABLE biometric_enrollments(token_hash TEXT PRIMARY KEY,device_id INTEGER,admin_id INTEGER,location_id INTEGER,requested_by INTEGER,kind TEXT,pin TEXT,account_prefix TEXT,used_at TIMESTAMPTZ,expires_at TIMESTAMPTZ DEFAULT now()+interval '20 minutes')`,
 sql`CREATE TABLE biometric_remote_jobs(id INTEGER GENERATED ALWAYS AS IDENTITY,token_hash TEXT UNIQUE,device_id INTEGER,pin TEXT,return_code INTEGER,expires_at TIMESTAMPTZ DEFAULT now()+interval '20 minutes')`,
 sql`CREATE TABLE biometric_template_backups(device_id INTEGER,pin TEXT,subject_kind TEXT,subject_id INTEGER,admin_id INTEGER,fingerprint_count INTEGER)`,
 sql`CREATE TABLE biometric_vault_jobs(device_id INTEGER,pin TEXT,subject_kind TEXT,subject_id INTEGER,state TEXT)`,
 sql`CREATE TABLE gym_leads(id INTEGER,admin_id INTEGER,member_id INTEGER,activated_at TIMESTAMPTZ)`,
 sql`INSERT INTO gym_locations VALUES(3,7,'Branch'),(4,7,'Other branch')`,sql`INSERT INTO biometric_devices VALUES(4,7,3,'Test',TRUE,TRUE)`,
 sql`INSERT INTO members VALUES(42,'ME-TEST-42','One','+919876543210',7,3,now(),'Inactive','2020-01-01','2020-01-31'),(43,'ME-FORE-43','Foreign','+919876543210',99,3,now(),'Inactive','2020-01-01','2020-01-31'),(44,'ME-TEST-44','Other branch','+919876543210',7,4,now(),'Inactive','2020-01-01','2020-01-31'),(45,'ME-TEST-45','Unenrolled','+919876543211',7,3,NULL,'Active','2020-01-01','2020-01-31')`,
 sql`ALTER TABLE members ADD COLUMN plan_id INTEGER,ADD COLUMN plan TEXT`,
 sql`INSERT INTO biometric_mappings VALUES(4,42,'ME-TEST-42',7,3)`,sql`INSERT INTO gym_leads VALUES(1,7,42,NULL)`,
 lookup,target,restore,...enrollment,
 sql`DO $fn$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM members WHERE id=42 AND archived_at IS NOT NULL AND status='Inactive' AND public_id='ME-TEST-42' AND valid_to='2020-01-31') THEN RAISE EXCEPTION 'Expired member was restored without payment';END IF;
 IF EXISTS(SELECT 1 FROM members WHERE id IN(43,44) AND archived_at IS NULL) THEN RAISE EXCEPTION 'Restoration escaped scope';END IF;
 IF (SELECT count(*) FROM members)<>4 OR (SELECT count(*) FROM biometric_mappings)<>1 THEN RAISE EXCEPTION 'Duplicate account or changed mapping';END IF;
 IF EXISTS(SELECT 1 FROM gym_leads WHERE member_id=42 AND activated_at IS NOT NULL) THEN RAISE EXCEPTION 'Expired lead activated without payment';END IF;
 IF (SELECT count(*) FROM biometric_remote_jobs)<>1 OR NOT EXISTS(SELECT 1 FROM biometric_remote_jobs WHERE pin='ME-TEST-45' AND token_hash='existing') THEN RAISE EXCEPTION 'Existing-account enrollment duplicated or escaped scope';END IF;
 RAISE EXCEPTION 'RETURNING_MEMBER_TEST_PASSED_ROLLBACK';END $fn$`
 ]);
 throw Error('Rollback sentinel missing');
}catch(error){if(error.message!=='RETURNING_MEMBER_TEST_PASSED_ROLLBACK')throw error;console.log('Returning member restoration, preserved dates/mapping, branch scope and existing-ID enrollment verified; all fixtures rolled back.');}
