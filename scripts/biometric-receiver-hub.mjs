import http from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {createDeviceInventory} from './biometric-device-inventory.mjs';
const serialPattern=/^[A-Za-z0-9_-]{1,64}$/;
const local=peer=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer);
const origins=new Set(['https://srtecbiometric.vercel.app','https://management-system-with-biometric.vercel.app','http://localhost:3000']);
export function createReceiverHub({primarySerial,primaryDatabasePath,databasePathFor,configDirectory=resolve('data/biometric'),createDeviceReceiver,cloudInterval=15000,cloudFetcher,probePath,allowEmpty=false}){
 if((primarySerial||!allowEmpty)&&!serialPattern.test(primarySerial||''))throw Error('Set ADMS_DEVICE_SERIAL');
 const receivers=new Map(),inventory=createDeviceInventory(resolve(configDirectory,'device-inventory.json'));
 function add(serial,configPath,databasePath){
  if(receivers.has(serial))return;
  receivers.set(serial,createDeviceReceiver({serial,configPath,databasePath:databasePathFor?databasePathFor(serial):databasePath,cloudInterval,cloudFetcher,...(serial===primarySerial?{probePath}:{})}));
 }
 if(primarySerial)add(primarySerial,resolve(configDirectory,'cloud-config.json'),primaryDatabasePath);
 function reload(){
  let files;try{files=readdirSync(configDirectory);}catch{return;}
  for(const file of files){
   const match=/^cloud-config-([A-Za-z0-9_-]{1,64})\.json$/.exec(file);if(!match||receivers.has(match[1]))continue;
   try{
    const configPath=resolve(configDirectory,file),config=JSON.parse(readFileSync(configPath,'utf8')),url=new URL(config.url);
    if(config.serial!==match[1]||url.protocol!=='https:'||url.username||url.password||url.pathname!=='/api/biometric-sync'||url.search||url.hash||!/^[a-f0-9]{64}$/.test(config.token||''))continue;
    add(config.serial,configPath,resolve(configDirectory,'attendance-'+config.serial+'.sqlite'));
   }catch{ /* An incomplete connection file cannot interrupt another device. */ }
  }
 }
 reload();const timer=setInterval(reload,cloudInterval);timer.unref();
 const contacts=()=>inventory.list().map(row=>({...row,configured:receivers.has(row.serial)}));
 const server=http.createServer((req,res)=>{
  const send=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/discovery'){
   if(!local(req.socket.remoteAddress))return send(403,{error:'Local access only'});
   if(!origins.has(req.headers.origin))return send(403,{error:'Unknown application'});
   res.setHeader('Access-Control-Allow-Origin',req.headers.origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS');res.setHeader('Access-Control-Allow-Private-Network','true');
   if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
   if(req.method!=='GET')return send(405,{error:'Unsupported request'});
   const devices=contacts();if(!devices.length)return send(409,{error:'Waiting for device contact',devices:[]});
   return send(200,{...(devices.length===1?{serial:devices[0].serial,lastContact:devices[0].lastContact}:{}),devices});
  }
  if(url.pathname==='/member-validity'){
   if(!local(req.socket.remoteAddress)||req.headers.origin)return send(403,{error:'Local terminal access only'});
   if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(405,{error:'JSON POST required'});
   let size=0,body='';req.on('error',()=>{});req.on('data',chunk=>{size+=chunk.length;if(size<=1024)body+=chunk;});req.on('end',()=>{
    if(size>1024)return send(413,{error:'Request too large'});let value;try{value=JSON.parse(body);}catch{return send(400,{error:'Invalid JSON'});}
    if(!serialPattern.test(value.serial||'')||!/^ME-[A-Za-z0-9_-]{1,60}$/.test(value.pin||'')||typeof value.from!=='string'||typeof value.to!=='string'||Object.keys(value).some(key=>!['serial','pin','from','to'].includes(key)))return send(400,{error:'Invalid member validity request'});
    const receiver=receivers.get(value.serial);if(!receiver?.setMemberValidity)return send(404,{error:'Configured reader not found'});
    Promise.resolve().then(()=>receiver.setMemberValidity(value.pin,value.from,value.to)).then(result=>send(200,result)).catch(error=>send(409,{error:'Member validity update not confirmed',code:['INVALID_MEMBER_VALIDITY','DEVICE_MEMBER_NOT_FOUND','ADMS_COMMAND_REJECTED','ADMS_DEVICE_TIMEOUT','ADMS_TRANSPORT_BUSY'].includes(error.message)?error.message:'DEVICE_VALIDITY_FAILED'}));
   });return;
  }
  if(url.pathname==='/face-enrollment-profile'){
   if(!local(req.socket.remoteAddress)||req.headers.origin)return send(403,{error:'Local terminal access only'});
   if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(405,{error:'JSON POST required'});
   const serial=url.searchParams.get('SN');
   if(!serialPattern.test(serial||''))return send(400,{error:'Invalid device serial'});
   const receiver=receivers.get(serial);
   if(!receiver?.setFaceEnrollmentType)return send(404,{error:'Configured reader not found'});
   let size=0,body='';req.on('error',()=>{});
   req.on('data',chunk=>{size+=chunk.length;if(size<=256)body+=chunk;});
   req.on('end',()=>{
    if(size>256)return send(413,{error:'Request too large'});
    let value;try{value=JSON.parse(body);}catch{return send(400,{error:'Invalid JSON'});}
    if(!value||typeof value!=='object'||Object.keys(value).length!==1||![2,9].includes(value.type))return send(400,{error:'Select Face type 2 or 9'});
    try{return send(200,receiver.setFaceEnrollmentType(value.type));}catch{return send(409,{error:'This reader has not reported Face support'});}
   });return;
  }
  if(url.pathname==='/inspect-capabilities'){
   if(!local(req.socket.remoteAddress)||req.headers.origin)return send(403,{error:'Local terminal access only'});
   if(req.method!=='GET')return send(405,{error:'Unsupported request'});
   const serial=url.searchParams.get('SN');
   if(!serialPattern.test(serial||''))return send(400,{error:'Invalid device serial'});
   const receiver=receivers.get(serial);
   if(!receiver?.capabilityInspection)return send(404,{error:'Configured reader not found'});
   return send(200,{readOnly:true,...receiver.capabilityInspection()});
  }
  if(url.pathname==='/inspect-user'){
   if(!local(req.socket.remoteAddress)||req.headers.origin)return send(403,{error:'Local terminal access only'});
   if(req.method!=='GET')return send(405,{error:'Unsupported request'});
   const serial=url.searchParams.get('SN'),pin=url.searchParams.get('PIN');
   if(!serialPattern.test(serial||'')||!serialPattern.test(pin||''))return send(400,{error:'Invalid device or user ID'});
   const receiver=receivers.get(serial);if(!receiver?.inspectUser)return send(404,{error:'Configured reader not found'});
   Promise.resolve().then(()=>receiver.inspectUser(pin)).then(result=>send(200,result)).catch(error=>send(409,{error:'Reader access query failed',code:['ADMS_COMMAND_REJECTED','ADMS_DEVICE_TIMEOUT','ADMS_TRANSPORT_BUSY','DEVICE_COMMANDS_UNAVAILABLE'].includes(error.message)?error.message:'DEVICE_QUERY_FAILED'}));return;
  }
  if(url.pathname==='/health'){
   if(!local(req.socket.remoteAddress))return send(403,{error:'Local access only'});
   if(req.method!=='GET')return send(405,{error:'Unsupported request'});
   return send(200,{...(receivers.get(primarySerial)||receivers.values().next().value)?.receiverStatus(),mode:'multi-device-receiver',devices:[...receivers].map(([serial,receiver])=>({serial,...receiver.receiverStatus()})),detectedDevices:contacts()});
  }
  const endpoint=url.pathname.replace(/\.aspx$/,'');
  if(!['/iclock/cdata','/iclock/getrequest','/iclock/devicecmd'].includes(endpoint)||!['GET','POST'].includes(req.method))return send(404,{error:'Not found'});
  const serial=url.searchParams.get('SN');if(!serialPattern.test(serial||''))return send(400,{error:'Invalid device serial'});
  try{if(!inventory.remember(serial,req.socket.remoteAddress?.replace(/^::ffff:/,''),url.searchParams.get('IPAddress')||url.searchParams.get('DeviceIP')))return send(503,{error:'Device inventory capacity reached'});}catch{return send(503,{error:'Device inventory could not be stored; retry later'});}
  const receiver=receivers.get(serial);
  if(!receiver){
   req.resume();
   // Unassigned readers may keep a short heartbeat, but no records are acknowledged
   // and no enrollment, restoration or other device commands are issued.
   if(req.method==='GET'&&['/iclock/cdata','/iclock/getrequest'].includes(endpoint)){
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    return res.end(endpoint==='/iclock/getrequest'?'OK':`GET OPTION FROM: ${serial}\nErrorDelay=3\nDelay=3\nTransInterval=1\nTransTables=ATTLOG\nRealtime=1\nEncrypt=0\n`);
   }
   return send(503,{error:'Device detected; register its private receiver connection file before syncing'});
  }
  receiver.emit('request',req,res);
 });
 server.on('close',()=>{clearInterval(timer);try{inventory.save();}catch{console.error('Device inventory could not be saved');}for(const receiver of receivers.values())receiver.emit('close');});
 server.wakeRestorations=()=>{for(const receiver of receivers.values())receiver.wakeRestoration?.();};
 server.detectedDevices=()=>contacts().map(({serial,lastContact,address,name})=>({serial,lastContact,address,...(name?{name}:{})}));
 server.renameDetectedDevice=(serial,name)=>inventory.rename(serial,name);
 server.cancelDeviceWork=serial=>receivers.get(serial)?.cancelDeviceWork?.();
 server.hasDevice=serial=>receivers.has(serial);
 server.deviceStatus=serial=>receivers.get(serial)?.receiverStatus()||null;
 server.removeDevice=serial=>{const receiver=receivers.get(serial);if(receiver){receivers.delete(serial);receiver.emit('close');}};
 server.configureDevice=(serial,configPath,databasePath)=>{if(!serialPattern.test(serial))throw Error('Invalid device serial');server.removeDevice(serial);add(serial,configPath,databasePath);};
 return server;
}
