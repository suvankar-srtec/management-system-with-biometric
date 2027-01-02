import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createReceiver} from '../scripts/adms-receiver.mjs';
import {createReceiverHub} from '../scripts/biometric-receiver-hub.mjs';
import {readConnectionFile} from '../scripts/biometric-connection-file.mjs';
import {EventEmitter} from 'node:events';

test('native validity endpoint requires a local JSON terminal request and only targets configured readers',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'validity-hub-')),calls=[];
 const server=createReceiverHub({primarySerial:'TEST',primaryDatabasePath:join(directory,'test.sqlite'),configDirectory:directory,createDeviceReceiver:()=>{const reader=new EventEmitter();reader.receiverStatus=()=>({});reader.setMemberValidity=async(...values)=>{calls.push(values);return {exists:true,settings:{valid:'1'}};};return reader;}});
 try{server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port+'/member-validity',body={serial:'TEST',pin:'ME-TEST-01',from:'2026-12-29',to:'2026-12-29'};
 assert.equal((await fetch(base)).status,405);assert.equal((await fetch(base,{method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json'},body:JSON.stringify(body)})).status,403);
 assert.equal((await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,pin:'EM-TEST-01'})})).status,400);assert.equal(calls.length,0);
 const response=await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(response.status,200);assert.deepEqual(calls,[['ME-TEST-01','2026-12-29','2026-12-29']]);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('two devices are discovered separately and attendance stays isolated by serial and credential',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-hub-')),calls=[];
 const config=(serial,character)=>({serial,url:'https://app.test/api/biometric-sync',token:character.repeat(64)});
 writeFileSync(join(directory,'cloud-config.json'),JSON.stringify(config('FIRST','a')));
 const cloudFetcher=async(url,request)=>{const body=JSON.parse(request.body);calls.push({serial:request.headers['X-Device-Serial'],authorization:request.headers.Authorization,events:body.events});return Response.json({stored:body.events.length,nameUpdates:[],enrollmentCommands:[]});};
 const server=createReceiverHub({primarySerial:'FIRST',primaryDatabasePath:join(directory,'first.sqlite'),configDirectory:directory,createDeviceReceiver:createReceiver,cloudInterval:20,cloudFetcher});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  const discovery=()=>fetch(base+'/discovery',{headers:{Origin:'https://srtecbiometric.vercel.app'}});
  assert.equal((await discovery()).status,409);
  assert.equal((await fetch(base+'/iclock/cdata?SN=FIRST')).status,200);
  assert.match(await(await fetch(base+'/iclock/cdata?SN=SECOND')).text(),/Delay=3/);assert.equal((await(await fetch(base+'/health')).json()).devices.some(device=>device.serial==='SECOND'),false);
  const detected=await(await discovery()).json();assert.deepEqual(detected.devices.map(device=>[device.serial,device.configured]),[['FIRST',true],['SECOND',false]]);assert.equal(detected.serial,undefined);
  assert.equal((await fetch(base+'/discovery',{headers:{Origin:'https://untrusted.test'}})).status,403);
  assert.equal((await fetch(base+'/iclock/cdata?SN=..%2Fevil')).status,400);
  writeFileSync(join(directory,'cloud-config-SECOND.json'),JSON.stringify(config('WRONG','b')));
  await new Promise(resolve=>setTimeout(resolve,60));assert.match(await(await fetch(base+'/iclock/cdata?SN=SECOND')).text(),/Delay=3/);assert.equal((await(await fetch(base+'/health')).json()).devices.some(device=>device.serial==='SECOND'),false);
  writeFileSync(join(directory,'cloud-config-SECOND.json'),JSON.stringify(config('SECOND','b')));
  await new Promise(resolve=>setTimeout(resolve,60));assert.equal((await fetch(base+'/iclock/cdata?SN=SECOND')).status,200);
  for(const serial of ['FIRST','SECOND'])assert.equal((await fetch(base+'/iclock/cdata?SN='+serial+'&table=ATTLOG',{method:'POST',body:'12\t2026-12-21 12:30:00\t0\t1\n'})).status,200);
  await new Promise(resolve=>setTimeout(resolve,80));
  const health=await(await fetch(base+'/health')).json();assert.deepEqual(health.devices.map(device=>[device.serial,device.punches]),[['FIRST',1],['SECOND',1]]);
  for(const serial of ['FIRST','SECOND']){const sent=calls.filter(call=>call.serial===serial&&call.events.length);assert.ok(sent.length);assert.ok(sent.every(call=>call.authorization==='Bearer '+(serial==='FIRST'?'a':'b').repeat(64)));}
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('serial-specific connection files support the primary device without replacing another serial',()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-config-')),legacy=join(directory,'cloud-config.json');
 try{
  writeFileSync(legacy,JSON.stringify({serial:'OTHER',token:'untouched'}));
  writeFileSync(join(directory,'cloud-config-FIRST.json'),JSON.stringify({serial:'FIRST',token:'private'}));
  assert.equal(readConnectionFile(legacy,'FIRST').token,'private');assert.equal(readConnectionFile(legacy,'OTHER').token,'untouched');
  assert.throws(()=>readConnectionFile(legacy,'MISSING'));
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('capability inspection is local-only and returns only the selected configured reader',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'capability-hub-'));
 const server=createReceiverHub({primarySerial:'CAP',primaryDatabasePath:join(directory,'test.sqlite'),configDirectory:directory,createDeviceReceiver:()=>{const reader=new EventEmitter();reader.capabilityInspection=()=>({serial:'CAP',capabilities:null,infoRequested:false,infoReturnCode:null});return reader;}});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port+'/inspect-capabilities?SN=';
  assert.equal((await fetch(base+'CAP',{headers:{Origin:'https://enacsys.in'}})).status,403);
  assert.equal((await fetch(base+'CAP',{method:'POST'})).status,405);
  assert.equal((await fetch(base+'UNKNOWN')).status,404);
  const response=await fetch(base+'CAP');assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{readOnly:true,serial:'CAP',capabilities:null,infoRequested:false,infoReturnCode:null});
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('Face profile endpoint rejects browser requests, invalid types and cross-reader changes',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'face-profile-hub-')),calls=[];
 const server=createReceiverHub({primarySerial:'CAP',primaryDatabasePath:join(directory,'test.sqlite'),configDirectory:directory,createDeviceReceiver:()=>{const reader=new EventEmitter();reader.setFaceEnrollmentType=type=>{calls.push(type);return {serial:'CAP',faceEnrollmentType:type,appliesToNewRequests:true};};return reader;}});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port+'/face-enrollment-profile?SN=';
  const post=(serial,value,extra={})=>fetch(base+serial,{method:'POST',headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(value)});
  assert.equal((await post('CAP',{type:2},{Origin:'https://enacsys.in'})).status,403);
  assert.equal((await post('UNKNOWN',{type:2})).status,404);
  for(const type of [1,0,3,'2',null])assert.equal((await post('CAP',{type})).status,400);
  assert.equal((await post('CAP',{type:2,command:'anything'})).status,400);
  const response=await post('CAP',{type:2});assert.equal(response.status,200);assert.equal((await response.json()).faceEnrollmentType,2);
  assert.deepEqual(calls,[2]);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});
