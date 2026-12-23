import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {allocationDatabasePath} from '../scripts/biometric-allocation-store.mjs';
test('same assignment key rotation preserves queued events; reallocation isolates them',()=>{
 const directory=mkdtempSync(join(tmpdir(),'reader-allocation-'));try{
  const config={serial:'TEST',token:'a'.repeat(64),allocationId:12},path=allocationDatabasePath(directory,config,'');writeFileSync(path,'pending attendance');
  assert.equal(allocationDatabasePath(directory,{...config,token:'b'.repeat(64)},''),path);
  assert.notEqual(allocationDatabasePath(directory,{...config,allocationId:13},''),path);assert.equal(readFileSync(path,'utf8'),'pending attendance');
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('existing allocation keeps its queue; a new connection key gets a separate queue',()=>{
 const directory=mkdtempSync(join(tmpdir(),'reader-allocation-')),previous=join(directory,'connection.json'),legacy=join(directory,'attendance-TEST.sqlite'),config={serial:'TEST',token:'a'.repeat(64)};
 try{writeFileSync(previous,JSON.stringify(config));writeFileSync(legacy,'old queued attendance');assert.equal(allocationDatabasePath(directory,config,previous),legacy);assert.equal(allocationDatabasePath(directory,config,previous),legacy);
 const reassigned={...config,token:'b'.repeat(64)},next=allocationDatabasePath(directory,reassigned,previous);assert.notEqual(next,legacy);assert.equal(allocationDatabasePath(directory,reassigned,previous),next);assert.equal(readFileSync(legacy,'utf8'),'old queued attendance');assert.ok(existsSync(legacy));assert.ok(!readFileSync(join(directory,'allocation-TEST.json'),'utf8').includes(reassigned.token));
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('allocation markers cannot redirect queue files outside the data directory',()=>{
 const directory=mkdtempSync(join(tmpdir(),'reader-allocation-'));try{const config={serial:'TEST',token:'a'.repeat(64)};writeFileSync(join(directory,'allocation-TEST.json'),JSON.stringify({tokenHash:'wrong',database:'../outside.sqlite'}));assert.ok(allocationDatabasePath(directory,config,join(directory,'missing')).startsWith(directory));assert.throws(()=>allocationDatabasePath(directory,{serial:'../outside',token:config.token},''));}finally{rmSync(directory,{recursive:true,force:true});}
});
