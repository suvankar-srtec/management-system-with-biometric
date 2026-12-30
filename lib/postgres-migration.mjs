export function directNeonUrl(value){
 const url=new URL(value);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname.endsWith('.neon.tech'))throw Error('EXPECTED_NEON_SOURCE');
 url.hostname=url.hostname.replace(/-pooler(?=\.)/,'');
 url.searchParams.set('sslmode','verify-full');
 return url.toString();
}
export function neonDumpEnvironment(value,parent={}){
 const url=new URL(directNeonUrl(value));
 const env={...parent,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:decodeURIComponent(url.pathname.slice(1)),PGSSLMODE:'verify-full',PGSSLROOTCERT:url.searchParams.get('sslrootcert')||'system',PGCONNECT_TIMEOUT:'10',PGCHANNELBINDING:url.searchParams.get('channel_binding')||'prefer'};
 delete env.PGHOSTADDR;delete env.PGSERVICE;delete env.PGSERVICEFILE;
 for(const [key,param] of [['PGOPTIONS','options'],['PGSSLCERT','sslcert'],['PGSSLKEY','sslkey']])if(url.searchParams.has(param))env[key]=url.searchParams.get(param);
 return env;
}
export function migrationFailureCategory(message){
 const text=String(message||'');
 if(/root certificate.*does not exist|could not (?:read|open).*root certificate/i.test(text))return 'TLS_ROOT_CERTIFICATE_MISSING';
 if(/certificate verify failed|certificate validation|self.signed certificate|unable to verify.*certificate/i.test(text))return 'TLS_CERTIFICATE_VALIDATION_FAILED';
 if(/snapshot.*(?:invalid|does not exist|not supported)|(?:invalid|unsupported).*snapshot/i.test(text))return 'SNAPSHOT_UNAVAILABLE';
 if(/permission denied|must be (?:a )?superuser/i.test(text))return 'SOURCE_PERMISSION_DENIED';
 if(/exceeded.*quota|HTTP status 402/i.test(text))return 'DATABASE_QUOTA_EXCEEDED';
 if(/server version.*mismatch|aborting because of server version/i.test(text))return 'POSTGRES_VERSION_MISMATCH';
 if(/password authentication failed|no password supplied|role .* does not exist/i.test(text))return 'DATABASE_AUTHENTICATION_FAILED';
 if(/could not connect|connection refused|connection timed out|could not translate host/i.test(text))return 'DATABASE_CONNECTION_FAILED';
 return 'MIGRATION_STEP_FAILED';
}
export const quoteIdentifier=value=>'"'+String(value).replaceAll('"','""')+'"';
export function compareTableCounts(source,target){
 const missing=Object.keys(source).filter(name=>target[name]!==source[name]);
 const extra=Object.keys(target).filter(name=>!Object.hasOwn(source,name));
 if(missing.length||extra.length)throw Error('RESTORE_TABLE_COUNTS_DIFFER');
 return {tables:Object.keys(source).length,matched:true};
}
