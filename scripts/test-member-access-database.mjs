// Uses an isolated PostgreSQL schema; all fixtures and DDL roll back.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureBiometricSchema} from './biometric-schema.mjs';
import {ensureBiometricRestoreSchema} from './biometric-restore-schema.mjs';
import {syncDeviceNames} from '../lib/biometric-name-sync.mjs';
env.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL),ddl=[];
const capture=(parts,...values)=>({parts,values});
capture.transaction=async queries=>ddl.push(...queries);
await ensureBiometricSchema(capture);
const projection=ddl.find(query=>query.parts.join('').includes('CREATE OR REPLACE FUNCTION process_biometric_event('));
const eligibility=[];await ensureBiometricRestoreSchema((parts,...values)=>{eligibility.push({parts,values});return Promise.resolve();});
const reconcile=[];await syncDeviceNames(async(parts,...values)=>{reconcile.push({parts,values});return [];},{id:1,admin_id:8,location_id:3},[]);
const query=row=>sql(row.parts,...row.values);
try{await sql.transaction([
 sql`CREATE SCHEMA member_access_rollback_test`,sql`SET LOCAL search_path TO member_access_rollback_test`,
 sql`CREATE TABLE biometric_devices(id INTEGER,admin_id INTEGER,location_id INTEGER,enabled BOOLEAN)`,
 sql`CREATE TABLE biometric_mappings(device_id INTEGER,pin TEXT,admin_id INTEGER,location_id INTEGER,member_id INTEGER,user_id INTEGER)`,
 sql`CREATE TABLE members(id INTEGER,admin_id INTEGER,location_id INTEGER,archived_at TIMESTAMPTZ,status TEXT,joined DATE,valid_from DATE,valid_to DATE,name TEXT)`,
 sql`CREATE TABLE users(id INTEGER,created_by INTEGER,location_id INTEGER,role TEXT,archived_at TIMESTAMPTZ,name TEXT)`,
 sql`CREATE TABLE biometric_events(id BIGINT GENERATED ALWAYS AS IDENTITY,device_id INTEGER,pin TEXT,device_time TIMESTAMP,processed_at TIMESTAMPTZ,result TEXT DEFAULT 'Unmapped',member_id INTEGER,user_id INTEGER)`,
 sql`CREATE TABLE attendance(id INTEGER GENERATED ALWAYS AS IDENTITY,member_id INTEGER,attended_on DATE,status TEXT,marked_by INTEGER,source TEXT,first_in_at TIMESTAMPTZ,last_out_at TIMESTAMPTZ,updated_at TIMESTAMPTZ,UNIQUE(member_id,attended_on))`,
 sql`CREATE TABLE staff_attendance(user_id INTEGER,admin_id INTEGER,location_id INTEGER,attended_on DATE,marked_by INTEGER,source TEXT,first_in_at TIMESTAMPTZ,last_out_at TIMESTAMPTZ,UNIQUE(user_id,attended_on))`,
 sql`CREATE TABLE biometric_name_updates(id INTEGER GENERATED ALWAYS AS IDENTITY,device_id INTEGER,pin TEXT,access_enabled BOOLEAN,queued_at TIMESTAMPTZ DEFAULT now(),acknowledged_at TIMESTAMPTZ,return_code INTEGER,UNIQUE(device_id,pin))`,
 sql`CREATE FUNCTION gym_subscription_active(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,sql`CREATE FUNCTION gym_account_enabled(INTEGER) RETURNS BOOLEAN LANGUAGE SQL AS 'SELECT TRUE'`,
 query(projection),...eligibility.map(query),
 sql`INSERT INTO biometric_devices VALUES(1,8,3,TRUE)`,
 sql`INSERT INTO members SELECT 1,8,3,NULL::timestamptz,'Active',day-30,day-30,day-1,'Expired' FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS day) dates UNION ALL SELECT 2,8,3,NULL::timestamptz,'Active',day-30,day-30,day,'Active' FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS day) dates UNION ALL SELECT 3,8,3,NULL::timestamptz,'Active',day,day+1,day+30,'Future' FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS day) dates`,
 sql`INSERT INTO biometric_mappings VALUES(1,'EXPIRED',8,3,1,NULL),(1,'ACTIVE',8,3,2,NULL),(1,'FUTURE',8,3,3,NULL)`,
 sql`INSERT INTO biometric_events(device_id,pin,device_time) SELECT 1,pin,now() AT TIME ZONE 'Asia/Kolkata' FROM biometric_mappings`,
 sql`SELECT process_biometric_event(id) FROM biometric_events ORDER BY id`,query(reconcile[0]),
 sql`DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM attendance WHERE member_id IN(1,3)) OR NOT EXISTS(SELECT 1 FROM attendance WHERE member_id=2) THEN RAISE EXCEPTION 'Expired/future attendance accepted or active expiry-day member rejected';END IF;
  IF NOT EXISTS(SELECT 1 FROM biometric_events WHERE pin='EXPIRED' AND result='Membership expired' AND processed_at IS NOT NULL) THEN RAISE EXCEPTION 'Missing expired rejection';END IF;
  IF NOT EXISTS(SELECT 1 FROM biometric_name_updates WHERE pin='EXPIRED' AND access_enabled=FALSE) OR NOT EXISTS(SELECT 1 FROM biometric_name_updates WHERE pin='ACTIVE' AND access_enabled=TRUE) OR NOT EXISTS(SELECT 1 FROM biometric_name_updates WHERE pin='FUTURE' AND access_enabled=FALSE) THEN RAISE EXCEPTION 'Incorrect native access states';END IF;
 END $$`,
 sql`UPDATE biometric_name_updates SET acknowledged_at=now(),return_code=0`,
 sql`UPDATE members SET valid_to=(now() AT TIME ZONE 'Asia/Kolkata')::date+30 WHERE id=1`,query(reconcile[0]),
 sql`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_name_updates WHERE pin='EXPIRED' AND access_enabled=TRUE AND acknowledged_at IS NULL) THEN RAISE EXCEPTION 'Renewal did not re-enable user';END IF;END $$`,
 sql`UPDATE members SET valid_to=(now() AT TIME ZONE 'Asia/Kolkata')::date-1 WHERE id=2`,query(reconcile[0]),
 sql`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM biometric_name_updates WHERE pin='ACTIVE' AND access_enabled=FALSE AND acknowledged_at IS NULL) THEN RAISE EXCEPTION 'Expiry did not disable user';END IF;RAISE EXCEPTION 'MEMBER_ACCESS_ROLLBACK_OK';END $$`
]);throw Error('Rollback sentinel missing');}catch(error){if(error.message!=='MEMBER_ACCESS_ROLLBACK_OK')throw error;console.log('Expired/future attendance denied, expiry-day allowed, renewal/expiry restrictions queued; all database fixtures rolled back.');}

