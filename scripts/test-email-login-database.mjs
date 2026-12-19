// Validate the real lookup SQL using rollback-only PostgreSQL fixtures.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {loginApi} from '../lib/login-api.js';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL);
async function lookup(body,table){
 let captured;
 const fake=async(strings,...values)=>{captured={strings,values};return [{attempts:1,account_count:0}];};
 await loginApi(new Request('https://test/api/login',{method:'POST',body:JSON.stringify({password:'not-a-real-password',...body})}),fake);
 const query=captured.strings.reduce((text,part,index)=>text+(index?'$'+index:'')+part,'');
 return {query:'CREATE TABLE '+table+' AS '+query,values:captured.values};
}
const checks=await Promise.all([
 lookup({email:' ADMIN@EXAMPLE.COM '},'unique_admin'),lookup({email:'member@example.com'},'unique_member'),
 lookup({email:'shared@example.com'},'shared'),lookup({email:'shared@example.com',userId:'ad21'},'selected'),
 lookup({email:'member@example.com',userId:'ad20'},'mismatch'),lookup({userId:'sp00'},'root_id'),
 lookup({email:'root@example.com'},'root_email'),lookup({phone:'+919876543210'},'phone_login')
]);
try{
 await sql.transaction([
  sql`CREATE SCHEMA email_login_rollback_test`,sql`SET LOCAL search_path TO email_login_rollback_test`,
  sql`CREATE TABLE users(id INTEGER PRIMARY KEY,public_id TEXT,name TEXT,role TEXT,email TEXT,phone TEXT,archived_at TIMESTAMPTZ,created_by INTEGER,location_id INTEGER,employee_role_id INTEGER,gym_logo TEXT,gym_name TEXT,gym_phone TEXT,gym_website TEXT)`,
  sql`CREATE TABLE members(id INTEGER PRIMARY KEY,public_id TEXT,admin_id INTEGER,email TEXT,phone TEXT,archived_at TIMESTAMPTZ,valid_from DATE,valid_to DATE)`,
  sql`CREATE TABLE employee_roles(id INTEGER,admin_id INTEGER,name TEXT)`,sql`CREATE TABLE gym_locations(id INTEGER,name TEXT)`,
  sql`CREATE TABLE account_phone_registry(source_table TEXT,record_id INTEGER,phone TEXT)`,
  sql`CREATE TABLE login_attempts(key TEXT PRIMARY KEY,attempts INTEGER,started_at TIMESTAMPTZ DEFAULT now())`,
  sql`CREATE FUNCTION gym_subscription_active(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,
  sql`CREATE FUNCTION gym_account_enabled(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,
  sql`INSERT INTO users(id,public_id,role,email,phone) VALUES (1,'sp00','superadmin','root@example.com',NULL),(20,'ad20','admin','admin@example.com','+919876543210'),(21,'ad21','admin','shared@example.com','+919876543211')`,
  sql`INSERT INTO members(id,public_id,admin_id,email,phone) VALUES(30,'mem30',20,'member@example.com','+919876543212'),(31,'mem31',20,'shared@example.com','+919876543213')`,
  sql`INSERT INTO account_phone_registry VALUES('users',20,'+919876543210')`,
  ...checks.map(check=>sql.query(check.query,check.values)),
  sql`DO $check$ BEGIN
   IF NOT EXISTS(SELECT 1 FROM unique_admin WHERE staff->>'id'='20' AND member IS NULL AND account_count=1) THEN RAISE EXCEPTION 'Email staff lookup failed';END IF;
   IF NOT EXISTS(SELECT 1 FROM unique_member WHERE member->>'id'='30' AND staff IS NULL AND account_count=1) THEN RAISE EXCEPTION 'Email member lookup failed';END IF;
   IF NOT EXISTS(SELECT 1 FROM shared WHERE staff IS NULL AND member IS NULL AND account_count=2) THEN RAISE EXCEPTION 'Shared email selected arbitrary account';END IF;
   IF NOT EXISTS(SELECT 1 FROM selected WHERE staff->>'id'='21' AND member IS NULL AND account_count=2) THEN RAISE EXCEPTION 'User ID selection failed';END IF;
   IF NOT EXISTS(SELECT 1 FROM mismatch WHERE staff IS NULL AND member IS NULL) THEN RAISE EXCEPTION 'Mismatched ID and email accepted';END IF;
   IF NOT EXISTS(SELECT 1 FROM root_id WHERE staff->>'id'='1') OR NOT EXISTS(SELECT 1 FROM root_email WHERE staff->>'id'='1') THEN RAISE EXCEPTION 'Superadmin lookup failed';END IF;
   IF NOT EXISTS(SELECT 1 FROM phone_login WHERE staff->>'id'='20') THEN RAISE EXCEPTION 'Phone regression';END IF;
   RAISE EXCEPTION 'EMAIL_LOGIN_TEST_ROLLBACK_OK';
  END $check$`
 ]);
}catch(error){if(error.message?.includes('EMAIL_LOGIN_TEST_ROLLBACK_OK'))console.log('Email lookup checks passed; PostgreSQL fixtures rolled back.');else {console.error({code:error.code,message:error.message});process.exitCode=1;}}
