import {readConnectionFile} from './biometric-connection-file.mjs';
import {nameCommandStore} from './biometric-name-commands.mjs';
import {remoteEnrollmentStore} from './biometric-remote-commands.mjs';

export function startCloudSync(db,{configPath,serial,interval=15000,fetcher=fetch,deviceContact=()=>null,deviceCapabilities=()=>null,faceType=()=>9}){
 if(!db.prepare('PRAGMA table_info(punches)').all().some(row=>row.name==='cloud_synced_at'))db.exec('ALTER TABLE punches ADD COLUMN cloud_synced_at TEXT');
 const names=nameCommandStore(db,serial);
 const enrollments=remoteEnrollmentStore(db,serial,{faceType});
 let busy=false,rerun=false,stopped=false,lastSync=null,lastError=null,configured=false,latestConfig=null,claimBusy=false,lastEnrollmentPoll=0;
 async function sync(){
  if(stopped)return;if(busy){rerun=true;return;}busy=true;
  try{
   let config;
   try{config=readConnectionFile(configPath,serial);}catch(error){if(error.code==='ENOENT'){configured=false;return;}throw new Error('Invalid cloud connection file');}
   const url=new URL(config.url);
   if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/api/biometric-sync'||url.search||url.hash||config.serial!==serial||!/^[a-f0-9]{64}$/.test(config.token||''))throw new Error('Invalid cloud connection settings');
   configured=true;
   const rows=db.prepare('SELECT * FROM punches WHERE serial=? AND cloud_synced_at IS NULL ORDER BY id LIMIT 100').all(serial);
   const commandResults=names.results();
   const enrollmentResults=enrollments.results();
   const contact=deviceContact(),capabilities=deviceCapabilities();
   const response=await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+config.token,'X-Device-Serial':serial},body:JSON.stringify({events:rows.map(row=>({pin:row.pin,deviceTime:row.device_time,status:row.status,verify:row.verify,workcode:row.workcode})),commandResults,enrollmentResults,...(contact?{deviceContactAt:contact}:{}),...(capabilities?{deviceCapabilities:capabilities}:{})})});
   if(!response.ok)throw new Error('Cloud returned HTTP '+response.status);
   const ack=await response.json();if(ack.stored!==rows.length)throw new Error('Cloud did not confirm all records');
   if(stopped)return;
   db.exec('BEGIN IMMEDIATE');
   try{names.receive(ack.nameUpdates||[]);enrollments.receive(ack.enrollmentCommands||[]);if(ack.commandResultsAccepted===true)names.confirm(commandResults);if(ack.enrollmentResultsAccepted===true)enrollments.confirm(enrollmentResults);const update=db.prepare('UPDATE punches SET cloud_synced_at=CURRENT_TIMESTAMP WHERE id=?');for(const row of rows)update.run(row.id);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
   lastSync=new Date().toISOString();lastError=null;latestConfig=config;
   if(rows.length)console.info('Biometric cloud sync complete',{records:rows.length});
   // Drain a recovered backlog without waiting another interval per batch.
   // Failures retain the remaining rows and return to the normal retry timer.
   if(rows.length===100)rerun=true;
  }catch(error){lastError=error.message?.startsWith('Cloud returned HTTP')?error.message:'Cloud sync failed; local records retained';}
  finally{busy=false;if(rerun&&!stopped){rerun=false;queueMicrotask(()=>void sync());}}
 }
 const timer=setInterval(()=>void sync(),interval);timer.unref();
 const healthy=()=>!stopped&&configured&&!lastError&&lastSync&&Date.now()-Date.parse(lastSync)<60000;
 async function nextEnrollmentCommand(){
  if(claimBusy||stopped)return null;
  let prepared=enrollments.faceCandidate(),candidate=prepared||enrollments.candidate();
  // A lost wake must not leave enrollment waiting for the 15-second batch timer.
  // Bound this fallback so an idle reader does not synchronize on every poll.
  if((!healthy()||!latestConfig||!candidate)&&Date.now()-lastEnrollmentPoll>=5000){lastEnrollmentPoll=Date.now();await sync();prepared=enrollments.faceCandidate();candidate=prepared||enrollments.candidate();}
  if(!healthy()||!latestConfig||!candidate||claimBusy||stopped)return null;claimBusy=true;
  try{
   const response=await fetcher(latestConfig.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+latestConfig.token,'X-Device-Serial':serial},body:JSON.stringify({events:[],...(prepared?{enrollmentContinue:candidate.id}:{enrollmentClaim:candidate.id})})});
   if(!response.ok)return null;
   const {enrollmentCommand,enrollmentPending}=await response.json();if(stopped)return null;
   // A null approval can mean a temporary lifecycle lease, not cancellation.
   // Retain the candidate and retry. The server rechecks cancellation/expiry on
   // every claim; local expiry bounds retries and successful dispatch is one-shot.
   if(!enrollmentCommand){if(enrollmentPending===false){if(prepared)enrollments.cancelFace(candidate.id);else enrollments.decline(candidate.id);}return null;}
   if(enrollmentCommand.id!==candidate.id||enrollmentCommand.pin!==candidate.pin)throw Error('Mismatched enrollment approval');
   return prepared?enrollments.dispatchFace(enrollmentCommand):enrollments.dispatch(enrollmentCommand);
  }catch{return null;}finally{claimBusy=false;}
 }
 return {sync,nextEnrollmentCommand,enrollmentStatus:()=>enrollments.diagnostics(),acknowledgeEnrollmentCommand(id,code,command){return enrollments.acknowledge(id,code,command);},observeBiometricUpload(evidence){if(enrollments.observeUpload(evidence))void sync();},nextNameCommand(){return healthy()?names.next():null;},acknowledgeNameCommand(id,code){return names.acknowledge(id,code);},stop(){stopped=true;clearInterval(timer);},status(){return {configured,lastSync,lastError,pending:db.prepare('SELECT count(*) AS count FROM punches WHERE serial=? AND cloud_synced_at IS NULL').get(serial).count};}};
}
