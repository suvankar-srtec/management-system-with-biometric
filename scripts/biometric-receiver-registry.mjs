import {createHash} from 'node:crypto';
export function startReceiverRegistry({origin,token,fetcher=fetch,install,remove,list,interval=30000}){
 if(!/^[a-f0-9]{64}$/.test(token||''))return {sync:async()=>{},stop(){},status:()=>({configured:false})};
 const url=new URL('/api/biometric-receiver-registry',origin);
 if(url.protocol!=='https:'||url.username||url.password)throw Error('INVALID_REGISTRY_ORIGIN');
 const installed=new Map();let busy=false,rerun=false,stopped=false,lastError=null,lastSync=null;
 const send=async body=>{const response=await fetcher(url,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});if(!response.ok)throw Error('REGISTRY_UNAVAILABLE');return response.json();};
 async function sync(){
  if(stopped)return;if(busy){rerun=true;return;}busy=true;
  try{
   const result=await send();if(stopped)return;
   if(!Array.isArray(result.devices)||result.devices.length>100)throw Error('INVALID_REGISTRY_RESPONSE');
   const serials=new Set(),ids=new Set();
   for(const row of result.devices){if(!Number.isSafeInteger(row.id)||row.id<1||ids.has(row.id)||!/^[A-Za-z0-9_-]{1,64}$/.test(row.config?.serial||'')||serials.has(row.config.serial)||!/^[a-f0-9]{64}$/.test(row.config.token||'')||createHash('sha256').update(row.config.token).digest('hex')!==row.tokenHash)throw Error('INVALID_REGISTRY_RESPONSE');const target=new URL(row.config.url);if(target.origin!==url.origin||target.pathname!=='/api/biometric-sync'||target.username||target.password||target.search||target.hash)throw Error('INVALID_REGISTRY_RESPONSE');serials.add(row.config.serial);ids.add(row.id);}
   const acknowledgements=[];
   for(const row of result.devices){if(stopped)return;const allocation=row.id+':'+row.tokenHash,changed=installed.get(row.config.serial)!==allocation;if(changed){await install({...row.config,allocationId:row.id});installed.set(row.config.serial,allocation);}if(changed||!row.registered)acknowledgements.push({id:row.id,tokenHash:row.tokenHash});}
   for(const serial of list())if(!serials.has(serial)){if(stopped)return;await remove(serial);installed.delete(serial);}
   if(stopped)return;
   if(acknowledgements.length){const ack=await send({registered:acknowledgements});if(ack.registered!==acknowledgements.length)throw Error('REGISTRY_ACK_NOT_CONFIRMED');}
   lastError=null;lastSync=new Date().toISOString();
  }catch(error){lastError=['INVALID_REGISTRY_RESPONSE','REGISTRY_ACK_NOT_CONFIRMED'].includes(error.message)?error.message:'REGISTRY_UNAVAILABLE';}
  finally{busy=false;if(rerun&&!stopped){rerun=false;queueMicrotask(()=>void sync());}}
 }
 const timer=setInterval(()=>void sync(),interval);timer.unref();queueMicrotask(()=>void sync());
 return {sync,stop(){stopped=true;clearInterval(timer);},status:()=>({configured:true,busy,lastError,lastSync})};
}
