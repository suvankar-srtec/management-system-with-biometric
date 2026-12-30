// Run only while the Enacsys web process is stopped. Receiver remains collecting.
import {readFileSync,writeFileSync,renameSync,chmodSync,statSync,existsSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {execFileSync} from 'node:child_process';
import pg from 'pg';
import {createDatabaseClient} from '../lib/database-client.mjs';
import {withAuditActor} from '../lib/audit-database.mjs';
import {directNeonUrl,neonDumpEnvironment,migrationFailureCategory,quoteIdentifier,compareTableCounts,localLiveTarget,switchDatabaseSettings} from '../lib/postgres-migration.mjs';
process.umask(0o077);
const stamp=new Date().toISOString().replace(/[^0-9]/g,''),database='enacsys_live_'+stamp;
const bin='/usr/pgsql-18/bin/',directory='/var/backups/enacsys';
const dump=directory+'/final-'+stamp+'.dump',backup='/etc/enacsys/app-env-before-postgres-'+stamp;
let stage='preflight',source,target,sql,transaction=false,original,switched=false;
function command(file,args,options={}){
 try{return execFileSync(file,args,{encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024,stdio:['pipe','pipe','pipe'],...options});}
 catch(error){const details=String(error.stderr||error.code||'Command failed');writeFileSync(directory+'/final-'+stamp+'.private-error.log',details,{mode:0o600});throw Error(migrationFailureCategory(details));}
}
const admin=(text,db='postgres')=>command('runuser',['-u','postgres','--',bin+'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-h','/var/run/postgresql','-U','postgres','-p','5433','-d',db],{input:text});
async function counts(client){
 const {rows}=await client.query("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname");
 const result={};for(const {relname} of rows){const {rows:[row]}=await client.query('SELECT count(*)::text AS count FROM public.'+quoteIdentifier(relname));result[relname]=row.count;}return result;
}
function atomicEnv(text){writeFileSync('.env.local.migration-new',text,{mode:0o600});renameSync('.env.local.migration-new','.env.local');chmodSync('.env.local',0o600);}
try{
 if(process.platform!=='linux'||process.getuid?.()!==0||process.cwd()!=='/var/www/enacsys')throw Error('RUN_AS_ROOT_FROM_VAR_WWW_ENACSYS');
 if(existsSync('/etc/enacsys/postgres-live.env'))throw Error('LIVE_MIGRATION_CONFIG_ALREADY_EXISTS_STOP');
 const processes=JSON.parse(command('pm2',['jlist']));
 if(processes.find(row=>row.name==='enacsys')?.pm2_env?.status!=='stopped')throw Error('STOP_ENACSYS_WEB_BEFORE_CUTOVER');
 if(processes.find(row=>row.name==='enacsys-adms')?.pm2_env?.status!=='online')throw Error('RECEIVER_MUST_REMAIN_ONLINE_TO_COLLECT_PUNCHES');
 const privateFile='/etc/enacsys/postgres-target.env';
 if((statSync(privateFile).mode&0o077)!==0)throw Error('TARGET_CREDENTIAL_FILE_MUST_BE_PRIVATE');
 const prepared=parseEnv(readFileSync(privateFile,'utf8'));
 if(prepared.DATABASE_DRIVER!=='postgres')throw Error('REHEARSAL_TARGET_NOT_PREPARED');
 original=readFileSync('.env.local','utf8');const settings=parseEnv(original);
 if(settings.DATABASE_DRIVER&&settings.DATABASE_DRIVER!=='neon')throw Error('ACTIVE_DATABASE_IS_NOT_NEON');
 const sourceUrl=directNeonUrl(settings.DATABASE_URL),targetUrl=localLiveTarget(prepared.DATABASE_URL,database);
 const updated=switchDatabaseSettings(original,targetUrl);
 const local=admin("SELECT current_setting('server_version_num'),current_setting('port');").trim();
 if(!local.startsWith('18')||!local.endsWith('|5433'))throw Error('EXPECTED_POSTGRES_18_ON_5433');
 source=new pg.Client({connectionString:sourceUrl,connectionTimeoutMillis:10000,statement_timeout:30000});await source.connect();
 const {rows:[busy]}=await source.query("SELECT count(*)::integer AS jobs FROM biometric_vault_jobs WHERE state='leased' AND lease_until>now()");
 if(busy.jobs)throw Error('BIOMETRIC_JOB_IN_PROGRESS_RETRY_AFTER_IT_COMPLETES');
 writeFileSync(backup,original,{mode:0o600,flag:'wx'});
 stage='fresh_final_export';
 await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');transaction=true;
 const {rows:[snapshot]}=await source.query('SELECT pg_export_snapshot() AS id');
 command(bin+'pg_dump',['--format=custom','--schema=public','--no-owner','--no-acl','--no-password','--snapshot='+snapshot.id,'--file='+dump],{env:neonDumpEnvironment(sourceUrl,process.env)});chmodSync(dump,0o600);
 const sourceCounts=await counts(source);
 const {rows:credentials}=await source.query('SELECT id,password,password_ready FROM users ORDER BY id');
 const {rows:memberCredentials}=await source.query('SELECT id,password,password_ready FROM members ORDER BY id');
 await source.query('COMMIT');transaction=false;await source.end();source=null;
 writeFileSync(dump+'.counts.json',JSON.stringify(sourceCounts,null,2),{mode:0o600});
 stage='create_and_restore_final_database';
 admin(`CREATE DATABASE ${database} OWNER enacsys_app TEMPLATE template0;\nREVOKE ALL ON DATABASE ${database} FROM PUBLIC;\n`);
 const toc=command(bin+'pg_restore',['--list',dump]);if(/\bSCHEMA - public\b/.test(toc))admin('DROP SCHEMA public;',database);
 const url=new URL(targetUrl);
 command(bin+'pg_restore',['--dbname='+database,'--no-owner','--no-acl','--exit-on-error','--single-transaction','--no-password',dump],{env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5433',PGUSER:'enacsys_app',PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:database,PGSSLMODE:'disable',PGCONNECT_TIMEOUT:'10'}});
 target=new pg.Client({connectionString:targetUrl,connectionTimeoutMillis:10000});await target.connect();
 const check=compareTableCounts(sourceCounts,await counts(target));
 const {rows:copied}=await target.query('SELECT id,password,password_ready FROM users ORDER BY id');
 const {rows:copiedMembers}=await target.query('SELECT id,password,password_ready FROM members ORDER BY id');
 if(JSON.stringify(credentials)!==JSON.stringify(copied)||JSON.stringify(memberCredentials)!==JSON.stringify(copiedMembers))throw Error('RESTORED_LOGIN_HASHES_DIFFER');
 const {rows:[privileges]}=await target.query('SELECT rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user');if(Object.values(privileges).some(Boolean))throw Error('DESTINATION_ROLE_HAS_EXCESS_PRIVILEGES');
 await target.end();target=null;
 stage='native_driver_write_and_rollback_check';
 sql=createDatabaseClient(targetUrl,{driver:'postgres'});
 const [actor]=await sql`SELECT id,public_id,name FROM users WHERE role='superadmin' AND public_id='sp00'`;
 if(!actor)throw Error('MAIN_SUPERADMIN_MISSING');
 const audited=withAuditActor(sql,{...actor,name:'Migration verification'});
 try{
  await audited.transaction([
   audited`UPDATE members SET name=left(name,60)||' [migration check]' WHERE id=(SELECT min(id) FROM members)`,
   sql`DO $check$ BEGIN
    IF EXISTS(SELECT 1 FROM members) AND NOT EXISTS(SELECT 1 FROM audit_records WHERE source_table='members' AND operation='UPDATE' AND actor_user_id='sp00' AND actor_name='Migration verification' AND after_data->>'name' LIKE '% [migration check]') THEN RAISE EXCEPTION 'MIGRATION_AUDIT_CHECK_FAILED'; END IF;
    RAISE EXCEPTION 'MIGRATION_ROLLBACK_VERIFIED';
   END $check$`
  ]);
  throw Error('ROLLBACK_CHECK_DID_NOT_EXECUTE');
 }catch(error){if(error.message!=='MIGRATION_ROLLBACK_VERIFIED')throw error;}
 const [remaining]=await sql`SELECT count(*)::integer AS count FROM members WHERE name LIKE '% [migration check]'`;
 if(remaining.count)throw Error('MIGRATION_ROLLBACK_CHECK_FAILED');
 await sql.end();sql=null;
 stage='switch_private_database_configuration';
 writeFileSync('/etc/enacsys/postgres-live.env',`DATABASE_DRIVER=postgres\nDATABASE_URL=${targetUrl}\n`,{mode:0o600,flag:'wx'});
 atomicEnv(updated);switched=true;
 console.log(JSON.stringify({cutoverPrepared:true,database,port:5433,...check,loginHashesPreserved:true,nativeWriteAndRollbackVerified:true,privateEnvironmentBackup:backup,sourceDump:dump,configurationSwitched:true,webProcessStillStopped:true,sourceDatabasePreserved:true},null,2));
}catch(error){
 if(switched&&original){atomicEnv(original);switched=false;}
 console.error(JSON.stringify({cutoverPrepared:false,stage,reason:/^[A-Z0-9_]+$/.test(error.message)?error.message:migrationFailureCategory(error.message),configurationSwitched:switched,details:'Share this summary only. Restart the Enacsys web process with its existing ecosystem configuration.'}));process.exitCode=1;
}finally{
 if(transaction&&source)try{await source.query('ROLLBACK');}catch{}
 if(source)await source.end();if(target)await target.end();if(sql)await sql.end();
}
