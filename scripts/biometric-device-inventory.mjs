import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs';
import {isIP} from 'node:net';
import {dirname} from 'node:path';
import {normalizeDeviceName} from '../lib/device-name.mjs';
const validIp=value=>typeof value==='string'&&isIP(value)>0;
const valid=row=>row&&/^[A-Za-z0-9_-]{1,64}$/.test(row.serial||'')&&Number.isFinite(Date.parse(row.lastContact))&&(!row.address||typeof row.address==='string'&&row.address.length<=64);
export function createDeviceInventory(file,{now=Date.now}={}){
 const seen=new Map();let savedAt=0;
 if(existsSync(file)){let rows;try{rows=JSON.parse(readFileSync(file,'utf8'));}catch{throw Error('INVALID_DEVICE_INVENTORY');}if(!Array.isArray(rows)||rows.length>1024||rows.some(row=>!valid(row)||row.name!==undefined&&!normalizeDeviceName(row.name)||row.deviceIp!==undefined&&!validIp(row.deviceIp)))throw Error('INVALID_DEVICE_INVENTORY');for(const row of rows)seen.set(row.serial,{serial:row.serial,lastContact:row.lastContact,address:row.address||'',...(row.deviceIp?{deviceIp:row.deviceIp}:{}),...(row.name?{name:row.name}:{})});}
 function save(){mkdirSync(dirname(file),{recursive:true,mode:0o700});writeFileSync(file+'.new',JSON.stringify([...seen.values()]),{mode:0o600});renameSync(file+'.new',file);savedAt=now();}
 return {remember(serial,address,reportedIp){if(!seen.has(serial)&&seen.size>=1024)return false;const previous=seen.get(serial),nextAddress=address||'';seen.set(serial,{serial,address:nextAddress,lastContact:new Date(now()).toISOString(),...((validIp(reportedIp)?reportedIp:previous?.deviceIp)?{deviceIp:validIp(reportedIp)?reportedIp:previous.deviceIp}:{}),...(previous?.name?{name:previous.name}:{})});if(!previous||previous.address!==nextAddress||previous.deviceIp!==(validIp(reportedIp)?reportedIp:previous.deviceIp)||now()-savedAt>=60000)save();return true;},rename(serial,value){const name=normalizeDeviceName(value),previous=seen.get(serial);if(!name||!previous)return false;seen.set(serial,{...previous,name});try{save();}catch(error){seen.set(serial,previous);throw error;}return true;},list:()=>[...seen.values()].sort((a,b)=>a.serial.localeCompare(b.serial)),save};
}
