import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {randomUUID} from 'node:crypto';
import {createAdminWithBiometric,parseAdminBiometric} from '../lib/admin-biometric.mjs';
import {defaultOrganizationAccess} from '../lib/organization-access.mjs';
env.loadEnvConfig(process.cwd());const sql=neon(process.env.DATABASE_URL);
const [{id:creatorId}]=await sql`SELECT id FROM users WHERE public_id='sp00'`;
const serial='TEST-'+randomUUID(),draft=parseAdminBiometric({mode:'new',name:'Rollback device',serial,locationName:'Receiver rollback branch',enabled:true},{creating:true});
async function captureCreation(branchLimit){
 const [{id}]=await sql`SELECT nextval(pg_get_serial_sequence('users','id'))::integer AS id`;
 let queries;
 const capture=(strings,...values)=>strings.join('').includes('nextval')?Promise.resolve([{id}]):sql(strings,...values);
 capture.transaction=items=>{queries=items;return Promise.resolve([[{id}],[],[]]);};
 await createAdminWithBiometric(capture,{body:{name:'Rollback owner',gymName:'Rollback company',email:'biometric-rollback@example.invalid'},phone:'+919999999998',password:'not-a-login-password',gymLogo:'test-only',branding:{address:'',phone:'+919999999998',website:'',gstNumber:'',gstRate:0},organizationAccess:defaultOrganizationAccess(),limits:{validFrom:null,validUntil:null,memberLimit:null,managerLimit:null,supervisorLimit:null,branchLimit},creatorId},draft);
 return {id,queries};
}
const first=await captureCreation(1),second=await captureCreation(1),limited=await captureCreation(0);
try{
 try{
  await sql.transaction([...first.queries,sql`SELECT set_config('test.biometric_serial',${serial},true)`,sql`DO $check$ BEGIN
   IF NOT EXISTS(SELECT 1 FROM biometric_devices d JOIN gym_locations l ON l.id=d.location_id AND l.admin_id=d.admin_id JOIN gym_subscriptions s ON s.admin_id=d.admin_id WHERE d.serial=current_setting('test.biometric_serial')) THEN RAISE EXCEPTION 'Device, branch and subscription were not created together';END IF;
   RAISE EXCEPTION 'ADMIN_DEVICE_ROLLBACK_OK';
  END $check$`]);
  throw Error('Missing test rollback');
 }catch(error){if(!error.message?.includes('ADMIN_DEVICE_ROLLBACK_OK'))throw error;}
 try{await sql.transaction([...first.queries,...second.queries]);throw Error('Duplicate serial was accepted');}
 catch(error){if(error.code!=='23505')throw error;}
 try{await sql.transaction(limited.queries);throw Error('Branch capacity was ignored');}
 catch(error){if(error.message!=='GYM_BRANCH_LIMIT')throw error;}
 const [remaining]=await sql`SELECT count(*)::int AS count FROM users WHERE id=ANY(${[first.id,second.id,limited.id]}::integer[])`;
 if(remaining.count!==0)throw Error('Rollback left test account records');
 console.log('Admin/device atomic creation, duplicate rollback and branch capacity checks passed; test records rolled back.');
}catch(error){console.error({code:error.code,message:error.message});process.exitCode=1;}
