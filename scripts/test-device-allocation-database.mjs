// Device release/reallocation fixtures are always rolled back; no live reader changes.
import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureDeviceAllocationSchema} from './biometric-allocation-schema.mjs';
import {companyDevicesApi} from '../lib/company-devices-api.js';
import {releasedDevicePool} from '../lib/device-allocation-pool.mjs';
env.loadEnvConfig(process.cwd());const sql=neon(process.env.DATABASE_URL),ddl=[],release=[],pool=[];
const captureDdl=(parts,...values)=>sql(parts,...values);captureDdl.transaction=async rows=>{ddl.push(...rows);return [];};await ensureDeviceAllocationSchema(captureDdl);
const request=new Request('https://app.test/api/company-devices?adminId=7',{method:'DELETE',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify({deviceId:4})});
await companyDevicesApi(request,{role:'admin',id:7},async(parts,...values)=>{if(parts.join('?').startsWith('SELECT id FROM users'))return [{id:7}];release.push(sql(parts,...values));return [{id:4,serial:'READER',token_hash:'a'.repeat(64)}];});
releasedDevicePool((parts,...values)=>{pool.push(sql(parts,...values));return [];});
try{
 await sql.transaction([
  sql`CREATE SCHEMA device_allocation_rollback_test`,sql`SET LOCAL search_path TO device_allocation_rollback_test`,
  sql`CREATE TABLE users(id INTEGER PRIMARY KEY,role TEXT,archived_at TIMESTAMPTZ)`,
  sql`CREATE TABLE biometric_devices(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,serial TEXT UNIQUE,name TEXT,admin_id INTEGER,location_id INTEGER,token_hash TEXT,enabled BOOLEAN DEFAULT TRUE,ip_address INET)`,
  sql`CREATE TABLE biometric_vault_jobs(id INTEGER PRIMARY KEY,device_id INTEGER,state TEXT,completed_at TIMESTAMPTZ,error_code TEXT,lease_hash TEXT,lease_until TIMESTAMPTZ,copy_target_device_id INTEGER)`,
  sql`CREATE TABLE biometric_remote_jobs(id INTEGER PRIMARY KEY,device_id INTEGER,return_code INTEGER,expires_at TIMESTAMPTZ)`,
  sql`CREATE TABLE allocation_history(device_id INTEGER REFERENCES biometric_devices(id),admin_id INTEGER)`,...ddl,
  sql`INSERT INTO users VALUES(7,'admin',NULL),(8,'admin',NULL)`,
  sql`INSERT INTO biometric_devices(id,serial,name,admin_id,location_id,token_hash) OVERRIDING SYSTEM VALUE VALUES(4,'READER','Old reader',7,3,${'a'.repeat(64)})`,
  sql`INSERT INTO allocation_history VALUES(4,7)`,sql`INSERT INTO biometric_vault_jobs(id,device_id,state,lease_hash,lease_until) VALUES(1,4,'leased','old-lease',now()+interval '2 minutes')`,sql`INSERT INTO biometric_remote_jobs VALUES(1,4,NULL,now()+interval '2 minutes')`,
  ...release,...pool,
  sql`DO $fn$ BEGIN
   IF EXISTS(SELECT 1 FROM biometric_devices WHERE serial='READER' AND released_at IS NULL) THEN RAISE EXCEPTION 'Released allocation is still active';END IF;
   IF NOT EXISTS(SELECT 1 FROM biometric_devices WHERE id=4 AND released_at IS NOT NULL AND NOT enabled) THEN RAISE EXCEPTION 'Reader was not released';END IF;
   IF EXISTS(SELECT 1 FROM biometric_vault_jobs WHERE device_id=4 AND (state<>'complete' OR error_code<>'DEVICE_RELEASED' OR lease_hash IS NOT NULL)) THEN RAISE EXCEPTION 'Old job was not cancelled';END IF;
   IF EXISTS(SELECT 1 FROM biometric_remote_jobs WHERE device_id=4 AND expires_at>now()) THEN RAISE EXCEPTION 'Old enrollment remains active';END IF;
   BEGIN
    INSERT INTO biometric_devices(id,serial,name,admin_id,location_id,token_hash) OVERRIDING SYSTEM VALUE VALUES(5,'READER','New reader',8,4,'new-key');
    RAISE EXCEPTION 'Allocation without reset was accepted';
   EXCEPTION WHEN raise_exception THEN
    IF SQLERRM<>'BIOMETRIC_RESET_CONFIRMATION_REQUIRED' THEN RAISE;END IF;
   END;
  END $fn$`,
  sql`INSERT INTO biometric_devices(id,serial,name,admin_id,location_id,token_hash,reset_confirmed) OVERRIDING SYSTEM VALUE VALUES(5,'READER','New reader',8,4,${'b'.repeat(64)},TRUE)`,...pool,
  sql`DO $fn$ BEGIN
   IF (SELECT count(*) FROM biometric_devices WHERE serial='READER')<>2 THEN RAISE EXCEPTION 'Assignment history was lost';END IF;
   IF (SELECT id FROM biometric_devices WHERE serial='READER' AND released_at IS NULL)<>5 THEN RAISE EXCEPTION 'Wrong active allocation';END IF;
   IF NOT EXISTS(SELECT 1 FROM allocation_history WHERE device_id=4 AND admin_id=7) THEN RAISE EXCEPTION 'History changed company';END IF;
   BEGIN
    INSERT INTO biometric_devices(id,serial,name,admin_id,location_id,token_hash,reset_confirmed) OVERRIDING SYSTEM VALUE VALUES(6,'READER','Duplicate',7,3,'other-key',TRUE);
    RAISE EXCEPTION 'Two active allocations were accepted';
   EXCEPTION WHEN unique_violation THEN NULL;END;
   RAISE EXCEPTION 'DEVICE_ALLOCATION_TEST_PASSED_ROLLBACK';
  END $fn$`
 ]);throw Error('Rollback sentinel missing');
}catch(error){if(error.message!=='DEVICE_ALLOCATION_TEST_PASSED_ROLLBACK')throw error;console.log('Device release, cancelled jobs, reset guard, fresh allocation, unique active serial and preserved history verified; all fixtures rolled back.');}
