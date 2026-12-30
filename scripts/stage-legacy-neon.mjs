// Copies the old source into a NEW staging database. Never writes live records.
import {readFileSync,writeFileSync,existsSync,statSync,chmodSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {execFileSync} from 'node:child_process';
import pg from 'pg';
import {directNeonUrl,neonDumpEnvironment,migrationFailureCategory,quoteIdentifier,compareTableCounts} from '../lib/postgres-migration.mjs';
process.umask(0o077);
const stamp=new Date().toISOString().replace(/[^0-9]/g,''),database='enacsys_legacy_'+stamp;
const bin='/usr/pgsql-18/bin/',directory='/var/backups/enacsys',dump=directory+'/legacy-'+stamp+'.dump';
const sourceFile='/etc/enacsys/legacy-neon.env',stagedFile='/etc/enacsys/legacy-stage.env';
let source,target,transaction=false,stage='preflight';
function command(file,args,options={}){
 try{return execFileSync(file,args,{encoding:'utf8',timeout:300000,maxBuffer:8*1024*1024,stdio:['pipe','pipe','pipe'],...options});}
 catch(error){const details=String(error.stderr||error.code||'Command failed');writeFileSync(directory+'/legacy-'+stamp+'.private-error.log',details,{mode:0o600});throw Error(migrationFailureCategory(details));}
}
const admin=(text,db='postgres')=>command('runuser',['-u','postgres','--',bin+'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-h','/var/run/postgresql','-U','postgres','-p','5433','-d',db],{input:text});
async function counts(client){
 const {rows}=await client.query("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname");
 const result={};for(const {relname} of rows){const {rows:[row]}=await client.query('SELECT count(*)::text AS count FROM public.'+quoteIdentifier(relname));result[relname]=row.count;}return result;
}
try{
 if(process.platform!=='linux'||process.getuid?.()!==0||process.cwd()!=='/var/www/enacsys')throw Error('RUN_AS_ROOT_FROM_VAR_WWW_ENACSYS');
 if(existsSync(stagedFile))throw Error('STAGING_ALREADY_EXISTS_STOP_WITHOUT_OVERWRITING');
 if((statSync(sourceFile).mode&0o077)!==0)throw Error('SOURCE_CONFIG_MUST_BE_PRIVATE');
 const sourceUrl=directNeonUrl(parseEnv(readFileSync(sourceFile,'utf8')).SOURCE_DATABASE_URL);
 const activeText=readFileSync('.env.local','utf8'),active=parseEnv(activeText),local=new URL(active.DATABASE_URL);
 if(active.DATABASE_DRIVER!=='postgres'||local.hostname!=='127.0.0.1'||local.port!=='5433'||local.username!=='enacsys_app'||!/^\/enacsys_live_\d+$/.test(local.pathname))throw Error('EXPECTED_ACTIVE_ENACSYS_LOCAL_DATABASE');
 const sourceEnv=neonDumpEnvironment(sourceUrl,process.env);
 source=new pg.Client({connectionString:sourceUrl,connectionTimeoutMillis:10000,statement_timeout:30000});
 stage='source_access';await source.connect();
 const {rows:[version]}=await source.query("SELECT current_setting('server_version_num')::integer AS number");
 if(version.number>=190000)throw Error('SOURCE_REQUIRES_NEWER_EXPORT_TOOLS');
 const {rows:extensions}=await source.query("SELECT extname FROM pg_extension WHERE extname<>'plpgsql'");if(extensions.length)throw Error('SOURCE_EXTENSIONS_REQUIRE_REVIEW');
 stage='source_export';
 await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');transaction=true;
 const {rows:[snapshot]}=await source.query('SELECT pg_export_snapshot() AS id');
 command(bin+'pg_dump',['--format=custom','--schema=public','--no-owner','--no-acl','--no-password','--snapshot='+snapshot.id,'--file='+dump],{env:sourceEnv});chmodSync(dump,0o600);
 const sourceCounts=await counts(source);if(!Object.hasOwn(sourceCounts,'users')||!Object.hasOwn(sourceCounts,'members'))throw Error('SOURCE_APP_TABLES_MISSING');
 const {rows:[organizations]}=await source.query("SELECT count(*)::integer AS count FROM users WHERE role='admin'");
 await source.query('COMMIT');transaction=false;await source.end();source=null;
 writeFileSync(dump+'.counts.json',JSON.stringify(sourceCounts,null,2),{mode:0o600});
 stage='create_isolated_staging_database';
 admin(`CREATE DATABASE ${database} OWNER enacsys_app TEMPLATE template0;\nREVOKE ALL ON DATABASE ${database} FROM PUBLIC;\n`);
 const toc=command(bin+'pg_restore',['--list',dump]);if(/\bSCHEMA - public\b/.test(toc))admin('DROP SCHEMA public;',database);
 const targetUrl=new URL(local);targetUrl.pathname='/'+database;
 stage='restore_staging_only';
 command(bin+'pg_restore',['--dbname='+database,'--no-owner','--no-acl','--exit-on-error','--single-transaction','--no-password',dump],{env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5433',PGUSER:'enacsys_app',PGPASSWORD:decodeURIComponent(local.password),PGDATABASE:database,PGSSLMODE:'disable',PGCONNECT_TIMEOUT:'10'}});
 target=new pg.Client({connectionString:targetUrl.toString(),connectionTimeoutMillis:10000});await target.connect();
 const stagedCounts=await counts(target),check=compareTableCounts(sourceCounts,stagedCounts);
 if(readFileSync('.env.local','utf8')!==activeText)throw Error('ACTIVE_ENVIRONMENT_CHANGED_DURING_STAGING');
 writeFileSync(stagedFile,`DATABASE_DRIVER=postgres\nDATABASE_URL=${targetUrl}\n`,{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({stagingReady:true,database,...check,organizations:organizations.count,users:stagedCounts.users,members:stagedCounts.members,attendance:stagedCounts.attendance||'0',payments:stagedCounts.membership_payments||'0',biometricBackups:stagedCounts.biometric_template_backups||'0',sourceDump:dump,liveRecordsChanged:false,mergedIntoEnacsys:false},null,2));
}catch(error){
 console.error(JSON.stringify({stagingReady:false,stage,reason:/^[A-Z0-9_]+$/.test(error.message)?error.message:migrationFailureCategory(error.message),liveRecordsChanged:false,details:'Share this summary only. Keep connection strings, dumps and private error logs private.'}));process.exitCode=1;
}finally{
 if(transaction&&source)try{await source.query('ROLLBACK');}catch{}
 if(source)await source.end();if(target)await target.end();
}
