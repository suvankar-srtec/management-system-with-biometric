// Exercises the actual registration CTE, with every fixture and write rolled back.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {createRegisteredMember} from '../lib/member-registration-payment.mjs';
env.loadEnvConfig(process.cwd());const sql=neon(process.env.DATABASE_URL),writes=[];
const capture=async(strings,...values)=>{writes.push(sql(strings,...values));return [{id:101,public_id:'ME101'}];};
const item={planId:1,name:'Gold',amount:'500.00',discountAmount:'0.00',netAmount:'500.00',durationDays:30,catalogDurationDays:null,manualValidity:true,validFrom:'2026-12-19',validTo:'2027-01-17'};
const options={gymId:7,actorId:7,m:{planId:1,name:'Test Member',phone:'+919999999999',email:'',gender:'Male',age:30,dob:null,address:'',height:null,weight:null,interestedArea:'',status:'Active',validFrom:item.validFrom,validTo:item.validTo,groupName:'Default'},location:{id:10},picture:null,b:{paymentMode:'Cash'},token:'reservation',paymentType:'Full',initialPaid:'500.00',addonName:'',addonAmount:'0.00',planAmount:'500.00',discountAmount:'0.00',customFields:[],planItems:[item],planNetTotal:'500.00'};
await createRegisteredMember(capture,options);
const initialWrites=writes.splice(0);await createRegisteredMember(capture,{...options,token:'matched-reservation',b:{...options.b,biometricEnrollmentToken:'a'.repeat(64)}});const matchedWrites=writes.splice(0);writes.push(...initialWrites);
try{
 await sql.transaction([
  sql`CREATE SCHEMA registration_rollback_test`,sql`SET LOCAL search_path TO registration_rollback_test`,
  sql`CREATE TABLE plans(id INTEGER PRIMARY KEY,admin_id INTEGER,name TEXT,duration_days INTEGER,amount NUMERIC,archived BOOLEAN DEFAULT FALSE)`,
  sql`CREATE TABLE gym_membership_addons(admin_id INTEGER,name TEXT,amount NUMERIC)`,
  sql`CREATE TABLE member_registrations(token_hash TEXT,admin_id INTEGER,expires_at TIMESTAMPTZ,member_id INTEGER,public_id TEXT)`,
  sql`CREATE TABLE members(id INTEGER PRIMARY KEY,public_id TEXT,admin_id INTEGER,location_id INTEGER,trainer_id INTEGER,name TEXT,phone TEXT,email TEXT,plan TEXT,plan_id INTEGER,gender TEXT,age INTEGER,dob DATE,address TEXT,height_ft NUMERIC,weight_kg NUMERIC,interested_area TEXT,status TEXT,valid_from DATE,valid_to DATE,group_name TEXT)`,
  sql`CREATE TABLE biometric_enrollments(token_hash TEXT,admin_id INTEGER,location_id INTEGER,requested_by INTEGER,account_prefix TEXT,used_at TIMESTAMPTZ,expires_at TIMESTAMPTZ,pin TEXT)`,
  sql`CREATE TABLE member_pictures(member_id INTEGER PRIMARY KEY,data TEXT)`,
  sql`CREATE TABLE membership_assignments(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,admin_id INTEGER,member_id INTEGER,plan_id INTEGER,plan_name TEXT,amount NUMERIC,paid NUMERIC,valid_from DATE,valid_to DATE,request_key TEXT UNIQUE,addon_name TEXT,addon_amount NUMERIC,discount_amount NUMERIC,custom_fields JSONB,plan_items JSONB)`,
  sql`CREATE TABLE membership_payments(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,assignment_id INTEGER,admin_id INTEGER,amount NUMERIC,method TEXT,reference TEXT,paid_on DATE,request_key TEXT UNIQUE)`,
  sql`CREATE FUNCTION bind_biometric_enrollment(TEXT,TEXT,INTEGER,INTEGER,INTEGER,INTEGER) RETURNS JSONB LANGUAGE SQL AS 'SELECT NULL::jsonb'`,
  sql`INSERT INTO plans VALUES(1,7,'Gold',NULL,500,FALSE)`,
  sql`INSERT INTO member_registrations VALUES('reservation',7,now()+interval '1 hour',101,'ME101')`,
  ...writes,
  sql`DO $fn$ BEGIN IF (SELECT count(*) FROM members)<>1 OR (SELECT count(*) FROM membership_assignments)<>1 OR (SELECT count(*) FROM membership_payments)<>1 THEN RAISE EXCEPTION 'Null-duration registration did not save exactly once';END IF;
   IF NOT EXISTS(SELECT 1 FROM membership_assignments WHERE amount=500 AND paid=500 AND valid_from='2026-12-19' AND valid_to='2027-01-17') THEN RAISE EXCEPTION 'Wrong payment or member validity';END IF;END $fn$`,
  ...writes,
  sql`INSERT INTO member_registrations VALUES('reservation',7,now()+interval '1 hour',102,'ME102')`,
  sql`UPDATE plans SET amount=600 WHERE id=1`,...writes,
  sql`DO $fn$ BEGIN IF EXISTS(SELECT 1 FROM members WHERE id=102) OR NOT EXISTS(SELECT 1 FROM member_registrations WHERE member_id=102) THEN RAISE EXCEPTION 'Price change did not preserve reservation';END IF;END $fn$`,
  sql`UPDATE plans SET amount=500,duration_days=30 WHERE id=1`,...writes,
  sql`DO $fn$ BEGIN IF EXISTS(SELECT 1 FROM members WHERE id=102) THEN RAISE EXCEPTION 'Changed catalog duration was accepted';END IF;END $fn$`,
  sql`UPDATE plans SET duration_days=NULL WHERE id=1`,
  sql`UPDATE member_registrations SET expires_at=now()-interval '1 second' WHERE member_id=102`,...writes,
  sql`INSERT INTO member_registrations VALUES('matched-reservation',7,now()+interval '1 hour',103,'mem103')`,
  sql`INSERT INTO biometric_enrollments(token_hash,admin_id,location_id,requested_by,account_prefix,expires_at,pin) VALUES(encode(sha256(repeat('a',64)::bytea),'hex'),7,10,7,'ME',now()+interval '1 hour','ME-DIDE-02')`,...matchedWrites,
  sql`DO $fn$ BEGIN IF NOT EXISTS(SELECT 1 FROM members WHERE id=103 AND public_id='ME-DIDE-02') THEN RAISE EXCEPTION 'Reserved website/device ID was not used during registration';END IF;END $fn$`,
  sql`DO $fn$ BEGIN IF (SELECT count(*) FROM members)<>2 OR (SELECT count(*) FROM membership_assignments)<>2 OR (SELECT count(*) FROM membership_payments)<>2 THEN RAISE EXCEPTION 'Replay or expired reservation created duplicate records';END IF;RAISE EXCEPTION 'REGISTRATION_TEST_ROLLBACK_OK';END $fn$`
 ]);
 throw Error('Test did not roll back');
}catch(error){if(error.message?.includes('REGISTRATION_TEST_ROLLBACK_OK'))console.log('Registration PostgreSQL checks passed: nullable catalog duration, payment, replay, changed price/duration and expiry; all fixtures rolled back.');else{console.error('Registration database test failed',{code:error.code,message:error.message});process.exitCode=1;}}
