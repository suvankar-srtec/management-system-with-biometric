import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseEnv} from 'node:util';
import {configureEnacsysReceiver} from '../deploy/vps/configure-enacsys-biometric.mjs';
function fixture(){const directory=mkdtempSync(join(tmpdir(),'enacsys-config-')),options={webBuildSha:'4'.repeat(40),appDirectory:join(directory,'app'),privateDirectory:join(directory,'private'),dataDirectory:join(directory,'data')};mkdirSync(options.appDirectory);const file=join(options.appDirectory,'.env.local');writeFileSync(file,'DATABASE_URL=postgresql://synthetic.invalid/new\nAPP_URL=https://enacsys.in\nBIOMETRIC_APP_ORIGIN=https://enacsys.in\n');return {directory,options,file};}
test('Enacsys receiver generates matching private keys, preserves the database and retains keys on rerun',()=>{
 const {directory,options,file}=fixture();try{
  assert.equal(configureEnacsysReceiver(options).receiverPort,8083);
  const first=parseEnv(readFileSync(file,'utf8')),receiver=parseEnv(readFileSync(join(options.privateDirectory,'receiver.env'),'utf8'));
  assert.equal(first.DATABASE_URL,'postgresql://synthetic.invalid/new');assert.match(first.BIOMETRIC_BACKUP_KEY,/^[a-f0-9]{64}$/);assert.equal(first.BIOMETRIC_WAKE_TOKEN,receiver.BIOMETRIC_WAKE_TOKEN);assert.equal(receiver.ADMS_APP_ORIGIN,'https://enacsys.in');assert.equal(receiver.ADMS_ALLOW_EMPTY_REGISTRY,'true');
  configureEnacsysReceiver(options);assert.equal(parseEnv(readFileSync(file,'utf8')).BIOMETRIC_BACKUP_KEY,first.BIOMETRIC_BACKUP_KEY);assert.equal(parseEnv(readFileSync(file,'utf8')).BIOMETRIC_WAKE_TOKEN,first.BIOMETRIC_WAKE_TOKEN);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('Enacsys receiver rejects a mismatched existing key without modifying the application',()=>{
 const {directory,options,file}=fixture();try{configureEnacsysReceiver(options);const before=readFileSync(file,'utf8'),receiverFile=join(options.privateDirectory,'receiver.env');writeFileSync(receiverFile,readFileSync(receiverFile,'utf8').replace(/^BIOMETRIC_WAKE_TOKEN=.*$/m,'BIOMETRIC_WAKE_TOKEN='+'a'.repeat(64)));assert.throws(()=>configureEnacsysReceiver(options),/keys do not match/);assert.equal(readFileSync(file,'utf8'),before);}finally{rmSync(directory,{recursive:true,force:true});}
});
