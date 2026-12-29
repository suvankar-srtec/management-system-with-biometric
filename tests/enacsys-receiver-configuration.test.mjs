import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {parseEnv} from 'node:util';
import {configureEnacsysReceiver} from '../deploy/vps/configure-enacsys-receiver.mjs';
test('Enacsys configuration preserves its database, running release and keys on repeated setup',()=>{
 const directory=mkdtempSync(join(tmpdir(),'enacsys-config-')),appDirectory=join(directory,'app'),privateDirectory=join(directory,'private'),dataDirectory=join(directory,'data');mkdirSync(appDirectory);const file=join(appDirectory,'.env.local');
 writeFileSync(file,'DATABASE_URL=postgresql://synthetic-secret@example.test/db\nAPP_URL=https://enacsys.in\nBIOMETRIC_APP_ORIGIN=https://enacsys.in\n');
 try{const options={appDirectory,privateDirectory,dataDirectory,webBuildSha:'a'.repeat(40)};configureEnacsysReceiver(options);const first=parseEnv(readFileSync(file,'utf8'));assert.match(first.BIOMETRIC_BACKUP_KEY,/^[a-f0-9]{64}$/);assert.equal(first.APP_BUILD_SHA,options.webBuildSha);assert.equal(first.DATABASE_URL,'postgresql://synthetic-secret@example.test/db');
 const receiver=parseEnv(readFileSync(join(privateDirectory,'receiver.env'),'utf8'));assert.equal(receiver.BIOMETRIC_WAKE_TOKEN,first.BIOMETRIC_WAKE_TOKEN);assert.equal(receiver.ADMS_CLOUD_CONFIGS,'[]');assert.equal(receiver.ADMS_BIND_HOST,'127.0.0.1');assert.equal(receiver.ADMS_APP_ORIGIN,first.APP_URL);
 assert.equal(readFileSync(join(privateDirectory,'ecosystem.config.js'),'utf8').includes('synthetic-secret'),false);configureEnacsysReceiver(options);assert.deepEqual(parseEnv(readFileSync(file,'utf8')),first);
 writeFileSync(join(privateDirectory,'receiver.env'),'BIOMETRIC_WAKE_TOKEN='+ 'f'.repeat(64)+'\n');assert.throws(()=>configureEnacsysReceiver(options),/wake keys differ/);assert.deepEqual(parseEnv(readFileSync(file,'utf8')),first);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
