// Read-only identity diagnosis; no templates, device credentials or contact data.
import env from '@next/env';
import {createDatabaseClient} from '../lib/database-client.mjs';
env.loadEnvConfig(process.cwd());
const [serial,memberId]=process.argv.slice(2);
if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||'')||!/^[A-Za-z0-9_-]{1,64}$/.test(memberId||''))throw Error('Usage: node scripts/diagnose-biometric-link.mjs DEVICE_SERIAL MEMBER_ID');
const sql=createDatabaseClient();
try{
 const [device]=await sql`SELECT id,admin_id,location_id,enabled FROM biometric_devices WHERE serial=${serial} AND released_at IS NULL`;
 if(!device){console.log(JSON.stringify({readOnly:true,serial,code:'NO_ACTIVE_READER'}));}
 else{
  const members=await sql`SELECT m.public_id AS "memberId",m.admin_id=d.admin_id AS "sameOrganization",m.location_id=d.location_id AS "sameBranch",m.archived_at IS NOT NULL AS archived,
   (SELECT b.pin FROM biometric_mappings b WHERE b.device_id=d.id AND b.member_id=m.id AND b.admin_id=d.admin_id AND b.location_id=d.location_id) AS "linkedDeviceUserId"
   FROM members m JOIN biometric_devices d ON d.id=${device.id} WHERE m.public_id=${memberId} AND m.admin_id=d.admin_id`;
  const scans=await sql`SELECT e.id,e.pin AS "deviceUserId",e.device_time AS "deviceTime",e.verify,e.result,
   EXISTS(SELECT 1 FROM biometric_mappings b WHERE b.device_id=e.device_id AND b.pin=e.pin AND b.admin_id=e.admin_id AND b.location_id=e.location_id) AS "hasMapping",
   EXISTS(SELECT 1 FROM members m WHERE m.public_id=e.pin AND m.admin_id=e.admin_id AND m.location_id=e.location_id AND m.archived_at IS NULL) AS "matchesMemberIdInBranch"
   FROM biometric_events e WHERE e.device_id=${device.id} ORDER BY e.id DESC LIMIT 5`;
  const links=await sql`SELECT d.serial,b.pin AS "deviceUserId",d.released_at IS NOT NULL AS "readerReleased" FROM biometric_mappings b JOIN biometric_devices d ON d.id=b.device_id JOIN members m ON m.id=b.member_id
   WHERE m.public_id=${memberId} AND m.admin_id=${device.admin_id} AND b.admin_id=m.admin_id ORDER BY d.id DESC`;
  console.log(JSON.stringify({readOnly:true,serial,memberId,memberOnReaderOrganization:members[0]||null,memberReaderLinks:links,recentScans:scans},null,2));
 }
}catch(error){console.error(JSON.stringify({readOnly:true,code:error.code||'INSPECTION_FAILED'}));process.exitCode=1;}
finally{if(sql.end)await sql.end();}
