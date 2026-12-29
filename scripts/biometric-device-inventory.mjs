import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
const valid=row=>row&&/^[A-Za-z0-9_-]{1,64}$/.test(row.serial||'')&&Number.isFinite(Date.parse(row.lastContact))&&(!row.address||typeof row.address==='string'&&row.address.length<=64);
export function createDeviceInventory(file,{now=Date.now}={}){
 const seen=new Map();let savedAt=0;
 if(existsSync(file)){let rows;try{rows=JSON.parse(readFileSync(file,'utf8'));}catch{throw Error('INVALID_DEVICE_INVENTORY');}if(!Array.isArray(rows)||rows.length>1024||rows.some(row=>!valid(row)))throw Error('INVALID_DEVICE_INVENTORY');for(const row of rows)seen.set(row.serial,{serial:row.serial,lastContact:row.lastContact,address:row.address||''});}
 function save(){mkdirSync(dirname(file),{recursive:true,mode:0o700});writeFileSync(file+'.new',JSON.stringify([...seen.values()]),{mode:0o600});renameSync(file+'.new',file);savedAt=now();}
 return {remember(serial,address){if(!seen.has(serial)&&seen.size>=1024)return false;const previous=seen.get(serial),nextAddress=address||'';seen.set(serial,{serial,address:nextAddress,lastContact:new Date(now()).toISOString()});if(!previous||previous.address!==nextAddress||now()-savedAt>=60000)save();return true;},list:()=>[...seen.values()].sort((a,b)=>a.serial.localeCompare(b.serial)),save};
}
