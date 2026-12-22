import http from 'node:http';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createReceiver} from '../../scripts/adms-receiver.mjs';
import {createReceiverHub} from '../../scripts/biometric-receiver-hub.mjs';
import {createAdmsTransport} from '../../scripts/biometric-adms-transport.mjs';
import {templateSnapshot} from '../../lib/biometric-template-vault.mjs';
import {attachRestorationWake} from '../../scripts/biometric-wake-socket.mjs';
import {allocationDatabasePath} from '../../scripts/biometric-allocation-store.mjs';
import {createHash} from 'node:crypto';

export function cloudTestConnections(text,appOrigin='https://srtecbiometric.vercel.app'){
 if(typeof text!=='string'||Buffer.byteLength(text)>65536)throw Error('Private device connections required');
 let rows;try{rows=JSON.parse(text);}catch{throw Error('Invalid private device connections');}
 if(!Array.isArray(rows)||!rows.length||rows.length>20)throw Error('Configure between 1 and 20 devices');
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

export function createCloudTest({connections,dataDirectory,fetcher=fetch,cloudInterval=15000,appOrigin,restoreTest,managedSerials=[],wakeToken}){
 connections=cloudTestConnections(JSON.stringify(connections),appOrigin);
 if(!Array.isArray(managedSerials)||managedSerials.some(serial=>!connections.some(config=>config.serial===serial)))throw Error('Select configured devices for cloud restoration');
 const managed=new Set(managedSerials);
 for(const config of connections)if(managed.has(config.serial))config.deviceAdms={enabled:true};
 const directory=resolve(dataDirectory),configDirectory=resolve(directory,'connections');
 mkdirSync(configDirectory,{recursive:true,mode:0o700});
 const databasePaths=new Map(connections.map(config=>[config.serial,allocationDatabasePath(directory,config,resolve(configDirectory,'cloud-config-'+config.serial+'.json'))]));
 for(const config of connections)writeFileSync(resolve(configDirectory,'cloud-config-'+config.serial+'.json'),JSON.stringify(config),{mode:0o600});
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
  return Response.json({...body,nameUpdates:[],enrollmentCommands:[],enrollmentCommand:null},{status:response.status});
 };
 const hub=createReceiverHub({primarySerial:connections[0].serial,primaryDatabasePath:databasePaths.get(connections[0].serial),databasePathFor:serial=>databasePaths.get(serial),configDirectory,cloudInterval,cloudFetcher:attendanceOnlyFetcher,createDeviceReceiver:options=>{
  if(!allowed.has(options.serial))throw Error('Device not enabled for this test');
  if(restoreTest?.serial===options.serial){transport=createAdmsTransport({serial:options.serial,onStatus:state=>console.info('ADMS controlled test phase',state)});testTimer=setTimeout(async()=>{
   try{if(Date.now()>=restoreTest.expiresAt)return;const result=await transport.invoke({serial:options.serial,pin:restoreTest.pin,action:restoreTest.action==='query'?'export':'restore',...(restoreTest.snapshot?{snapshot:restoreTest.snapshot}:{})});console.info('ADMS controlled test complete',{pin:restoreTest.pin,action:restoreTest.action,exists:result.exists,fingerprintCount:result.snapshot?.fingers.length,restored:result.restored});}
   catch(error){console.error('ADMS controlled test failed',{code:/^[A-Z_]{1,50}$/.test(error.message)?error.message:'ADMS_TEST_FAILED'});}
  },1000);}
  if(managed.has(options.serial))transport=createAdmsTransport({serial:options.serial});
  return createReceiver({...options,allowDeviceCommands:false,...(restoreTest?.serial===options.serial||managed.has(options.serial)?{admsTransport:transport,devicePollDelay:3}:{})});
 }});
 const server=http.createServer((request,response)=>{
  if(request.url==='/readyz'&&request.method==='GET'){response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return response.end(JSON.stringify({ok:true,mode:managed.size?'cloud-restoration':'cloud-attendance-test'}));}
  hub.emit('request',request,response);
 });
 server.on('close',()=>{clearTimeout(testTimer);hub.emit('close');});
 attachRestorationWake(server,{token:wakeToken,discover:()=>hub.detectedDevices(),release:signal=>{const config=connections.find(config=>config.serial===signal.serial);if(config&&createHash('sha256').update(config.token).digest('hex')===signal.tokenHash)hub.cancelDeviceWork(signal.serial);},wake:()=>{console.info('Cloud restoration wake received');hub.wakeRestorations();}});
 return server;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const connections=cloudTestConnections(process.env.ADMS_CLOUD_CONFIGS,process.env.ADMS_APP_ORIGIN);
  const port=Number(process.env.PORT||8081);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid receiver port');
  process.umask(0o077);
  const restoreTest=process.env.ADMS_RESTORE_TEST?JSON.parse(process.env.ADMS_RESTORE_TEST):undefined;
  const managedSerials=process.env.ADMS_MANAGED_SERIALS?JSON.parse(process.env.ADMS_MANAGED_SERIALS):[];
  const server=createCloudTest({connections,dataDirectory:process.env.ADMS_DATA_DIR||'/var/lib/adms',appOrigin:process.env.ADMS_APP_ORIGIN,restoreTest,managedSerials,wakeToken:process.env.BIOMETRIC_WAKE_TOKEN});
  server.listen(port,'0.0.0.0',()=>console.info('Cloud attendance test ready',{devices:connections.length,port}));
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close());
 }catch{console.error('Cloud receiver startup failed. Check private connection settings and the persistent data directory.');process.exitCode=1;}
}
