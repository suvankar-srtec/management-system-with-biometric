import {receiverOptions} from './biometric-receiver-options.mjs';
import {parseCapabilityOptions,parseCapabilityInfo,mergeDeviceCapabilities} from '../lib/device-capabilities.mjs';
import {biometricUploadEvidence} from './biometric-upload-evidence.mjs';
import {biometricUploadInbox} from './biometric-upload-inbox.mjs';
import {startTemplateWorker} from './biometric-template-worker.mjs';
import {createReceiverHub} from './biometric-receiver-hub.mjs';
import http from 'node:http';
import {randomInt} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {startCloudSync} from './biometric-cloud-sync.mjs';
import {enrollmentProbe} from './biometric-enrollment-probe.mjs';

export function createReceiver({serial, databasePath,configPath=resolve('data/biometric/cloud-config.json'),cloudFetcher=fetch,cloudInterval=15000,probePath,allowDeviceCommands=true,admsTransport,devicePollDelay=30}) {
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||''))throw new Error('Set ADMS_DEVICE_SERIAL to the device serial number');
 mkdirSync(dirname(databasePath),{recursive:true});
 const db=new DatabaseSync(databasePath);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS punches(
 id INTEGER PRIMARY KEY, serial TEXT NOT NULL, pin TEXT NOT NULL,
 device_time TEXT NOT NULL, status TEXT NOT NULL, verify TEXT NOT NULL,
 workcode TEXT NOT NULL, received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(serial,pin,device_time,status,verify,workcode));`);
 const insert=db.prepare('INSERT OR IGNORE INTO punches(serial,pin,device_time,status,verify,workcode) VALUES(?,?,?,?,?,?)');
 const biometricInbox=biometricUploadInbox(db,{serial,keyPath:databasePath+'.biometric-key'});
 db.exec('CREATE TABLE IF NOT EXISTS device_capabilities(serial TEXT PRIMARY KEY,report TEXT NOT NULL)');
 let capabilities=null;try{const saved=db.prepare('SELECT report FROM device_capabilities WHERE serial=?').get(serial);if(saved)capabilities=JSON.parse(saved.report);}catch{}
 db.exec('CREATE TABLE IF NOT EXISTS reader_face_profiles(serial TEXT PRIMARY KEY,type INTEGER NOT NULL CHECK(type IN(2,9)))');
 let faceEnrollmentType=db.prepare('SELECT type FROM reader_face_profiles WHERE serial=?').get(serial)?.type??9;
 let lastContact=null,lastCommandPoll=null,lastUploadTable=null,lastHandshake=null;
 const infoProbe={id:randomInt(1800000000,1900000000),sent:false,returnCode:null};
 let operationalCommandSent=false;
 const cloud=startCloudSync(db,{serial,configPath,fetcher:cloudFetcher,interval:cloudInterval,deviceContact:()=>lastContact,deviceCapabilities:()=>capabilities,faceType:()=>faceEnrollmentType});
 const saveCapabilities=report=>{
  if(!report)return;
  const merged=mergeDeviceCapabilities(capabilities,report);
  if(JSON.stringify(merged)===JSON.stringify(capabilities))return;
  capabilities=merged;
  db.prepare('INSERT INTO device_capabilities(serial,report) VALUES(?,?) ON CONFLICT(serial) DO UPDATE SET report=excluded.report').run(serial,JSON.stringify(capabilities));
  void cloud.sync();
 };
 const lifecycle=startTemplateWorker({serial,configPath,fetcher:cloudFetcher,interval:admsTransport?5000:cloudInterval,...(admsTransport?{sdk:input=>admsTransport.invoke(input),cancelSdk:()=>admsTransport.cancel(),drain:true}:{})});
 const probe=probePath?enrollmentProbe(probePath,serial):null;
 const server=http.createServer(async(req,res)=>{
  const send=(status,text)=>{res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(text);};
  try {
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/discovery'){
    const peer=req.socket.remoteAddress,origin=req.headers.origin;
    if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer))return send(403,'Local access only');
    if(!['https://srtecbiometric.vercel.app','https://management-system-with-biometric.vercel.app','http://localhost:3000'].includes(origin))return send(403,'Unknown application');
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Vary','Origin');
    res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Private-Network','true');
    if(req.method==='OPTIONS')return send(204,'');
    if(req.method!=='GET')return send(405,'Unsupported request');
    if(!lastContact||Date.now()-Date.parse(lastContact)>120000)return send(409,JSON.stringify({error:'Waiting for device contact'}));
    return send(200,JSON.stringify({serial,lastContact}));
   }
   if(url.pathname==='/health'&&req.method==='GET'){
    const peer=req.socket.remoteAddress;
    if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer))return send(403,'Local access only');
    return send(200,JSON.stringify({mode:'local-receiver',cloudSync:cloud.status(),fingerprintLifecycle:lifecycle.status(),lastContact,punches:db.prepare('SELECT COUNT(*) AS count FROM punches').get().count,...(probe?{enrollmentProbe:probe.status()}:{})}));
   }
   const endpoint=url.pathname.replace(/\.aspx$/,'');
   if(!['/iclock/cdata','/iclock/getrequest','/iclock/devicecmd'].includes(endpoint))return send(404,'Not found');
   if(url.searchParams.get('SN')!==serial)return send(403,'Unknown device');
   lastContact=new Date().toISOString();
   const table=url.searchParams.get('table')||'';
   if(req.method==='GET'&&endpoint==='/iclock/getrequest'){
    lastCommandPoll=lastContact;
    saveCapabilities(parseCapabilityInfo(url.searchParams.get('INFO')));
   }
   if(req.method==='POST'&&endpoint==='/iclock/cdata')lastUploadTable=/^[A-Za-z0-9_]{0,24}$/.test(table)?table:'unknown';
   console.info('ADMS device contact',req.method,endpoint,{serial,table:/^[A-Za-z0-9_]{0,24}$/.test(table)?table:'unknown'});
   if(req.method==='GET'&&endpoint==='/iclock/cdata'){
    // No deletion commands or template requests. Never advance device stamps.
    lastHandshake={at:lastContact,faceDataEnabled:capabilities?.methods?.face===true,protocol:capabilities?.methods?.face===true?'2.4.1':null};
    return send(200,receiverOptions(serial,{capabilities,devicePollDelay}));
   }
   if(req.method==='GET'&&endpoint==='/iclock/getrequest'){
    if(admsTransport?.observing())return send(200,admsTransport.next()||'OK');
    if(!allowDeviceCommands)return send(200,'OK');
    const command=(await cloud.nextEnrollmentCommand())||cloud.nextNameCommand()||probe?.next();
    if(command){
     operationalCommandSent=true;
     const enrollment=/C:(\d+):(ENROLL_BIO|ENROLL_FP)\b/.exec(command);
     if(enrollment)console.info('ADMS enrollment command sent',{serial,id:Number(enrollment[1]),command:enrollment[2],...(enrollment[2]==='ENROLL_BIO'?{biometricType:Number(/\bTYPE=(2|9)\b/.exec(command)?.[1])}:{})});
     else if(/DATA UPDATE USERINFO/.test(command))console.info('ADMS user preparation sent',{serial,commandId:Number(/^C:(\d+):/.exec(command)?.[1])});
     return send(200,command);
    }
    // One read-only firmware INFO request per receiver startup when passive
    // capability reports are absent. Never interrupt an active transport job.
    if(!infoProbe.sent&&!operationalCommandSent&&typeof capabilities?.methods?.face!=='boolean'){
     infoProbe.sent=true;
     return send(200,`C:${infoProbe.id}:INFO\n`);
    }
    return send(200,'OK');
   }
   if(endpoint==='/iclock/devicecmd'&&['GET','POST'].includes(req.method)){
    let results=[url.searchParams];
    if(req.method==='POST'){
     let size=0;const chunks=[];
     for await(const chunk of req){size+=chunk.length;if(size>8192)return send(413,'Result too large');chunks.push(chunk);}
     const lines=Buffer.concat(chunks).toString('utf8').trim().split(/\r?\n/).filter(Boolean);
     const first=new URLSearchParams(lines[0]||'');
     if(infoProbe.sent&&Number(first.get('ID'))===infoProbe.id&&first.get('CMD')==='INFO'){
      if(!/^-?\d{1,10}$/.test(first.get('Return')||''))return send(400,'Invalid INFO result');
      infoProbe.returnCode=Number(first.get('Return'));
      if(infoProbe.returnCode===0)saveCapabilities(parseCapabilityOptions(lines.slice(1).join('\n')));
      return send(200,'OK');
     }
     results=lines.map(line=>new URLSearchParams(line));
    }
    if(!results.length||results.length>20||results.some(result=>!/^\d{1,10}$/.test(result.get('ID')||'')||! /^-?\d{1,10}$/.test(result.get('Return')||'')))return send(400,'Invalid command result');
    for(const result of results){
    const id=Number(result.get('ID')),code=Number(result.get('Return'));
    if(!Number.isInteger(id)||id<1||id>2147483647||Math.abs(code)>1000000000)return send(400,'Invalid command result');
    if(admsTransport?.acknowledge(id,code,result.get('CMD')))console.info('ADMS cloud command result',{id,code});
    else if(probe?.acknowledge(id,code,result.get('CMD')))console.info('ADMS enrollment probe result',{id,code});
    else if(cloud.acknowledgeEnrollmentCommand(id,code,result.get('CMD'))){console.info('ADMS remote enrollment result',{serial,id,code,command:result.get('CMD')});void cloud.sync();}
    else if(cloud.acknowledgeNameCommand(id,code)){console.info('ADMS name update acknowledged',{id,code});void cloud.sync();}
    else if(admsTransport)console.info('ADMS unrecognized command result',{id,code,command:/^[A-Z_ ]{1,32}$/.test(result.get('CMD')||'')?result.get('CMD'):'UNKNOWN'});
    }
    return send(200,'OK');
   }
   if(req.method!=='POST'||endpoint!=='/iclock/cdata')return send(405,'Unsupported request');
   if(table==='BIODATA'){
    let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>1024*1024)return send(413,'Upload too large');chunks.push(chunk);}
    const payload=Buffer.concat(chunks);try{const saved=biometricInbox.store(payload);if(!saved.duplicate)cloud.observeBiometricUpload(biometricUploadEvidence(payload));console.info('ADMS biometric upload stored',{serial,records:saved.records,duplicate:saved.duplicate});return send(200,`OK: ${saved.records}`);}finally{payload.fill(0);}
   }
   if(['options','OPTIONS'].includes(table)){
    let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>65536)return send(413,'Options too large');chunks.push(chunk);}
    const report=parseCapabilityOptions(Buffer.concat(chunks).toString('utf8'));
    saveCapabilities(report);
    return send(200,'OK');
   }
   if(table==='OPERLOG'||(probe?.expectsUserInfo()||admsTransport?.observing())&&['USERINFO','USER','FINGERTMP','FP'].includes(table)){
    // Firmware queues user/enrollment operations ahead of attendance. Drain and
    // acknowledge these notifications without retaining names or templates.
    const observeUserInfo=probe?.expectsUserInfo()||admsTransport?.observing();
    const observe=line=>{const decoded=Buffer.from(line,'latin1').toString('utf8');probe?.observe(decoded);admsTransport?.observe(decoded,table);};
    let size=0,records=0,hasData=false,line='',overflow=false;
    for await(const chunk of req){
     size+=chunk.length;if(size>1024*1024)return send(413,'Upload too large');
     for(const byte of chunk){if(byte===10){if(hasData)records++;hasData=false;if(line&&!overflow)observe(line);line='';overflow=false;}else if(byte!==13){hasData=true;if(observeUserInfo&&!overflow){if(line.length<70000)line+=String.fromCharCode(byte);else{line='';overflow=true;}}}}
     if(records>10000)return send(413,'Too many records');
    }
    if(hasData)records++;
    if(line&&!overflow)observe(line);
    if(records>10000)return send(413,'Too many records');
    console.info('ADMS operation notifications acknowledged',{records});
    return send(200,`OK: ${records}`);
   }
   if(url.searchParams.get('table')!=='ATTLOG')return send(422,'Only attendance logs are supported');
   let size=0;const chunks=[];
   for await(const chunk of req){size+=chunk.length;if(size>1024*1024){send(413,'Upload too large');return;}chunks.push(chunk);}
   const lines=Buffer.concat(chunks).toString('utf8').split(/\r?\n/).filter(line=>line.trim());
   if(lines.length>10000)return send(413,'Too many records');
   const rows=lines.map(line=>{
    const fields=line.split('\t');
    if(fields.length<4||fields.length>16||!/^[A-Za-z0-9_-]{1,64}$/.test(fields[0])||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(fields[1])||fields.slice(2).some(value=>!/^\d{0,10}$/.test(value)))throw new Error('Invalid attendance record');
    const date=new Date(fields[1].replace(' ','T')+'Z');
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,19).replace('T',' ')!==fields[1])throw new Error('Invalid device time');
    return [serial,...fields.slice(0,4),fields[4]||''];
   });
   db.exec('BEGIN IMMEDIATE');
   try {for(const row of rows)insert.run(...row);db.exec('COMMIT');}
   catch(error){db.exec('ROLLBACK');throw error;}
   console.info('ADMS attendance stored locally',{records:rows.length});
   void cloud.sync();
   return send(200,`OK: ${rows.length}`);
  } catch(error){console.error('ADMS request failed',error instanceof Error?error.message:'Unknown error');if(!res.headersSent)send(503,'Not stored; retry later');else res.end();}
 });
 server.deviceCapabilities=()=>capabilities;
 server.capabilityInspection=()=>({serial,lastContact,capabilities,lastHandshake,faceEnrollmentType,infoRequested:infoProbe.sent,infoReturnCode:infoProbe.returnCode,recentEnrollments:cloud.enrollmentStatus()});
 server.setFaceEnrollmentType=type=>{
  if(![2,9].includes(type))throw Error('INVALID_FACE_TYPE');
  if(capabilities?.methods?.face!==true)throw Error('FACE_SUPPORT_NOT_REPORTED');
  db.prepare('INSERT INTO reader_face_profiles(serial,type) VALUES(?,?) ON CONFLICT(serial) DO UPDATE SET type=excluded.type').run(serial,type);
  faceEnrollmentType=type;
  return {serial,faceEnrollmentType,appliesToNewRequests:true};
 };
 server.receiverStatus=()=>({cloudSync:cloud.status(),fingerprintLifecycle:lifecycle.status(),biometricInbox:biometricInbox.status(),lastContact,lastCommandPoll,lastUploadTable,commandsEnabled:allowDeviceCommands,transportBusy:!!admsTransport?.observing(),punches:db.prepare('SELECT COUNT(*) AS count FROM punches').get().count});
 server.wakeRestoration=()=>{void cloud.sync();void lifecycle.sync();};
 server.cancelDeviceWork=()=>admsTransport?.cancel();
 server.setMemberValidity=(pin,from,to)=>{if(!allowDeviceCommands||!admsTransport)throw Error('DEVICE_COMMANDS_UNAVAILABLE');return admsTransport.invoke({serial,pin,from,to,action:'set-member-validity'});};
 server.inspectUser=pin=>{if(!allowDeviceCommands||!admsTransport)throw Error('DEVICE_COMMANDS_UNAVAILABLE');return admsTransport.invoke({serial,pin,action:'inspect-access'});};
 server.on('close',()=>{admsTransport?.stop();cloud.stop();lifecycle.stop();db.close();});
 return server;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const port=Number(process.env.ADMS_PORT||8081);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid ADMS_PORT');
 const server=createReceiverHub({primarySerial:process.env.ADMS_DEVICE_SERIAL,primaryDatabasePath:resolve(process.env.ADMS_DATABASE_PATH||'data/biometric/attendance.sqlite'),createDeviceReceiver:createReceiver,probePath:process.env.ADMS_ENROLLMENT_PROBE_FILE});
 server.listen(port,process.env.ADMS_HOST||'0.0.0.0',()=>console.info(`ADMS receiver listening on ${port}; cloud sync uses data/biometric/cloud-config.json when present`));
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close());
}
