import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createReceiver} from '../scripts/adms-receiver.mjs';

test('new-reader BIODATA uploads are durably acknowledged and command polling can proceed',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-biodata-')),server=createReceiver({serial:'BIOREADER',databasePath:join(directory,'attendance.sqlite'),allowDeviceCommands:false});
 try{server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  const upload=()=>fetch(base+'/iclock/cdata?SN=BIOREADER&table=BIODATA',{method:'POST',body:'BIODATA Pin=TEST\tType=9\tTmp=synthetic\n'});
  assert.equal(await(await upload()).text(),'OK: 1');assert.equal(await(await upload()).text(),'OK: 1');assert.equal(server.receiverStatus().biometricInbox.uploads,1);
  assert.equal(await(await fetch(base+'/iclock/getrequest?SN=BIOREADER')).text(),'OK');assert.ok(server.receiverStatus().lastCommandPoll);assert.equal(server.receiverStatus().punches,0);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('receiver requests and persists whitelisted capability metadata across restart without treating it as enrollment',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-capabilities-')),databasePath=join(directory,'attendance.sqlite');
 let server=createReceiver({serial:'CAPTEST',databasePath,allowDeviceCommands:false});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');let base='http://127.0.0.1:'+server.address().port;
  assert.match(await(await fetch(base+'/iclock/cdata?SN=CAPTEST')).text(),/PushOptions=.*FaceFunOn/);
  const response=await fetch(base+'/iclock/cdata?SN=CAPTEST&table=options',{method:'POST',body:'DeviceName=Reported Model\nFirmVer=Reported Firmware\nFaceFunOn=1\nFingerFunOn=1\nPasswd=discard\nTMP=discard'});
  assert.equal(response.status,200);assert.equal(server.deviceCapabilities().methods.face,true);assert.equal(JSON.stringify(server.deviceCapabilities()).includes('discard'),false);
  await fetch(base+'/iclock/cdata?SN=CAPTEST&table=options',{method:'POST',body:'IPAddress=192.168.1.50'});
  assert.equal(server.deviceCapabilities().methods.face,true);
  assert.equal(await(await fetch(base+'/iclock/getrequest?SN=CAPTEST')).text(),'OK');
  await new Promise(resolve=>server.close(resolve));server=createReceiver({serial:'CAPTEST',databasePath,allowDeviceCommands:false});
  assert.equal(server.deviceCapabilities().model,'Reported Model');assert.equal(server.deviceCapabilities().firmware,'Reported Firmware');
  assert.equal(server.deviceCapabilities().methods.face,true);assert.equal(server.deviceCapabilities().deviceIp,'192.168.1.50');
 }finally{if(server.listening)await new Promise(resolve=>server.close(resolve));else server.emit('close');rmSync(directory,{recursive:true,force:true});}
});

