import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
export function allocationDatabasePath(directory,config,previousConfigPath){
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(config.serial||'')||!/^[a-f0-9]{64}$/.test(config.token||''))throw Error('INVALID_ALLOCATION_CONFIGURATION');
 const tokenHash=createHash('sha256').update(config.token).digest('hex'),markerPath=resolve(directory,'allocation-'+config.serial+'.json'),markerExists=existsSync(markerPath);
 let marker,previous;try{marker=JSON.parse(readFileSync(markerPath,'utf8'));}catch{}try{previous=JSON.parse(readFileSync(previousConfigPath,'utf8'));}catch{}
 const legacy='attendance-'+config.serial+'.sqlite',isolated='attendance-'+config.serial+'-'+tokenHash+'.sqlite';
 const allowed=new Set([legacy,isolated]);
 const database=marker?.tokenHash===tokenHash&&allowed.has(marker.database)?marker.database:
  !markerExists&&previous?.serial===config.serial&&previous.token===config.token&&existsSync(resolve(directory,legacy))?legacy:isolated;
 writeFileSync(markerPath,JSON.stringify({tokenHash,database}),{mode:0o600});
 return resolve(directory,database);
}
