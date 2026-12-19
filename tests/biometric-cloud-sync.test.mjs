import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startCloudSync} from '../scripts/biometric-cloud-sync.mjs';
test('sync retains records on failure and marks only acknowledged batches; templates are excluded',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'biometric-cloud-'));
 const configPath=join(directory,'cloud-config.json'),db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE punches(id INTEGER PRIMARY KEY,serial TEXT,pin TEXT,device_time TEXT,status TEXT,verify TEXT,workcode TEXT);INSERT INTO punches VALUES(1,'TEST','7','2026-12-19 12:30:00','0','1','0')");
 writeFileSync(configPath,JSON.stringify({url:'https://example.com/api/biometric-sync',serial:'TEST',token:'a'.repeat(64)}));
 let mode='fail',seen;
 const cloud=startCloudSync(db,{serial:'TEST',configPath,fetcher:async(url,options)=>{seen=JSON.parse(options.body);return mode==='fail'?new Response('',{status:503}):Response.json({stored:mode==='wrong'?0:1});}});
 try{
  await cloud.sync();assert.equal(cloud.status().pending,1);
  mode='wrong';await cloud.sync();assert.equal(cloud.status().pending,1);
  mode='ok';await cloud.sync();assert.equal(cloud.status().pending,0);
  assert.deepEqual(Object.keys(seen.events[0]).sort(),['deviceTime','pin','status','verify','workcode']);
 }finally{cloud.stop();db.close();if(resolve(directory).startsWith(resolve(tmpdir())+ (process.platform==='win32'?'\\':'/')))rmSync(directory,{recursive:true,force:true});}
});
