import {timingSafeEqual} from 'node:crypto';
import {WebSocketServer} from 'ws';
import {isIP} from 'node:net';
import {normalizeDeviceName} from '../lib/device-name.mjs';
export function attachRestorationWake(server,{token,wake,discover=()=>[],release=()=>{},status=()=>null,rename=()=>false}){
 if(!/^[a-f0-9]{64}$/.test(token||''))return;
 const expected=Buffer.from(token,'hex'),wss=new WebSocketServer({noServer:true,maxPayload:1024,perMessageDeflate:false});
 let lastWake=0;
 server.on('upgrade',(request,socket,head)=>{
  const supplied=request.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  socket.on('error',()=>{});
  if(!['/restoration-wake','/device-discovery','/device-release','/receiver-status'].includes(request.url)||request.headers.origin||!supplied||!timingSafeEqual(expected,Buffer.from(supplied,'hex'))||wss.clients.size>=16){socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return;}
  wss.handleUpgrade(request,socket,head,client=>wss.emit('connection',client,request));
 });
 wss.on('connection',(client,request)=>{
  const deadline=setTimeout(()=>client.terminate(),5000);deadline.unref();
  let used=false;client.on('error',()=>{});client.on('close',()=>clearTimeout(deadline));
  client.on('message',(data,binary)=>{
   if(used||binary){client.close(1008);return;}used=true;
   let value;try{value=JSON.parse(data.toString());}catch{client.close(1008);return;}
   if(request.url==='/receiver-status'){
    if(value.type!=='status'||Object.keys(value).length!==2||!/^[A-Za-z0-9_-]{1,64}$/.test(value.serial||'')){client.close(1008);return;}
    const current=status(value.serial),pick=(source,keys)=>source?Object.fromEntries(keys.filter(key=>Object.hasOwn(source,key)).map(key=>[key,source[key]])):null;
    const report=current?{...pick(current,['lastContact','lastCommandPoll','lastUploadTable','commandsEnabled','transportBusy']),cloudSync:pick(current.cloudSync,['configured','lastSync','lastError','pending']),fingerprintLifecycle:pick(current.fingerprintLifecycle,['configured','busy','lastRun','lastError']),biometricInbox:pick(current.biometricInbox,['uploads','bytes'])}:null;
    client.send(JSON.stringify({status:report}),()=>client.close(1000));return;
   }
   if(request.url==='/device-release'){
    if(value.type!=='release'||Object.keys(value).length!==3||!/^[A-Za-z0-9_-]{1,64}$/.test(value.serial||'')||!/^[a-f0-9]{64}$/.test(value.tokenHash||'')){client.close(1008);return;}
    release({serial:value.serial,tokenHash:value.tokenHash});client.send('{"accepted":true}',()=>client.close(1000));return;
   }
   if(request.url==='/device-discovery'){
    if(value.type==='rename'){
     if(Object.keys(value).length!==3||!/^[A-Za-z0-9_-]{1,64}$/.test(value.serial||'')||!normalizeDeviceName(value.name)){client.close(1008);return;}
     try{const saved=rename(value.serial,normalizeDeviceName(value.name));client.send(JSON.stringify({saved:!!saved}),()=>client.close(1000));}catch{client.close(1011);}return;
    }
    if(value.type!=='discover'||Object.keys(value).length!==1){client.close(1008);return;}
    const devices=discover().slice(0,1024).map(({serial,lastContact,address,name,deviceIp})=>({serial,lastContact,...(typeof deviceIp==='string'&&isIP(deviceIp)?{deviceIp}:{}),...(typeof address==='string'&&isIP(address)?{address}:{}),...(normalizeDeviceName(name)?{name:normalizeDeviceName(name)}:{})}));
    client.send(JSON.stringify({devices}),()=>client.close(1000));return;
   }
   if(value.type!=='wake'||Object.keys(value).length!==1){client.close(1008);return;}
   if(Date.now()-lastWake>=100){lastWake=Date.now();wake();}
   client.send('{"accepted":true}',()=>client.close(1000));
  });
 });
 server.on('close',()=>{for(const client of wss.clients)client.terminate();wss.close();});
}
