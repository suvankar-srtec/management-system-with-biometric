import {readFileSync} from 'node:fs';
import {nameCommandStore} from './biometric-name-commands.mjs';

export function startCloudSync(db,{configPath,serial,interval=15000,fetcher=fetch}){
 if(!db.prepare('PRAGMA table_info(punches)').all().some(row=>row.name==='cloud_synced_at'))db.exec('ALTER TABLE punches ADD COLUMN cloud_synced_at TEXT');
 const names=nameCommandStore(db,serial);
 let busy=false,stopped=false,lastSync=null,lastError=null,configured=false;
 async function sync(){
  if(busy||stopped)return;busy=true;
  try{
   let config;
   try{config=JSON.parse(readFileSync(configPath,'utf8'));}catch(error){if(error.code==='ENOENT'){configured=false;return;}throw new Error('Invalid cloud connection file');}
   const url=new URL(config.url);
   if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/api/biometric-sync'||url.search||url.hash||config.serial!==serial||!/^[a-f0-9]{64}$/.test(config.token||''))throw new Error('Invalid cloud connection settings');
   configured=true;
   const rows=db.prepare('SELECT * FROM punches WHERE serial=? AND cloud_synced_at IS NULL ORDER BY id LIMIT 100').all(serial);
   const commandResults=names.results();
   const response=await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+config.token,'X-Device-Serial':serial},body:JSON.stringify({events:rows.map(row=>({pin:row.pin,deviceTime:row.device_time,status:row.status,verify:row.verify,workcode:row.workcode})),commandResults})});
   if(!response.ok)throw new Error('Cloud returned HTTP '+response.status);
   const ack=await response.json();if(ack.stored!==rows.length)throw new Error('Cloud did not confirm all records');
   if(stopped)return;
   db.exec('BEGIN IMMEDIATE');
   try{names.receive(ack.nameUpdates||[]);if(ack.commandResultsAccepted===true)names.confirm(commandResults);const update=db.prepare('UPDATE punches SET cloud_synced_at=CURRENT_TIMESTAMP WHERE id=?');for(const row of rows)update.run(row.id);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
   lastSync=new Date().toISOString();lastError=null;
   if(rows.length)console.info('Biometric cloud sync complete',{records:rows.length});
  }catch(error){lastError=error.message?.startsWith('Cloud returned HTTP')?error.message:'Cloud sync failed; local records retained';}
  finally{busy=false;}
 }
 const timer=setInterval(()=>void sync(),interval);timer.unref();
 return {sync,nextNameCommand(){return configured&&!lastError&&lastSync&&Date.now()-Date.parse(lastSync)<60000?names.next():null;},acknowledgeNameCommand(id,code){return names.acknowledge(id,code);},stop(){stopped=true;clearInterval(timer);},status(){return {configured,lastSync,lastError,pending:db.prepare('SELECT count(*) AS count FROM punches WHERE serial=? AND cloud_synced_at IS NULL').get(serial).count};}};
}
