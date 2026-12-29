import http from 'node:http';
import {mkdirSync,writeFileSync,readFileSync,readdirSync,unlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createReceiver} from '../../scripts/adms-receiver.mjs';
import {createReceiverHub} from '../../scripts/biometric-receiver-hub.mjs';
import {createAdmsTransport} from '../../scripts/biometric-adms-transport.mjs';
import {templateSnapshot} from '../../lib/biometric-template-vault.mjs';
import {attachRestorationWake} from '../../scripts/biometric-wake-socket.mjs';
import {allocationDatabasePath} from '../../scripts/biometric-allocation-store.mjs';
import {createHash} from 'node:crypto';
import {startReceiverRegistry} from '../../scripts/biometric-receiver-registry.mjs';

export function cloudTestConnections(text,appOrigin='https://srtecbiometric.vercel.app',{allowEmpty=false}={}){
 if(typeof text!=='string'||Buffer.byteLength(text)>65536)throw Error('Private device connections required');
 let rows;try{rows=JSON.parse(text);}catch{throw Error('Invalid private device connections');}
 if(!Array.isArray(rows)||!allowEmpty&&!rows.length||rows.length>100)throw Error('Configure between 1 and 100 devices');
 const serials=new Set(),expected=new URL(appOrigin);
 if(expected.protocol!=='https:'||expected.username||expected.password||expected.pathname!=='/'||expected.search||expected.hash)throw Error('Invalid application origin');
 return rows.map(row=>{
  let url;try{url=new URL(row.url);}catch{throw Error('Invalid cloud sync URL');}
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(row.serial||'')||serials.has(row.serial)||!/^[a-f0-9]{64}$/.test(row.token||'')||url.origin!==expected.origin||url.username||url.password||url.pathname!=='/api/biometric-sync'||url.search||url.hash)throw Error('Invalid or duplicate device connection');
  serials.add(row.serial);
  // This Linux test never enables the Windows/LAN SDK or native device writes.
  return {serial:row.serial,url:url.href,token:row.token,deviceSdk:{enabled:false}};
 });
}

