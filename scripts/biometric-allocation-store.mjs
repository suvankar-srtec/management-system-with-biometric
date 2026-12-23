import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
export function allocationDatabasePath(directory,config,previousConfigPath){
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(config.serial||'')||!/^[a-f0-9]{64}$/.test(config.token||''))throw Error('INVALID_ALLOCATION_CONFIGURATION');
 const allocationId=Number.isSafeInteger(config.allocationId)&&config.allocationId>0?config.allocationId:null;
 const tokenHash=createHash('sha256').update(config.token).digest('hex'),markerPath=resolve(directory,'allocation-'+config.serial+'.json'),markerExists=existsSync(markerPath);
 let marker,previous;try{marker=JSON.parse(readFileSync(markerPath,'utf8'));}catch{}try{previous=JSON.parse(readFileSync(previousConfigPath,'utf8'));}catch{}
 const legacy='attendance-'+config.serial+'.sqlite',isolated='attendance-'+config.serial+(allocationId?'-allocation-'+allocationId:'-'+tokenHash)+'.sqlite';
 const allowed=value=>typeof value==='string'&&new RegExp('^attendance-'+config.serial+'(?:-[a-f0-9]{64}|-allocation-[0-9]+)?\\.sqlite$').test(value);
 const same=allocationId&&marker?.allocationId?allocationId===marker.allocationId:marker?.tokenHash===tokenHash;
 const database=same&&allowed(marker?.database)?marker.database:
  !markerExists&&previous?.serial===config.serial&&previous.token===config.token&&existsSync(resolve(directory,legacy))?legacy:isolated;
 writeFileSync(markerPath,JSON.stringify({tokenHash,database,...(allocationId?{allocationId}:{})}),{mode:0o600});
 return resolve(directory,database);
}
