import test from 'node:test';
import assert from 'node:assert/strict';
import {directNeonUrl,neonDumpEnvironment,migrationFailureCategory,quoteIdentifier,compareTableCounts,localLiveTarget,switchDatabaseSettings} from '../lib/postgres-migration.mjs';
test('source export uses a direct Neon connection with verified TLS',()=>{
 const url=new URL(directNeonUrl('postgresql://test:synthetic@ep-example-pooler.eu-central-1.aws.neon.tech/test?sslmode=require&channel_binding=require'));
 assert.equal(url.hostname,'ep-example.eu-central-1.aws.neon.tech');assert.equal(url.searchParams.get('sslmode'),'verify-full');assert.equal(url.searchParams.get('channel_binding'),'require');
 for(const value of ['postgresql://localhost/test','https://example.neon.tech/test','postgresql://example.neon.tech.evil.test/test'])assert.throws(()=>directNeonUrl(value));
});
test('dump credentials use explicit libpq environment fields and system CA verification',()=>{
 const env=neonDumpEnvironment('postgresql://user:synthetic%40password@ep-test-pooler.eu.aws.neon.tech/database?sslmode=require&channel_binding=require',{PGHOSTADDR:'wrong-host',PGSERVICE:'wrong-service',PGSERVICEFILE:'wrong-file',PATH:'kept'});
 assert.equal(env.PGHOST,'ep-test.eu.aws.neon.tech');assert.equal(env.PGPORT,'5432');assert.equal(env.PGUSER,'user');assert.equal(env.PGPASSWORD,'synthetic@password');assert.equal(env.PGDATABASE,'database');assert.equal(env.PGSSLMODE,'verify-full');assert.equal(env.PGSSLROOTCERT,'system');assert.equal(env.PGCHANNELBINDING,'require');assert.equal(env.PATH,'kept');assert.equal(env.PGHOSTADDR,undefined);assert.equal(env.PGSERVICE,undefined);assert.equal(env.PGSERVICEFILE,undefined);
});
test('diagnostics classify failures without returning log contents or credentials',()=>{
 for(const [message,expected] of [['root certificate file /private/root.crt does not exist','TLS_ROOT_CERTIFICATE_MISSING'],['ERROR: invalid snapshot identifier: private-value','SNAPSHOT_UNAVAILABLE'],['ERROR: permission denied for table private_table','SOURCE_PERMISSION_DENIED'],['unrecognized error with secret contents','MIGRATION_STEP_FAILED']])assert.equal(migrationFailureCategory(message),expected);
});
test('cutover preserves application secrets and updates only database settings',()=>{
 const original='DATABASE_URL=postgresql://synthetic-source\nBIOMETRIC_BACKUP_KEY=keep-this-key\nAPP_URL=https://enacsys.in\n';
 const target=localLiveTarget('postgresql://enacsys_app:synthetic@127.0.0.1:5433/enacsys_rehearsal_123','enacsys_live_456');
 const changed=switchDatabaseSettings(original,target);
 assert.match(changed,/BIOMETRIC_BACKUP_KEY=keep-this-key\nAPP_URL=https:\/\/enacsys.in/);assert.match(changed,/DATABASE_DRIVER=postgres/);assert.equal((changed.match(/DATABASE_URL=/g)||[]).length,1);
 assert.equal(switchDatabaseSettings(changed,target),changed);
 assert.throws(()=>switchDatabaseSettings(original+'DATABASE_URL=duplicate\n',target));
 for(const url of ['postgresql://enacsys_app:synthetic@remote.test:5433/db','postgresql://postgres:synthetic@127.0.0.1:5433/db','postgresql://enacsys_app:synthetic@127.0.0.1:5432/db'])assert.throws(()=>localLiveTarget(url,'enacsys_live_456'));
 assert.throws(()=>localLiveTarget(target,'existing_database'));
});
test('catalog identifiers are safely quoted and exact table counts are required',()=>{
 assert.equal(quoteIdentifier('table"name'),'"table""name"');
 assert.deepEqual(compareTableCounts({users:'2',members:'1'},{users:'2',members:'1'}),{tables:2,matched:true});
 for(const rows of [{users:'2'},{users:'2',members:'2'},{users:'2',members:'1',extra:'0'}])assert.throws(()=>compareTableCounts({users:'2',members:'1'},rows));
});