export function createCloudTest({connections,dataDirectory,fetcher=fetch,cloudInterval=15000,appOrigin,restoreTest,managedSerials=[],wakeToken,allowEmpty=false}){
 if(allowEmpty&&(!appOrigin||!/^[a-f0-9]{64}$/.test(wakeToken||'')))throw Error('Registry startup requires an explicit origin and private wake token');
 connections=cloudTestConnections(JSON.stringify(connections),appOrigin,{allowEmpty});
 if(!Array.isArray(managedSerials)||managedSerials.some(serial=>!connections.some(config=>config.serial===serial)))throw Error('Select configured devices for cloud restoration');
 const managed=new Set(managedSerials);
 for(const config of connections)if(managed.has(config.serial))config.deviceAdms={enabled:true};
 const directory=resolve(dataDirectory),configDirectory=resolve(directory,'connections');
 mkdirSync(configDirectory,{recursive:true,mode:0o700});
 const saved=new Map(connections.map(config=>[config.serial,config]));
 for(const file of readdirSync(configDirectory))if(/^cloud-config-[A-Za-z0-9_-]{1,64}\.json$/.test(file))try{const raw=JSON.parse(readFileSync(resolve(configDirectory,file),'utf8'));if(raw.receiverRegistry===true){const [config]=cloudTestConnections(JSON.stringify([raw]),appOrigin);if(Number.isSafeInteger(raw.receiverAllocationId)&&raw.receiverAllocationId>0)config.receiverAllocationId=raw.receiverAllocationId;saved.set(config.serial,config);managed.add(config.serial);}}catch{}
 connections=[...saved.values()];
 for(const config of connections)if(managed.has(config.serial))config.deviceAdms={enabled:true};
 const databasePaths=new Map(connections.map(config=>[config.serial,allocationDatabasePath(directory,{...config,allocationId:config.receiverAllocationId},resolve(configDirectory,'cloud-config-'+config.serial+'.json'))]));
 for(const config of connections)writeFileSync(resolve(configDirectory,'cloud-config-'+config.serial+'.json'),JSON.stringify({...config,...(managed.has(config.serial)?{receiverRegistry:true}:{})}),{mode:0o600});
 const allowed=new Set(connections.map(config=>config.serial));
 let transport=null,testTimer;
 if(restoreTest&&Number.isFinite(restoreTest.expiresAt)&&restoreTest.expiresAt<=Date.now())restoreTest=undefined;
 if(restoreTest){
  if(managed.has(restoreTest.serial))throw Error('Controlled and automatic restoration cannot run together');
  if(!allowed.has(restoreTest.serial)||!/^[A-Za-z0-9_-]{1,64}$/.test(restoreTest.pin||'')||!['query','restore'].includes(restoreTest.action)||!Number.isFinite(restoreTest.expiresAt)||restoreTest.expiresAt<=Date.now()||restoreTest.expiresAt>Date.now()+15*60000)throw Error('Invalid or expired controlled restoration test');
  if(restoreTest.action==='restore')templateSnapshot(restoreTest.snapshot,{serial:restoreTest.serial,pin:restoreTest.pin});
 }
 const attendanceOnlyFetcher=async(url,options)=>{
  const response=await fetcher(url,options);if(!response.ok)return response;
  const body=await response.json();
  const serial=options?.headers?.['X-Device-Serial'];
  return Response.json({...body,...(!managed.has(serial)?{nameUpdates:[],enrollmentCommands:[],enrollmentCommand:null}:{})},{status:response.status});
 };
 const hub=createReceiverHub({allowEmpty,primarySerial:connections[0]?.serial,primaryDatabasePath:databasePaths.get(connections[0]?.serial),databasePathFor:serial=>databasePaths.get(serial),configDirectory,cloudInterval,cloudFetcher:attendanceOnlyFetcher,createDeviceReceiver:options=>{
  if(!allowed.has(options.serial))throw Error('Device not enabled for this test');
  if(restoreTest?.serial===options.serial){transport=createAdmsTransport({serial:options.serial,onStatus:state=>console.info('ADMS controlled test phase',state)});testTimer=setTimeout(async()=>{
   try{if(Date.now()>=restoreTest.expiresAt)return;const result=await transport.invoke({serial:options.serial,pin:restoreTest.pin,action:restoreTest.action==='query'?'export':'restore',...(restoreTest.snapshot?{snapshot:restoreTest.snapshot}:{})});console.info('ADMS controlled test complete',{pin:restoreTest.pin,action:restoreTest.action,exists:result.exists,fingerprintCount:result.snapshot?.fingers.length,restored:result.restored});}
   catch(error){console.error('ADMS controlled test failed',{code:/^[A-Z_]{1,50}$/.test(error.message)?error.message:'ADMS_TEST_FAILED'});}
  },1000);}
  if(managed.has(options.serial))transport=createAdmsTransport({serial:options.serial});
  return createReceiver({...options,allowDeviceCommands:managed.has(options.serial),...(restoreTest?.serial===options.serial||managed.has(options.serial)?{admsTransport:transport,devicePollDelay:3}:{})});
 }});
 const server=http.createServer((request,response)=>{
  if(request.url==='/readyz'&&request.method==='GET'){response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return response.end(JSON.stringify({ok:true,mode:managed.size?'cloud-restoration':allowEmpty?'cloud-registry':'cloud-attendance-test'}));}
  hub.emit('request',request,response);
 });
 const registry=restoreTest?null:startReceiverRegistry({origin:appOrigin||'https://srtecbiometric.vercel.app',token:wakeToken,fetcher,install:raw=>{
  const [config]=cloudTestConnections(JSON.stringify([raw]),appOrigin),existing=connections.find(row=>row.serial===config.serial),path=resolve(configDirectory,'cloud-config-'+config.serial+'.json');
  const changed=!existing||existing.token!==config.token||existing.receiverAllocationId!==raw.allocationId||!managed.has(config.serial)||!hub.hasDevice(config.serial);
  if(changed)hub.removeDevice(config.serial);
  databasePaths.set(config.serial,allocationDatabasePath(directory,{...config,allocationId:raw.allocationId},path));config.deviceAdms={enabled:true};config.receiverAllocationId=raw.allocationId;
  writeFileSync(path,JSON.stringify({...config,receiverRegistry:true}),{mode:0o600});
  connections=connections.filter(row=>row.serial!==config.serial);connections.push(config);allowed.add(config.serial);managed.add(config.serial);
  if(changed)hub.configureDevice(config.serial,path,databasePaths.get(config.serial));
 },remove:serial=>{hub.removeDevice(serial);connections=connections.filter(row=>row.serial!==serial);allowed.delete(serial);managed.delete(serial);try{unlinkSync(resolve(configDirectory,'cloud-config-'+serial+'.json'));}catch(error){if(error.code!=='ENOENT')throw error;}},list:()=>connections.map(config=>config.serial)});
 server.registryStatus=()=>registry?.status();
 server.syncRegistry=()=>registry?.sync();
 server.on('close',()=>{registry?.stop();clearTimeout(testTimer);hub.emit('close');});
 attachRestorationWake(server,{token:wakeToken,discover:()=>hub.detectedDevices(),rename:(serial,name)=>hub.renameDetectedDevice(serial,name),status:serial=>hub.deviceStatus(serial),release:signal=>{const config=connections.find(config=>config.serial===signal.serial);if(config&&createHash('sha256').update(config.token).digest('hex')===signal.tokenHash)hub.cancelDeviceWork(signal.serial);void registry?.sync();},wake:()=>{void registry?.sync();hub.wakeRestorations();}});
 return server;
}

export function isCloudReceiverEntry({argv1=process.argv[1],pmExecPath=process.env.pm_exec_path}={}){
 return [argv1,pmExecPath].some(path=>path&&import.meta.url===pathToFileURL(resolve(path)).href);
}
export function startCloudReceiver(settings=process.env){
 const allowEmpty=settings.ADMS_ALLOW_EMPTY_REGISTRY==='true';
 const connections=cloudTestConnections(settings.ADMS_CLOUD_CONFIGS,settings.ADMS_APP_ORIGIN,{allowEmpty});
 const port=Number(settings.PORT||8081),host=settings.ADMS_BIND_HOST||'0.0.0.0';
 if(!Number.isInteger(port)||port<1||port>65535||!['127.0.0.1','0.0.0.0','::1','::'].includes(host))throw Error('Invalid receiver binding');
 process.umask(0o077);
 const restoreTest=settings.ADMS_RESTORE_TEST?JSON.parse(settings.ADMS_RESTORE_TEST):undefined;
 const managedSerials=settings.ADMS_MANAGED_SERIALS?JSON.parse(settings.ADMS_MANAGED_SERIALS):[];
 const server=createCloudTest({connections,dataDirectory:settings.ADMS_DATA_DIR||'/var/lib/adms',appOrigin:settings.ADMS_APP_ORIGIN,restoreTest,managedSerials,wakeToken:settings.BIOMETRIC_WAKE_TOKEN,allowEmpty});
 server.listen(port,host,()=>console.info('Cloud receiver ready',{devices:connections.length,port,host}));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close());
 return server;
}
if(isCloudReceiverEntry()){
 try{startCloudReceiver();}
 catch{console.error('Cloud receiver startup failed. Check private connection settings and the persistent data directory.');process.exitCode=1;}
}