test('cloud transport receives every result in a batched firmware acknowledgement',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-acks-')),seen=[];
 const transport={next:()=>null,observing:()=>false,stop(){},acknowledge(id,code,command){seen.push({id,code,command});return true;}};
 const server=createReceiver({serial:'ACKTEST',databasePath:join(directory,'attendance.sqlite'),admsTransport:transport,allowDeviceCommands:false});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/iclock/devicecmd?SN=ACKTEST',{method:'POST',body:'ID=2000000001&Return=0&CMD=DATA+QUERY\nID=2000000002&Return=0&CMD=DATA\n'});
  assert.equal(response.status,200);assert.deepEqual(seen,[{id:2000000001,code:0,command:'DATA QUERY'},{id:2000000002,code:0,command:'DATA'}]);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('receiver stores attendance durably, deduplicates retries and rejects unsupported uploads',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-test-'));
 const databasePath=join(directory,'attendance.sqlite');
 let server=createReceiver({serial:'TEST123',databasePath});
 const start=async()=>{server.listen(0,'127.0.0.1');await once(server,'listening');return `http://127.0.0.1:${server.address().port}`;};
 const stop=()=>new Promise(resolve=>server.close(resolve));
 try{
  let base=await start();
  const discovery=()=>fetch(base+'/discovery',{headers:{Origin:'https://srtecbiometric.vercel.app'}});
  assert.equal((await discovery()).status,409);
  assert.equal((await fetch(base+'/discovery',{headers:{Origin:'https://untrusted.example'}})).status,403);
  assert.equal((await fetch(base+'/iclock/cdata?SN=OTHER')).status,403);
  assert.match(await(await fetch(base+'/iclock/cdata?SN=TEST123')).text(),/TransTables=ATTLOG/);
  const detected=await discovery();assert.equal(detected.headers.get('access-control-allow-origin'),'https://srtecbiometric.vercel.app');assert.equal((await detected.json()).serial,'TEST123');
  assert.equal((await fetch(base+'/discovery',{method:'OPTIONS',headers:{Origin:'https://srtecbiometric.vercel.app'}})).status,204);
  const post=body=>fetch(base+'/iclock/cdata?SN=TEST123&table=ATTLOG',{method:'POST',body});
  const punch='12\t2026-12-19 12:30:00\t0\t1\t0\t0\n';
  assert.equal(await(await post(punch)).text(),'OK: 1');
  assert.equal((await post(punch)).status,200);
  assert.equal((await post(punch+'invalid')).status,503);
  assert.equal((await fetch(base+'/iclock/cdata?SN=TEST123&table=USER',{method:'POST',body:'template'})).status,422);
  const operation=await fetch(base+'/iclock/cdata?SN=TEST123&table=OPERLOG',{method:'POST',body:'USER PIN=TEST\nFP PIN=TEST TMP=discarded\n'});
  assert.equal(operation.status,200);assert.equal(await operation.text(),'OK: 2');
  assert.equal((await fetch(base+'/iclock/cdata?SN=OTHER&table=OPERLOG',{method:'POST',body:'USER PIN=TEST'})).status,403);
  assert.equal((await fetch(base+'/iclock/cdata?SN=TEST123&table=OPERLOG',{method:'POST',body:'x'.repeat(1024*1024+1)})).status,413);
  assert.equal((await(await fetch(base+'/health')).json()).punches,1);
  await stop();
  server=createReceiver({serial:'TEST123',databasePath});base=await start();
  assert.equal((await(await fetch(base+'/health')).json()).punches,1);
 }finally{if(server.listening)await stop();rmSync(directory,{recursive:true,force:true});}
});

