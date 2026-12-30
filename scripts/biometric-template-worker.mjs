import {spawn} from 'node:child_process';
import {readConnectionFile} from './biometric-connection-file.mjs';
import {resolve} from 'node:path';
import {templateSnapshot,snapshotDigest} from '../lib/biometric-template-vault.mjs';
export function runTemplateSdk(input,{spawnSdk=spawn}={}){
 return new Promise((resolveJob,reject)=>{
  if(process.platform!=='win32')return reject(Error('SDK_PLATFORM_UNAVAILABLE'));
  const child=spawnSdk('C:/Windows/SysWOW64/WindowsPowerShell/v1.0/powershell.exe',['-NoProfile','-NonInteractive','-File',resolve('scripts/biometric-template-sdk.ps1')],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let output='',size=0,settled=false;
  const fail=()=>{if(settled)return;settled=true;clearTimeout(timer);child.kill();reject(Error('SDK_OPERATION_FAILED'));};
  const timer=setTimeout(fail,45000);timer.unref();
  child.on('error',fail);child.stdin.on('error',fail);
  child.stderr.on('data',()=>{}); // Never forward SDK output/exception text to logs.
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>280*1024)return fail();output+=chunk.toString('utf8');});
  child.on('close',()=>{if(settled)return;settled=true;clearTimeout(timer);try{const result=JSON.parse(output.trim());output='';if(!result.ok)throw Error(/^[A-Z_]{1,40}$/.test(result.code)?result.code:'SDK_OPERATION_FAILED');resolveJob(result);}catch(error){reject(Error(/^[A-Z_]{1,40}$/.test(error.message)?error.message:'SDK_OPERATION_FAILED'));}});
  child.stdin.end(JSON.stringify(input));
 });
}
export function startTemplateWorker({serial,configPath,interval=15000,fetcher=fetch,sdk=runTemplateSdk,cancelSdk=()=>{},drain=false}){
 let busy=false,stopped=false,lastRun=null,lastError=null,configured=false,rerun=false;
 async function sync(){
  if(stopped)return;if(busy){rerun=true;return;}busy=true;let job,send,heartbeat,renewing=false,leaseLost=false;
  try{
   let config;try{config=readConnectionFile(configPath,serial);}catch{return;}
   const adms=config.deviceAdms?.enabled===true;
   const target=adms?{enabled:true,host:'adms',port:80}:config.deviceSdk;if(!target?.enabled){configured=false;return;}
   const url=new URL(config.url);
   if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/api/biometric-sync'||url.search||url.hash||config.serial!==serial||!/^[a-f0-9]{64}$/.test(config.token||'')||!/^[A-Za-z0-9.-]{1,253}$/.test(target.host||'')||!Number.isInteger(target.port)||target.port<1||target.port>65535)throw Error('INVALID_SDK_CONFIGURATION');
   url.pathname='/api/biometric-vault';configured=true;
   send=async body=>{const response=await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+config.token,'X-Device-Serial':serial},body:JSON.stringify(body)});if(!response.ok)throw Error('VAULT_SERVICE_UNAVAILABLE');return response.json();};
   ({job}=await send({action:'claim',...(adms?{restoreOnly:true,archivedRemoval:true,manualCopy:true}:{})}));if(!job){lastRun=new Date().toISOString();lastError=null;return;}
   if(!Number.isSafeInteger(job.id)||job.id<1||job.serial!==serial||!/^[A-Za-z0-9_-]{1,64}$/.test(job.pin||'')||!['remove','restore','backup'].includes(job.operation)||!/^[a-f0-9]{64}$/.test(job.leaseToken||''))throw Error('INVALID_LIFECYCLE_JOB');
   const base={id:job.id,leaseToken:job.leaseToken},native={serial,pin:job.pin,deviceHost:target.host,port:target.port,...(job.expiryGuard===true?{allowInactiveMember:true}:{})};
   if(adms){
    if(!['restore','remove'].includes(job.operation)&&!(job.operation==='backup'&&job.manualCopy===true))throw Error('INVALID_CLOUD_LIFECYCLE_JOB');
    heartbeat=setInterval(async()=>{if(renewing||leaseLost)return;renewing=true;try{if((await send({...base,action:'renew'})).renewed!==true)throw Error('LEASE_LOST');}catch{leaseLost=true;cancelSdk();}finally{renewing=false;}},20000);heartbeat.unref();
   }
   if(['remove','backup'].includes(job.operation)){
    const exported=await sdk({...native,action:'export'});let snapshot;
    if(job.operation==='remove'&&!exported.exists){
     if(leaseLost||stopped)throw Error('LIFECYCLE_LEASE_LOST');
     if((await send({...base,action:'complete',verified:true,absent:true})).completed!==true)throw Error('DEVICE_RESULT_NOT_CONFIRMED');
     lastRun=new Date().toISOString();lastError=null;return;
    }
    if(exported.exists){
     snapshot=templateSnapshot(exported.snapshot,native);
     if(job.expiryGuard===true&&snapshot.fingers.length===0)throw Error('EXPIRY_BACKUP_FINGERPRINT_REQUIRED');
     const ack=await send({...base,action:'backup',snapshot});
     if(ack.backupVerified!==true||ack.digest!==snapshotDigest(snapshot))throw Error('BACKUP_NOT_CONFIRMED');
    }else{
     if(!job.backupSaved||!job.snapshot)throw Error('NO_RECOVERABLE_DEVICE_BACKUP');
     snapshot=templateSnapshot(job.snapshot,native);
    }
    if(leaseLost||stopped)throw Error('LIFECYCLE_LEASE_LOST');
    if(adms&&(await send({...base,action:'renew'})).renewed!==true)throw Error('LIFECYCLE_LEASE_LOST');
    if(job.operation==='remove'){const removed=await sdk({...native,action:'remove',snapshot,...(adms&&exported.removalReceipt?{removalReceipt:exported.removalReceipt}:{})});if(removed.removed!==true)throw Error('DEVICE_DELETE_NOT_CONFIRMED');}
    if(leaseLost||stopped)throw Error('LIFECYCLE_LEASE_LOST');
    if((await send({...base,action:'complete',verified:true})).completed!==true)throw Error('DEVICE_RESULT_NOT_CONFIRMED');
    if(adms)console.info(job.operation==='remove'?'Cloud fingerprint deletion complete':'Cloud fingerprint backup complete',{id:job.id,pin:job.pin});
   }else{
    const snapshot=templateSnapshot(job.snapshot,native);
    const restored=await sdk({...native,action:'restore',snapshot});
    if(leaseLost||stopped)throw Error('RESTORATION_LEASE_LOST');
    if(restored.restored!==true)throw Error('DEVICE_RESTORE_NOT_CONFIRMED');
    if((await send({...base,action:'complete',verified:true,digest:snapshotDigest(snapshot)})).completed!==true)throw Error('DEVICE_RESULT_NOT_CONFIRMED');
    if(adms)console.info('Cloud fingerprint restoration complete',{id:job.id,pin:job.pin});
   }
   lastRun=new Date().toISOString();lastError=null;rerun=drain||rerun;
  }catch(error){lastError=/^[A-Z_]{1,40}$/.test(error.message)?error.message:'LIFECYCLE_UNAVAILABLE';if(job&&send)try{await send({action:'failed',id:job.id,leaseToken:job.leaseToken,code:lastError});}catch{}}
  finally{clearInterval(heartbeat);busy=false;if(rerun&&!stopped){rerun=false;queueMicrotask(()=>void sync());}}
 }
 const timer=setInterval(()=>void sync(),interval);timer.unref();
 return {sync,stop(){stopped=true;clearInterval(timer);},status(){return {configured,busy,lastRun,lastError};}};
}
