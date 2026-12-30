// Stage a consistent private copy. Never edits active .env.local or PM2.
import {readFileSync,writeFileSync,mkdirSync,existsSync,chmodSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import {directNeonUrl,neonDumpEnvironment,migrationFailureCategory,quoteIdentifier,compareTableCounts} from '../lib/postgres-migration.mjs';

process.umask(0o077);
const bin='/usr/pgsql-18/bin/',config='/etc/enacsys/postgres-target.env';
const stamp=new Date().toISOString().replace(/[^0-9]/g,'');
const directory='/var/backups/enacsys',dump=directory+'/rehearsal-'+stamp+'.dump';
const database='enacsys_rehearsal_'+stamp,role='enacsys_app';
let stage='preflight',source,target,transaction=false;
function command(file,args,options={}){
 try{return execFileSync(file,args,{encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024,stdio:['pipe','pipe','pipe'],...options});}
 catch(error){const details=String(error.stderr||error.code||'Command failed');writeFileSync(directory+'/rehearsal-'+stamp+'.private-error.log',details,{mode:0o600});throw Error(migrationFailureCategory(details));}
}
const admin=(text,db='postgres')=>command('runuser',['-u','postgres','--',bin+'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-h','/var/run/postgresql','-U','postgres','-p','5433','-d',db],{input:text});
async function counts(client){
 const {rows}=await client.query("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname");
 const result={};
 for(const {relname} of rows){const {rows:[row]}=await client.query('SELECT count(*)::text AS count FROM public.'+quoteIdentifier(relname));result[relname]=row.count;}
 return result;
}
try{
 if(process.platform!=='linux'||process.getuid?.()!==0)throw Error('RUN_AS_ROOT_ON_ENACSYS_VPS');
 if(process.cwd()!=='/var/www/enacsys')throw Error('RUN_FROM_VAR_WWW_ENACSYS');
 if(existsSync(config))throw Error('TARGET_CONFIG_ALREADY_EXISTS_STOP_WITHOUT_OVERWRITING');
 mkdirSync(directory,{recursive:true,mode:0o700});chmodSync(directory,0o700);
 const settings=parseEnv(readFileSync('.env.local','utf8'));
 if(settings.DATABASE_DRIVER&&settings.DATABASE_DRIVER!=='neon')throw Error('ACTIVE_DATABASE_IS_NOT_NEON');
 const sourceUrl=directNeonUrl(settings.DATABASE_URL);
 const [local]=admin("SELECT current_setting('server_version_num'),current_setting('port');").trim().split('\n');
 if(!local?.startsWith('18')||!local.endsWith('|5433'))throw Error('EXPECTED_POSTGRES_18_ON_5433');
 if(admin("SELECT count(*) FROM pg_roles WHERE rolname='enacsys_app';").trim()!=='0')throw Error('ENACSYS_APP_ROLE_ALREADY_EXISTS_STOP');
 command(bin+'pg_dump',['--version']);
 source=new pg.Client({connectionString:sourceUrl,connectionTimeoutMillis:10000,statement_timeout:30000});await source.connect();
 const {rows:[version]}=await source.query("SELECT current_setting('server_version_num')::integer AS number");
 if(version.number<180000||version.number>=190000)throw Error('EXPECTED_POSTGRES_18_SOURCE');
 const {rows:extensions}=await source.query("SELECT extname FROM pg_extension WHERE extname<>'plpgsql'");
 if(extensions.length)throw Error('SOURCE_EXTENSIONS_REQUIRE_REVIEW');
 stage='consistent_source_export';
 await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');transaction=true;
 const {rows:[snapshot]}=await source.query('SELECT pg_export_snapshot() AS id');
 command(bin+'pg_dump',['--format=custom','--schema=public','--no-owner','--no-acl','--no-password','--snapshot='+snapshot.id,'--file='+dump],{env:neonDumpEnvironment(sourceUrl,process.env)});
 chmodSync(dump,0o600);
 const sourceCounts=await counts(source);
 if(!['users','members','biometric_devices'].every(name=>Object.hasOwn(sourceCounts,name)))throw Error('SOURCE_APP_TABLES_MISSING');
 await source.query('COMMIT');transaction=false;await source.end();source=null;
 writeFileSync(dump+'.counts.json',JSON.stringify(sourceCounts,null,2),{mode:0o600});
 stage='create_isolated_destination';
 mkdirSync('/etc/enacsys',{recursive:true,mode:0o700});
 const password=randomBytes(32).toString('hex');
 const targetUrl=`postgresql://${role}:${password}@127.0.0.1:5433/${database}`;
 // Save credentials before provisioning so partial failures cannot lose them.
 writeFileSync(config,`DATABASE_DRIVER=postgres\nDATABASE_URL=${targetUrl}\n`,{mode:0o600,flag:'wx'});
 admin(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${password}';\nCREATE DATABASE ${database} OWNER ${role} TEMPLATE template0;\nREVOKE ALL ON DATABASE ${database} FROM PUBLIC;\n`);
 const toc=command(bin+'pg_restore',['--list',dump]);
 // Only the database just created here can have its empty public schema removed.
 if(/\bSCHEMA - public\b/.test(toc))admin('DROP SCHEMA public;',database);
 stage='restore_rehearsal';
 command(bin+'pg_restore',['--dbname='+database,'--no-owner','--no-acl','--exit-on-error','--single-transaction','--no-password',dump],{env:{...process.env,PGDATABASE:database,PGHOST:'127.0.0.1',PGPORT:'5433',PGUSER:role,PGPASSWORD:password,PGSSLMODE:'disable',PGCONNECT_TIMEOUT:'10'}});
 target=new pg.Client({connectionString:targetUrl,connectionTimeoutMillis:10000});await target.connect();
 const targetCounts=await counts(target);
 const check=compareTableCounts(sourceCounts,targetCounts);
 const {rows:[privileges]}=await target.query('SELECT rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user');
 if(Object.values(privileges).some(Boolean))throw Error('DESTINATION_ROLE_HAS_EXCESS_PRIVILEGES');
 console.log(JSON.stringify({rehearsalReady:true,database,port:5433,...check,users:targetCounts.users,members:targetCounts.members,devices:targetCounts.biometric_devices,sourceDump:dump,privateTargetConfig:config,websiteSwitched:false},null,2));
}catch(error){
 console.error(JSON.stringify({rehearsalReady:false,stage,reason:/^[A-Z0-9_]+$/.test(error.message)?error.message:migrationFailureCategory(error.message),activeConfigurationChanged:false,details:'Stop here and share this summary. Keep private error logs and credential files private.'}));process.exitCode=1;
}finally{
 if(transaction&&source)try{await source.query('ROLLBACK');}catch{}
 if(source)await source.end();if(target)await target.end();
}