test('receiver relays only name updates and forwards the real device result to cloud',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-name-')),configPath=join(directory,'config.json');
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64)}));
 let acknowledged=false;
 const server=createReceiver({serial:'TEST',databasePath:join(directory,'attendance.sqlite'),configPath,cloudInterval:20,cloudFetcher:async(url,options)=>{
  const body=JSON.parse(options.body);if(body.commandResults.some(row=>row.id===41&&row.returnCode===0))acknowledged=true;
  return Response.json({stored:body.events.length,nameUpdates:acknowledged?[]:[{id:41,pin:'D101',name:'Alice Smith'}],commandResultsAccepted:true});
 }});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  const deadline=Date.now()+3000;let command='';while(Date.now()<deadline){command=await(await fetch(base+'/iclock/getrequest?SN=TEST')).text();if(command.startsWith('C:'))break;await new Promise(resolve=>setTimeout(resolve,25));}
  assert.equal(command,'C:41:DATA UPDATE USERINFO PIN=D101\tName=Alice Smith\n');
  assert.equal((await fetch(base+'/iclock/devicecmd?SN=OTHER',{method:'POST',body:'ID=41&Return=0&CMD=DATA'})).status,403);
  assert.equal((await fetch(base+'/iclock/devicecmd?SN=TEST',{method:'POST',body:'ID=41&Return=0&CMD=DATA'})).status,200);
  for(let i=0;i<30&&!acknowledged;i++)await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(acknowledged,true);assert.equal(await(await fetch(base+'/iclock/getrequest?SN=TEST')).text(),'OK');
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('receiver obtains live approval, sends enrollment once and accepts only ENROLL_FP completion',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-remote-')),configPath=join(directory,'config.json');writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64)}));
 const job={id:1000000000,pin:'700001',expiresAt:new Date(Date.now()+60000).toISOString()};let claimed=false,completed=false;
 const server=createReceiver({serial:'TEST',databasePath:join(directory,'attendance.sqlite'),configPath,cloudInterval:20,cloudFetcher:async(url,options)=>{const body=JSON.parse(options.body);if(body.enrollmentClaim){assert.equal(body.enrollmentClaim,job.id);assert.equal(claimed,false);claimed=true;return Response.json({enrollmentCommand:job});}if(body.enrollmentResults?.some(row=>row.id===job.id&&row.returnCode===0))completed=true;return Response.json({stored:body.events.length,enrollmentCommands:claimed?[]:[job],enrollmentResultsAccepted:true});}});
 try{server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;let command='';const until=Date.now()+3000;while(Date.now()<until){command=await(await fetch(base+'/iclock/getrequest?SN=TEST')).text();if(command.includes('ENROLL_FP'))break;await new Promise(resolve=>setTimeout(resolve,25));}
 assert.equal(command,'C:1000000000:ENROLL_FP PIN=700001\tFID=1\tRETRY=1\tOVERWRITE=2\n');assert.equal(await(await fetch(base+'/iclock/getrequest?SN=TEST')).text(),'OK');
 await fetch(base+'/iclock/devicecmd?SN=TEST',{method:'POST',body:'ID=1000000000&Return=0&CMD=DATA'});assert.equal(completed,false);
 await fetch(base+'/iclock/devicecmd?SN=TEST',{method:'POST',body:'ID=1000000000&Return=0&CMD=ENROLL_FP'});
 for(let i=0;i<30&&!completed;i++)await new Promise(resolve=>setTimeout(resolve,25));assert.equal(completed,true);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('Face reader handshake and acknowledged setup precede camera command and verified upload',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-face-')),configPath=join(directory,'config.json');
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'FACE-TEST',token:'a'.repeat(64)}));
 const job={id:1000000021,pin:'ME-TEST-21',method:'face',expiresAt:new Date(Date.now()+60000).toISOString()};
 let claimed=false,completed=false,setupAcknowledged=false,continued=false;
 const server=createReceiver({serial:'FACE-TEST',databasePath:join(directory,'attendance.sqlite'),configPath,cloudInterval:20,cloudFetcher:async(url,options)=>{
  const body=JSON.parse(options.body);
  if(body.enrollmentClaim){assert.equal(body.enrollmentClaim,job.id);assert.equal(claimed,false);claimed=true;return Response.json({enrollmentCommand:job});}
  if(body.enrollmentContinue){assert.equal(body.enrollmentContinue,job.id);assert.equal(setupAcknowledged,true);continued=true;return Response.json({enrollmentCommand:job});}
  if(body.enrollmentResults?.some(row=>row.id===job.id&&row.returnCode===0&&row.faceCaptured===true))completed=true;
  return Response.json({stored:body.events.length,enrollmentCommands:claimed?[]:[job],enrollmentResultsAccepted:true});
 }});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  await fetch(base+'/iclock/cdata?SN=FACE-TEST&table=options',{method:'POST',body:'FaceFunOn=1,FingerFunOn=1'});
  const handshake=await(await fetch(base+'/iclock/cdata?SN=FACE-TEST&options=all&pushver=2.4.1')).text();
  assert.match(handshake,/PushProtVer=2.4.1/);assert.match(handshake,/BioDataFun=1/);
  let command='';const until=Date.now()+3000;
  while(Date.now()<until){command=await(await fetch(base+'/iclock/getrequest?SN=FACE-TEST')).text();if(command.includes('DATA UPDATE USERINFO'))break;await new Promise(resolve=>setTimeout(resolve,25));}
  assert.match(command,/DATA UPDATE USERINFO PIN=ME-TEST-21/);assert.doesNotMatch(command,/ENROLL_BIO|ENROLL_FP/);
  assert.equal(await(await fetch(base+'/iclock/getrequest?SN=FACE-TEST')).text(),'OK');assert.equal(continued,false);
  setupAcknowledged=true;
  await fetch(base+'/iclock/devicecmd?SN=FACE-TEST',{method:'POST',body:'ID=1900000021&Return=0&CMD=DATA'});
  command=await(await fetch(base+'/iclock/getrequest?SN=FACE-TEST')).text();
  assert.equal(continued,true);assert.match(command,/ENROLL_BIO TYPE=9\tPIN=ME-TEST-21/);assert.doesNotMatch(command,/ENROLL_FP|DATA UPDATE/);
  assert.equal(await(await fetch(base+'/iclock/getrequest?SN=FACE-TEST')).text(),'OK');
  await fetch(base+'/iclock/devicecmd?SN=FACE-TEST',{method:'POST',body:'ID=1000000021&Return=0&CMD=ENROLL_BIO'});
  assert.equal(completed,false);
  const upload=body=>fetch(base+'/iclock/cdata?SN=FACE-TEST&table=BIODATA',{method:'POST',body});
  const tmp=Buffer.from('synthetic-test-credential').toString('base64');
  assert.equal((await upload(`BIODATA Pin=ME-TEST-21\tType=1\tValid=1\tTmp=${tmp}\n`)).status,200);assert.equal(completed,false);
  assert.equal((await upload(`BIODATA Pin=ME-TEST-21\tType=9\tValid=1\tTmp=${tmp}\n`)).status,200);
  for(let i=0;i<40&&!completed;i++)await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(completed,true);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});
