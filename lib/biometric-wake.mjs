import WebSocket from 'ws';
export function notifyBiometricWorker({url=process.env.BIOMETRIC_WAKE_URL,token=process.env.BIOMETRIC_WAKE_TOKEN,timeout=3000,release}={}){
 let target;try{target=new URL(url);}catch{return Promise.resolve({notified:false});}
 if(target.protocol!=='wss:'||target.username||target.password||target.search||target.hash||target.pathname!=='/restoration-wake'||!/^[a-f0-9]{64}$/.test(token||''))return Promise.resolve({notified:false});
 if(release){if(!/^[A-Za-z0-9_-]{1,64}$/.test(release.serial||'')||!/^[a-f0-9]{64}$/.test(release.tokenHash||''))return Promise.resolve({notified:false});target.pathname='/device-release';}
 return new Promise(resolve=>{
  let complete=false,client;
  const timer=setTimeout(()=>finish(false),timeout);
  function finish(notified){if(complete)return;complete=true;clearTimeout(timer);if(client?.readyState===WebSocket.OPEN)client.close();else client?.terminate();resolve({notified});}
  try{
   client=new WebSocket(target,{headers:{Authorization:'Bearer '+token},handshakeTimeout:timeout,perMessageDeflate:false,maxPayload:256});
   client.on('error',()=>finish(false));client.on('close',()=>finish(false));
   client.on('open',()=>client.send(release?JSON.stringify({type:'release',serial:release.serial,tokenHash:release.tokenHash}):'{"type":"wake"}',error=>{if(error)finish(false);}));
   client.on('message',data=>{try{finish(JSON.parse(data.toString()).accepted===true);}catch{finish(false);}});
  }catch{finish(false);}
 });
}
