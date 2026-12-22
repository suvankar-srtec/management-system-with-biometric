import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import WebSocket from 'ws';
import {attachRestorationWake} from '../scripts/biometric-wake-socket.mjs';
import {notifyBiometricWorker} from '../lib/biometric-wake.mjs';
test('only authenticated metadata-only WebSocket messages wake restoration',async()=>{
 const server=http.createServer(),token='a'.repeat(64);let count=0;attachRestorationWake(server,{token,wake:()=>count++});
 server.listen(0,'127.0.0.1');await once(server,'listening');const url='ws://127.0.0.1:'+server.address().port+'/restoration-wake';
 try{
  const bad=new WebSocket(url,{headers:{Authorization:'Bearer '+'b'.repeat(64)}});await once(bad,'error');assert.equal(count,0);
  const good=new WebSocket(url,{headers:{Authorization:'Bearer '+token}});await once(good,'open');good.send('{"type":"wake"}');const [message]=await once(good,'message');assert.deepEqual(JSON.parse(message),{accepted:true});assert.equal(count,1);await once(good,'close');
  const extra=new WebSocket(url,{headers:{Authorization:'Bearer '+token}});await once(extra,'open');extra.send('{"type":"wake","pin":"PRIVATE"}');await once(extra,'close');assert.equal(count,1);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('missing or insecure notification settings fail safely to normal polling',async()=>{
 assert.deepEqual(await notifyBiometricWorker({url:'ws://untrusted.test/restoration-wake',token:'a'.repeat(64)}),{notified:false});
 assert.deepEqual(await notifyBiometricWorker({url:undefined,token:undefined}),{notified:false});
});
