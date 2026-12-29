import {readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync,chmodSync,renameSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const serialize=values=>Object.entries(values).map(([key,value])=>{
 if(!/^[A-Z_][A-Z0-9_]*$/.test(key)||/[\r\n]/.test(String(value)))throw Error('Unsupported environment entry; no configuration was changed.');
 return key+'='+JSON.stringify(String(value));
}).join('\n')+'\n';
const readEnv=file=>existsSync(file)?parseEnv(readFileSync(file,'utf8')):{};
function privateWrite(file,text){const temp=file+'.new-'+randomBytes(6).toString('hex');writeFileSync(temp,text,{mode:0o600,flag:'wx'});renameSync(temp,file);chmodSync(file,0o600);}
export function configureEnacsysReceiver({appDirectory='/var/www/enacsys',privateDirectory='/etc/enacsys',dataDirectory='/var/lib/enacsys-adms',webBuildSha}={}){
 const app=resolve(appDirectory),privateDir=resolve(privateDirectory),data=resolve(dataDirectory),webFile=resolve(app,'.env.local'),receiverFile=resolve(privateDir,'receiver.env'),processFile=resolve(privateDir,'ecosystem.config.js');
 const web=readEnv(webFile),previousReceiver=readEnv(receiverFile);
 if(!web.DATABASE_URL||web.APP_URL!=='https://enacsys.in'||web.BIOMETRIC_APP_ORIGIN!=='https://enacsys.in')throw Error('Expected the private Enacsys website configuration.');
 if(!/^[a-f0-9]{40}$/.test(webBuildSha||''))throw Error('Verified running web release required.');
 for(const value of [web.BIOMETRIC_BACKUP_KEY,web.BIOMETRIC_WAKE_TOKEN,previousReceiver.BIOMETRIC_WAKE_TOKEN])if(value&&!/^[a-f0-9]{64}$/.test(value))throw Error('An existing key is invalid; no keys were replaced.');
 if(web.BIOMETRIC_WAKE_TOKEN&&previousReceiver.BIOMETRIC_WAKE_TOKEN&&web.BIOMETRIC_WAKE_TOKEN!==previousReceiver.BIOMETRIC_WAKE_TOKEN)throw Error('Existing wake keys differ; no keys were replaced.');
 if(previousReceiver.ADMS_APP_ORIGIN&&previousReceiver.ADMS_APP_ORIGIN!==web.APP_URL)throw Error('Receiver belongs to another application.');
 const token=web.BIOMETRIC_WAKE_TOKEN||previousReceiver.BIOMETRIC_WAKE_TOKEN||randomBytes(32).toString('hex');
 const settings={...web,APP_BUILD_SHA:webBuildSha,BIOMETRIC_BACKUP_KEY:web.BIOMETRIC_BACKUP_KEY||randomBytes(32).toString('hex'),BIOMETRIC_WAKE_TOKEN:token,BIOMETRIC_WAKE_URL:'wss://adms.enacsys.in/restoration-wake'};
 const receiver={PORT:'8083',ADMS_BIND_HOST:'127.0.0.1',ADMS_ALLOW_EMPTY_REGISTRY:'true',ADMS_APP_ORIGIN:'https://enacsys.in',ADMS_CLOUD_CONFIGS:'[]',ADMS_MANAGED_SERIALS:'[]',ADMS_DATA_DIR:data,BIOMETRIC_WAKE_TOKEN:token};
 const webText=serialize(settings),receiverText=serialize(receiver);
 const processText=`const {readFileSync}=require('node:fs');
const {parseEnv}=require('node:util');
const web=parseEnv(readFileSync(${JSON.stringify(webFile)},'utf8'));
const receiver=parseEnv(readFileSync(${JSON.stringify(receiverFile)},'utf8'));
module.exports={apps:[
 {name:'enacsys',script:${JSON.stringify(resolve(app,'.next/standalone/server.js'))},cwd:${JSON.stringify(resolve(app,'.next/standalone'))},interpreter:'/opt/node-v26.14.0-linux-x64/bin/node',env:{...web,NODE_ENV:'production',HOSTNAME:'127.0.0.1',PORT:'3040'}},
 {name:'enacsys-adms',script:${JSON.stringify(resolve(app,'deploy/cloud-adms/start.mjs'))},cwd:${JSON.stringify(app)},interpreter:'/opt/node-v26.14.0-linux-x64/bin/node',env:{...receiver,NODE_ENV:'production'}}
]};
`;
 mkdirSync(privateDir,{recursive:true,mode:0o700});chmodSync(privateDir,0o700);
 mkdirSync(data,{recursive:true,mode:0o700});chmodSync(data,0o700);
 const stamp=Date.now()+'-'+randomBytes(4).toString('hex');
 for(const file of [webFile,receiverFile,processFile])if(existsSync(file)){const backup=file+'.before-receiver-'+stamp;copyFileSync(file,backup);chmodSync(backup,0o600);}
 privateWrite(webFile,webText);privateWrite(receiverFile,receiverText);privateWrite(processFile,processText);
 return {configured:true,website:settings.APP_URL,receiverHost:'adms.enacsys.in',receiverPort:8083,binding:'127.0.0.1',privateBackupsSaved:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  process.umask(0o077);
  const processes=JSON.parse(execFileSync('pm2',['jlist'],{encoding:'utf8',maxBuffer:10000000}));
  const running=processes.find(process=>process.name==='enacsys')?.pm2_env;
  if(running?.status!=='online'||running.pm_exec_path!=='/var/www/enacsys/.next/standalone/server.js'||running.DATABASE_URL!==readEnv('/var/www/enacsys/.env.local').DATABASE_URL)throw Error('Running Enacsys service does not match its private configuration.');
  console.log(configureEnacsysReceiver({webBuildSha:running.APP_BUILD_SHA}));
 }catch(error){console.error('Enacsys configuration stopped:',error.message);process.exitCode=1;}
}
