import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import WebSocket from 'ws';
import {attachRestorationWake} from '../scripts/biometric-wake-socket.mjs';
import {notifyBiometricWorker} from '../lib/biometric-wake.mjs';

test('authenticated receiver diagnostics are read-only and strip private fields',async()=>{
 const server=http.createServer(),token='a'.repeat(64);let wakes=0;
 attachRestorationWake(server,{token,wake:()=>wakes++,status:serial=>{assert.equal(serial,'TEST');return {lastCommandPoll:null,lastUploadTable:'BIODATA',commandsEnabled:true,token:'PRIVATE',snapshot:'PRIVATE',cloudSync:{configured:true,lastError:null,pending:0,token:'PRIVATE'}};}});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const client=new WebSocket('ws://127.0.0.1:'+server.address().port+'/receiver-status',{headers:{Authorization:'Bearer '+token}});await once(client,'open');client.send(JSON.stringify({type:'status',serial:'TEST'}));const [message]=await once(client,'message');assert.equal(message.toString().includes('PRIVATE'),false);assert.equal(JSON.parse(message).status.lastUploadTable,'BIODATA');assert.equal(wakes,0);await once(client,'close');}finally{await new Promise(resolve=>server.close(resolve));}
});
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

test('authenticated cloud discovery returns contact metadata without triggering device operations',async()=>{
 const server=http.createServer(),token='a'.repeat(64);let wakes=0;attachRestorationWake(server,{token,wake:()=>wakes++,discover:()=>[{serial:'UNASSIGNED',lastContact:'2026-12-22T10:00:00Z',token:'PRIVATE',address:'PRIVATE'}]});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const client=new WebSocket('ws://127.0.0.1:'+server.address().port+'/device-discovery',{headers:{Authorization:'Bearer '+token}});await once(client,'open');client.send('{"type":"discover"}');const [message]=await once(client,'message');assert.deepEqual(JSON.parse(message),{devices:[{serial:'UNASSIGNED',lastContact:'2026-12-22T10:00:00Z'}]});assert.equal(wakes,0);await once(client,'close');}finally{await new Promise(resolve=>server.close(resolve));}
});

test('authenticated discovery includes only a valid detected IP alongside serial and contact time',async()=>{
 const server=http.createServer(),token='a'.repeat(64);attachRestorationWake(server,{token,wake:()=>{},discover:()=>[{serial:'READER',lastContact:'2026-12-29T10:00:00Z',address:'192.0.2.10',token:'PRIVATE',snapshot:'PRIVATE'}]});server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const client=new WebSocket('ws://127.0.0.1:'+server.address().port+'/device-discovery',{headers:{Authorization:'Bearer '+token}});await once(client,'open');client.send('{"type":"discover"}');const [message]=await once(client,'message');assert.deepEqual(JSON.parse(message),{devices:[{serial:'READER',lastContact:'2026-12-29T10:00:00Z',address:'192.0.2.10'}]});assert.equal(message.toString().includes('PRIVATE'),false);await once(client,'close');}finally{await new Promise(resolve=>server.close(resolve));}
});

test('authenticated release signals identify an allocation and cannot act as a generic wake',async()=>{
 const server=http.createServer(),token='a'.repeat(64),signals=[];let wakes=0;attachRestorationWake(server,{token,wake:()=>wakes++,release:value=>signals.push(value)});server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const client=new WebSocket('ws://127.0.0.1:'+server.address().port+'/device-release',{headers:{Authorization:'Bearer '+token}});await once(client,'open');client.send(JSON.stringify({type:'release',serial:'TEST',tokenHash:'b'.repeat(64)}));const [message]=await once(client,'message');assert.deepEqual(JSON.parse(message),{accepted:true});await once(client,'close');assert.deepEqual(signals,[{serial:'TEST',tokenHash:'b'.repeat(64)}]);assert.equal(wakes,0);}finally{await new Promise(resolve=>server.close(resolve));}
});
test('authenticated metadata rename persists a display name without waking device operations',async()=>{
 const server=http.createServer(),token='a'.repeat(64);let calls=0,wakes=0;attachRestorationWake(server,{token,wake:()=>wakes++,rename:(serial,name)=>{calls++;assert.equal(serial,'READER');assert.equal(name,'Front desk');return true;}});server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const client=new WebSocket('ws://127.0.0.1:'+server.address().port+'/device-discovery',{headers:{Authorization:'Bearer '+token}});await once(client,'open');client.send(JSON.stringify({type:'rename',serial:'READER',name:'Front desk'}));const [message]=await once(client,'message');assert.deepEqual(JSON.parse(message),{saved:true});await once(client,'close');assert.equal(calls,1);assert.equal(wakes,0);}finally{await new Promise(resolve=>server.close(resolve));}
});
