import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createDeviceInventory} from '../scripts/biometric-device-inventory.mjs';
test('known unassigned readers remain in inventory after disconnection and restart',()=>{
 const directory=mkdtempSync(join(tmpdir(),'device-inventory-')),file=join(directory,'inventory.json');let clock=Date.parse('2026-12-29T09:00:00Z');try{
  const inventory=createDeviceInventory(file,{now:()=>clock});inventory.remember('UDP3261000584','192.0.2.1');clock+=300000;
  assert.equal(inventory.list()[0].lastContact,'2026-12-29T09:00:00.000Z');const reloaded=createDeviceInventory(file,{now:()=>clock});assert.equal(reloaded.list()[0].serial,'UDP3261000584');assert.equal(reloaded.list()[0].lastContact,'2026-12-29T09:00:00.000Z');assert.equal(reloaded.list()[0].address,'192.0.2.1');
  reloaded.remember('SECOND','192.0.2.2');assert.equal(reloaded.list().length,2);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('contact telemetry is batched without changing first-contact durability and flushes on shutdown',()=>{
 const directory=mkdtempSync(join(tmpdir(),'device-inventory-')),file=join(directory,'inventory.json');let clock=Date.parse('2026-12-29T09:00:00Z');try{
  const inventory=createDeviceInventory(file,{now:()=>clock});inventory.remember('READER','192.0.2.1');const initial=readFileSync(file,'utf8');clock+=1000;inventory.remember('READER','192.0.2.1');assert.equal(readFileSync(file,'utf8'),initial);inventory.remember('READER','192.0.2.2');assert.equal(JSON.parse(readFileSync(file,'utf8'))[0].address,'192.0.2.2');inventory.save();assert.notEqual(readFileSync(file,'utf8'),initial);
  writeFileSync(file,'broken');assert.throws(()=>createDeviceInventory(file),/INVALID_DEVICE_INVENTORY/);assert.equal(readFileSync(file,'utf8'),'broken');
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('renaming a known offline reader persists through future contact and receiver restart',()=>{
 const directory=mkdtempSync(join(tmpdir(),'device-name-')),file=join(directory,'inventory.json');try{const inventory=createDeviceInventory(file);assert.equal(inventory.rename('UNKNOWN','Name'),false);inventory.remember('READER','192.0.2.1');assert.equal(inventory.rename('READER','Reception'),true);inventory.remember('READER','192.0.2.2');assert.equal(createDeviceInventory(file).list()[0].name,'Reception');assert.equal(inventory.rename('READER','\n'),false);}finally{rmSync(directory,{recursive:true,force:true});}
});
