// Read-only source check. No connection strings, user records or secrets printed.
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {createDatabaseClient} from '../lib/database-client.mjs';
const settings=parseEnv(readFileSync('.env.local','utf8'));
const sql=createDatabaseClient(settings.DATABASE_URL,{driver:settings.DATABASE_DRIVER||'neon'});
try{
 const [server]=await sql`SELECT current_setting('server_version') AS version,pg_database_size(current_database())::text AS bytes`;
 const [counts]=await sql`SELECT (SELECT count(*)::integer FROM users) AS users,(SELECT count(*)::integer FROM members) AS members,(SELECT count(*)::integer FROM biometric_devices) AS devices`;
 console.log(JSON.stringify({driver:settings.DATABASE_DRIVER||'neon',server,...counts},null,2));
}catch(error){
 console.error(JSON.stringify({inspectionFailed:true,code:error.code||'DATABASE_UNAVAILABLE',quotaExceeded:/exceeded.*quota|HTTP status 402/i.test(error.message||'') }));process.exitCode=1;
}finally{if(sql.end)await sql.end();}
