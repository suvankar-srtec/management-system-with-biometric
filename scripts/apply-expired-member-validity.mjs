// Targeted native validity test; does not delete credentials or change cloud records.
import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
env.loadEnvConfig(process.cwd());
const [memberId,serial]=process.argv.slice(2);
if(!/^ME-[A-Za-z0-9_-]{1,60}$/.test(memberId||'')||!/^[A-Za-z0-9_-]{1,64}$/.test(serial||''))throw Error('Usage: node scripts/apply-expired-member-validity.mjs MEMBER_ID DEVICE_SERIAL');
if(!process.env.DATABASE_URL)throw Error('DATABASE_NOT_CONFIGURED');
const sql=neon(process.env.DATABASE_URL);
const [member]=await sql`SELECT m.pin,to_char(p.valid_from,'YYYY-MM-DD') AS start_date,to_char(p.valid_to,'YYYY-MM-DD') AS end_date
 FROM members p JOIN biometric_mappings m ON m.member_id=p.id AND m.admin_id=p.admin_id AND m.location_id=p.location_id
 JOIN biometric_devices d ON d.id=m.device_id AND d.admin_id=m.admin_id AND d.location_id=m.location_id
 WHERE p.public_id=${memberId} AND d.serial=${serial} AND p.archived_at IS NULL AND d.enabled AND d.released_at IS NULL
 AND p.valid_to<(now() AT TIME ZONE 'Asia/Kolkata')::date AND p.valid_from IS NOT NULL AND p.valid_from<=p.valid_to`;
if(!member||member.pin!==memberId)throw Error('No matching expired member linked to this reader; no device settings changed.');
const response=await fetch('http://127.0.0.1:8083/member-validity',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(290000),body:JSON.stringify({serial,pin:member.pin,from:member.start_date,to:member.end_date})});
const result=await response.json();
const datesMatch=result.settings?.startdatetime?.replace('T',' ')===member.start_date+' 00:00:00'&&result.settings?.enddatetime?.replace('T',' ')===member.end_date+' 23:59:59';
console.log(JSON.stringify({memberId,serial,validityDatesMatch:!!datesMatch,validityModeStored:result.settings?.valid===undefined?null:result.settings.valid==='1',expected:{start:member.start_date+' 00:00:00',end:member.end_date+' 23:59:59'},...result,physicalScanVerified:false},null,2));
if(!response.ok||!datesMatch)process.exitCode=1;
