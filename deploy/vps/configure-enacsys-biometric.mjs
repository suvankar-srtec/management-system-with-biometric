import {readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync,renameSync,chmodSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function configureEnacsysReceiver({appDirectory='/var/www/enacsys',privateDirectory='/etc/enacsys',dataDirectory='/var/lib/enacsys-adms'}={}){
 const origin='https://enacsys.in',appFile=resolve(appDirectory,'.env.local');
 const receiverFile=resolve(privateDirectory,'receiver.env'),processFile=resolve(privateDirectory,'receiver.config.js');
 const original=readFileSync(appFile,'utf8'),settings=parseEnv(original);
 if(settings.APP_URL!==origin||settings.BIOMETRIC_APP_ORIGIN!==origin||!settings.DATABASE_URL)throw Error('Enacsys application configuration does not match. No files changed.');
 const existing=existsSync(receiverFile)?parseEnv(readFileSync(receiverFile,'utf8')):null;
 if(existing&&(existing.ADMS_APP_ORIGIN!==origin||existing.ADMS_DATA_DIR!==dataDirectory||existing.PORT!=='8083'||existing.ADMS_CLOUD_CONFIGS!=='[]'||existing.ADMS_ALLOW_EMPTY_REGISTRY!=='true'||existing.ADMS_BIND_HOST!=='0.0.0.0'))throw Error('Existing receiver configuration differs. No files changed.');
 const key=settings.BIOMETRIC_BACKUP_KEY||randomBytes(32).toString('hex');
 const token=settings.BIOMETRIC_WAKE_TOKEN||existing?.BIOMETRIC_WAKE_TOKEN||randomBytes(32).toString('hex');
 if(!/^[a-f0-9]{64}$/i.test(key)||!/^[a-f0-9]{64}$/.test(token)||existing&&existing.BIOMETRIC_WAKE_TOKEN!==token)throw Error('Existing private keys do not match. No files changed.');
 if(settings.BIOMETRIC_WAKE_URL&&settings.BIOMETRIC_WAKE_URL!==origin.replace('https:','wss:')+'/restoration-wake')throw Error('An existing wake endpoint differs. No files changed.');
 process.umask(0o077);
 mkdirSync(privateDirectory,{recursive:true,mode:0o700});
 mkdirSync(dataDirectory,{recursive:true,mode:0o700});
 let updated=original;
 for(const [name,value] of Object.entries({BIOMETRIC_BACKUP_KEY:key,BIOMETRIC_WAKE_TOKEN:token,BIOMETRIC_WAKE_URL:'wss://enacsys.in/restoration-wake'})){
  const pattern=new RegExp('^'+name+'=.*$','m');
  updated=pattern.test(updated)?updated.replace(pattern,name+'='+value):updated.replace(/\s*$/,'')+'\n'+name+'='+value+'\n';
 }
 const receiver=Object.entries({PORT:'8083',ADMS_BIND_HOST:'0.0.0.0',ADMS_APP_ORIGIN:origin,ADMS_CLOUD_CONFIGS:'[]',ADMS_ALLOW_EMPTY_REGISTRY:'true',ADMS_DATA_DIR:dataDirectory,BIOMETRIC_WAKE_TOKEN:token}).map(([name,value])=>name+'='+value).join('\n')+'\n';
 const config=`const {readFileSync}=require('node:fs');\nconst {parseEnv}=require('node:util');\nmodule.exports={apps:[{name:'enacsys-adms',script:${JSON.stringify(resolve(appDirectory,'deploy/cloud-adms/start.mjs'))},cwd:${JSON.stringify(appDirectory)},interpreter:'/opt/node-v26.14.0-linux-x64/bin/node',env:{...parseEnv(readFileSync(${JSON.stringify(receiverFile)},'utf8')),NODE_ENV:'production',ADMS_RESTORE_TEST:'',ADMS_MANAGED_SERIALS:'[]'}}]};\n`;
 const stamp=Date.now()+'-'+randomBytes(4).toString('hex');
 copyFileSync(appFile,resolve(privateDirectory,'app-env-before-receiver-'+stamp));
 writeFileSync(receiverFile+'.new',receiver,{mode:0o600});renameSync(receiverFile+'.new',receiverFile);chmodSync(receiverFile,0o600);
 writeFileSync(processFile+'.new',config,{mode:0o600});renameSync(processFile+'.new',processFile);chmodSync(processFile,0o600);
 writeFileSync(appFile+'.new',updated,{mode:0o600});renameSync(appFile+'.new',appFile);chmodSync(appFile,0o600);
 return {configured:true,website:origin,receiverPort:8083,receiverProcess:'enacsys-adms',configurationBackupSaved:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{console.log(configureEnacsysReceiver());}catch(error){console.error(error.message);process.exitCode=1;}
}
