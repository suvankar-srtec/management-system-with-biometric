import test from 'node:test';
import assert from 'node:assert/strict';
import {sealReceiverConfig,openReceiverConfig,receiverTokenHash} from '../lib/biometric-receiver-config.mjs';
import {receiverRegistryApi} from '../lib/biometric-receiver-registry-api.js';
import {startReceiverRegistry} from '../scripts/biometric-receiver-registry.mjs';
import {readerConnectionStatus} from '../lib/biometric-connection-status.mjs';
process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);
const token='b'.repeat(64),serial='TEST',hash=receiverTokenHash(token);
const row=()=>({id:1,serial,token_hash:hash,receiver_config_ciphertext:sealReceiverConfig(serial,token)});
const request=(method='GET',body,headers={Authorization:'Bearer '+token})=>new Request('https://srtecbiometric.vercel.app/api/biometric-receiver-registry',{method,headers,...(body?{body:JSON.stringify(body)}:{})});
const idle=async registry=>{for(let i=0;i<100;i++){await new Promise(resolve=>setTimeout(resolve,5));if(!registry.status().busy)return;}throw Error('Registry did not settle');};
test('encrypted connection is bound to its serial and current token hash',()=>{
 const value=row();assert.ok(!value.receiver_config_ciphertext.includes(token));assert.equal(openReceiverConfig(value).token,token);
 assert.throws(()=>openReceiverConfig({...value,serial:'OTHER'}));assert.throws(()=>openReceiverConfig({...value,token_hash:'c'.repeat(64)}));
});
test('registry rejects browser and unauthenticated requests before reading keys',async()=>{
 const sql=()=>{throw Error('Must not query');};
 for(const headers of [{},{Cookie:'session=example'},{Authorization:'Bearer '+token,Origin:'https://srtecbiometric.vercel.app'}])assert.equal((await receiverRegistryApi(request('GET',null,headers),sql,{token})).status,401);
});
test('registry exports only active encrypted connections and guards acknowledgements against stale assignments',async()=>{
 const value=row();let query;
 const sql=async(parts)=>{query=parts.join('?');return [value];};
 const response=await receiverRegistryApi(request(),sql,{token});assert.equal(response.status,200);assert.match(query,/released_at IS NULL/);assert.equal((await response.json()).devices[0].config.token,token);
 const ack=await receiverRegistryApi(request('POST',{registered:[{id:1,tokenHash:hash}]}),async(parts)=>{query=parts.join('?');return [];},{token});assert.equal((await ack.json()).registered,0);assert.match(query,/d.token_hash=ack/);assert.match(query,/d.released_at IS NULL/);
 assert.equal((await receiverRegistryApi(request(),async()=>[{...value,receiver_config_ciphertext:null}],{token})).status,503);
 assert.equal((await receiverRegistryApi(request('POST',{registered:[{id:-1,tokenHash:hash}]}),sql,{token})).status,400);
});
test('registry retries failed acknowledgements without reinstalling; invalid snapshots never remove readers',async()=>{
 let installs=0,removes=0,ackFails=true,invalid=false,registered=false;
 const config={serial,token,url:'https://srtecbiometric.vercel.app/api/biometric-sync'};
 const registry=startReceiverRegistry({origin:'https://srtecbiometric.vercel.app',token,interval:999999,install:async value=>{assert.equal(value.allocationId,1);installs++;},remove:async()=>{removes++;},list:()=>['TEST','OLD'],fetcher:async(url,options)=>{
  if(options.method==='POST'){if(ackFails)return new Response('',{status:503});registered=true;return Response.json({registered:1});}
  return Response.json({devices:[{id:1,tokenHash:hash,registered,config:{...config,...(invalid?{url:'https://other.test/api/biometric-sync'}:{})}}]});
 }});
 try{await idle(registry);assert.equal(installs,1);assert.equal(registry.status().lastError,'REGISTRY_UNAVAILABLE');ackFails=false;await registry.sync();assert.equal(installs,1);assert.equal(registry.status().lastError,null);const before=removes;invalid=true;await registry.sync();assert.equal(removes,before);assert.equal(registry.status().lastError,'INVALID_REGISTRY_RESPONSE');}finally{registry.stop();}
});
test('registration alone does not imply a connected physical device',()=>{
 const base={token_hash:hash,receiver_registered_hash:hash,enabled:true};assert.equal(readerConnectionStatus(base),'Waiting for device');assert.equal(readerConnectionStatus({...base,device_contact_at:new Date().toISOString()}),'Connected');assert.equal(readerConnectionStatus({...base,device_contact_at:new Date(Date.now()-180000).toISOString()}),'Waiting for device');assert.equal(readerConnectionStatus({...base,receiver_registered_hash:null}),'Configuring cloud');assert.equal(readerConnectionStatus({...base,enabled:false}),'Cloud ready');
});
