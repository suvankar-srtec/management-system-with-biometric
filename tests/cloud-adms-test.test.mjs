import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {createCloudTest,cloudTestConnections} from '../deploy/cloud-adms/start.mjs';
const connection={serial:'CLOUDTEST',url:'https://srtecbiometric.vercel.app/api/biometric-sync',token:'a'.repeat(64)};

test('cloud test validates private connections and strips Windows SDK settings',()=>{
 assert.deepEqual(cloudTestConnections(JSON.stringify([{...connection,deviceSdk:{enabled:true,host:'192.168.0.190',port:4370}}])),[{...connection,deviceSdk:{enabled:false}}]);
 for(const input of [[],[connection,connection],[{...connection,serial:'../escape'}],[{...connection,token:'short'}],[{...connection,url:'http://srtecbiometric.vercel.app/api/biometric-sync'}],[{...connection,url:'https://untrusted.test/api/biometric-sync'}]])assert.throws(()=>cloudTestConnections(JSON.stringify(input)));
});

test('standalone cloud receiver stores attendance durably across restarts and never emits native commands',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'adms-cloud-test-'));let server,base,delivered=0;
 const fetcher=async(url,options)=>{
  assert.equal(options.headers.Authorization,'Bearer '+connection.token);
  const body=JSON.parse(options.body);delivered+=body.events.length;
  return Response.json({stored:body.events.length,nameUpdates:[{id:3,pin:'ME-TEST-01',name:'Not dispatched'}],enrollmentCommands:[{id:1100000001,pin:'ME-TEST-01',expiresAt:new Date(Date.now()+60000).toISOString()}]});
 };
 const start=async()=>{server=createCloudTest({connections:[connection],dataDirectory:directory,fetcher,cloudInterval:20});server.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;};
 const stop=()=>new Promise(resolve=>server.close(resolve));
 try{
  await start();assert.deepEqual(await(await fetch(base+'/readyz')).json(),{ok:true,mode:'cloud-attendance-test'});
  const config=JSON.parse(readFileSync(join(directory,'connections','cloud-config-CLOUDTEST.json'),'utf8'));assert.equal(config.deviceSdk.enabled,false);
  const post=()=>fetch(base+'/iclock/cdata?SN=CLOUDTEST&table=ATTLOG',{method:'POST',body:'ME-TEST-01\t2026-12-21 16:00:00\t0\t1\n'});
  assert.equal(await(await post()).text(),'OK: 1');assert.equal(await(await post()).text(),'OK: 1');
  await new Promise(resolve=>setTimeout(resolve,90));assert.equal(delivered,1);
  assert.equal(await(await fetch(base+'/iclock/getrequest?SN=CLOUDTEST')).text(),'OK');
  assert.equal((await fetch(base+'/iclock/cdata?SN=UNKNOWN&table=ATTLOG',{method:'POST',body:'ignored'})).status,503);
  await stop();await start();
  const health=await(await fetch(base+'/health')).json();assert.equal(health.punches,1);assert.equal(health.fingerprintLifecycle.configured,false);
  assert.ok(readdirSync(directory).some(name=>name.endsWith('.sqlite')));
 }finally{if(server?.listening)await stop();rmSync(directory,{recursive:true,force:true});}
});
