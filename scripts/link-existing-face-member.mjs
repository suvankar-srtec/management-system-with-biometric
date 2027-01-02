import env from '@next/env';
import {createDatabaseClient} from '../lib/database-client.mjs';
import {linkExistingFaceMember} from '../lib/link-existing-face-member.mjs';
env.loadEnvConfig(process.cwd());
const [serial,memberId,option]=process.argv.slice(2);
if(option!==undefined&&option!=='--apply')throw Error('Usage: node scripts/link-existing-face-member.mjs SERIAL MEMBER_ID [--apply]');
const sql=createDatabaseClient();
try{const result=await linkExistingFaceMember(sql,{serial,memberId,apply:option==='--apply'});console.log(JSON.stringify(result,null,2));if(result.code&&result.code!=='READY_TO_LINK'||result.linked===false)process.exitCode=2;}
catch(error){console.error(JSON.stringify({code:error.code||'FACE_LINK_FAILED'}));process.exitCode=1;}
finally{if(sql.end)await sql.end();}
