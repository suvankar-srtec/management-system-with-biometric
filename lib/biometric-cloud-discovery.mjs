import WebSocket from 'ws';
import {isIP} from 'node:net';
export async function discoverCloudDevices({url=process.env.BIOMETRIC_WAKE_URL,token=process.env.BIOMETRIC_WAKE_TOKEN,timeout=5000}={}){
 let target;try{target=new URL(url);}catch{throw Error('Cloud device detection is not configured');}
 if(target.protocol!=='wss:'||target.username||target.password||target.search||target.hash||target.pathname!=='/restoration-wake'||!/^[a-f0-9]{64}$/.test(token||''))throw Error('Cloud device detection is not configured');
 target.pathname='/device-discovery';
 return new Promise((resolve,reject)=>{
  let client,finished=false;
  const timer=setTimeout(()=>finish(Error('Cloud receiver unavailable. Please retry.')),timeout);
  function finish(error,devices){if(finished)return;finished=true;clearTimeout(timer);if(client?.readyState===WebSocket.OPEN)client.close();else client?.terminate();if(error)reject(error);else resolve(devices);}
  try{
   client=new WebSocket(target,{headers:{Authorization:'Bearer '+token},handshakeTimeout:timeout,perMessageDeflate:false,maxPayload:524288});
   client.on('error',()=>finish(Error('Cloud receiver unavailable. Please retry.')));
   client.on('close',()=>finish(Error('Cloud receiver unavailable. Please retry.')));
   client.on('open',()=>client.send('{"type":"discover"}',error=>{if(error)finish(Error('Cloud receiver unavailable. Please retry.'));}));
   client.on('message',data=>{try{const body=JSON.parse(data.toString());if(!Array.isArray(body.devices)||body.devices.length>1024)throw Error();const devices=body.devices.map(({serial,lastContact,address})=>{if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||'')||!Number.isFinite(Date.parse(lastContact))||address!==undefined&&(typeof address!=='string'||!isIP(address)))throw Error();return {serial,lastContact,...(address?{address}:{})};});finish(null,devices);}catch{finish(Error('Invalid cloud device response'));}});
  }catch{finish(Error('Cloud receiver unavailable. Please retry.'));}
 });
}