test('heartbeat capability flags enable only the reporting reader without creating enrollment',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-info-')),server=createReceiver({serial:'INFOTEST',databasePath:join(directory,'attendance.sqlite'),allowDeviceCommands:false});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  const info='Firmware test,0,0,0,192.168.1.20,10,3.5,15,0,111';
  assert.equal(await(await fetch(base+'/iclock/getrequest?'+new URLSearchParams({SN:'INFOTEST',INFO:info}))).text(),'OK');
  assert.equal(server.deviceCapabilities().methods.face,true);assert.equal(server.deviceCapabilities().faceVersion,'3.5');
  assert.equal(server.receiverStatus().punches,0);
  await fetch(base+'/iclock/getrequest?SN=INFOTEST');assert.equal(server.deviceCapabilities().methods.face,true);
  await fetch(base+'/iclock/cdata?SN=INFOTEST&table=options',{method:'POST',body:'FaceFunOn=0,FingerFunOn=1'});
  assert.equal(server.deviceCapabilities().methods.face,false);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('missing capabilities cause one read-only INFO probe and sanitized metadata response',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-info-probe-')),server=createReceiver({serial:'INFOQUERY',databasePath:join(directory,'attendance.sqlite')});
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  const command=await(await fetch(base+'/iclock/getrequest?SN=INFOQUERY')).text();
  const match=/^C:(\d+):INFO\n$/.exec(command);assert.ok(match);
  assert.equal(await(await fetch(base+'/iclock/getrequest?SN=INFOQUERY')).text(),'OK');
  const response=await fetch(base+'/iclock/devicecmd?SN=INFOQUERY',{method:'POST',body:`ID=${match[1]}&Return=0&CMD=INFO\nDeviceName=Test reader\nFirmVer=Test firmware\nFaceFunOn=1,FingerFunOn=1\nPasswd=private\nTMP=private-template`});
  assert.equal(response.status,200);assert.equal(server.deviceCapabilities().methods.face,true);
  const report=server.capabilityInspection();assert.equal(report.infoRequested,true);assert.equal(report.infoReturnCode,0);
  assert.equal(JSON.stringify(report).includes('private'),false);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});

test('reader profile changes require reported Face support and survive receiver restart',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-face-profile-')),databasePath=join(directory,'attendance.sqlite');
 let server=createReceiver({serial:'PROFILE',databasePath,allowDeviceCommands:false});
 try{
  assert.throws(()=>server.setFaceEnrollmentType(2),/FACE_SUPPORT_NOT_REPORTED/);
  assert.throws(()=>server.setFaceEnrollmentType(1),/INVALID_FACE_TYPE/);
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  await fetch(base+'/iclock/cdata?SN=PROFILE&table=options',{method:'POST',body:'FaceFunOn=1,FingerFunOn=1'});
  assert.deepEqual(server.setFaceEnrollmentType(2),{serial:'PROFILE',faceEnrollmentType:2,appliesToNewRequests:true});
  await new Promise(resolve=>server.close(resolve));server=createReceiver({serial:'PROFILE',databasePath,allowDeviceCommands:false});
  assert.equal(server.capabilityInspection().faceEnrollmentType,2);
 }finally{if(server.listening)await new Promise(resolve=>server.close(resolve));else server.emit('close');rmSync(directory,{recursive:true,force:true});}
});
