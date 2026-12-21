import {readFileSync} from 'node:fs';
import {basename,dirname,resolve} from 'node:path';
export function readConnectionFile(configPath,serial){
 let original;
 try{original=JSON.parse(readFileSync(configPath,'utf8'));if(original.serial===serial)return original;}catch(error){if(basename(configPath)!=='cloud-config.json')throw error;}
 if(basename(configPath)==='cloud-config.json'&&/^[A-Za-z0-9_-]{1,64}$/.test(serial)){
  const config=JSON.parse(readFileSync(resolve(dirname(configPath),'cloud-config-'+serial+'.json'),'utf8'));
  if(config.serial!==serial)throw Error('Device connection serial mismatch');
  return config;
 }
 return original;
}
