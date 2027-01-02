import {validateRemoteJob,validateEnrollmentResults} from '../lib/biometric-remote-enrollment.mjs';
export function remoteEnrollmentStore(db,serial,{faceType=()=>9}={}){
 db.exec(`CREATE TABLE IF NOT EXISTS remote_enrollment_commands(id INTEGER PRIMARY KEY,serial TEXT NOT NULL,pin TEXT NOT NULL,expires_at INTEGER NOT NULL,sent_at INTEGER,return_code INTEGER,result_synced INTEGER NOT NULL DEFAULT 0)`);
 const columns=new Set(db.prepare('PRAGMA table_info(remote_enrollment_commands)').all().map(row=>row.name));
 for(const [name,type] of [['method',"TEXT NOT NULL DEFAULT 'fingerprint'"],['face_seen_at','INTEGER'],['face_setup_id','INTEGER'],['face_setup_code','INTEGER'],['face_command_sent_at','INTEGER'],['face_type','INTEGER NOT NULL DEFAULT 9']])if(!columns.has(name))db.exec(`ALTER TABLE remote_enrollment_commands ADD COLUMN ${name} ${type}`);
 // Earlier versions sent both stages together. Do not resend their camera
 // command when opening an existing queue after this additive migration.
 if(!columns.has('face_command_sent_at'))db.prepare("UPDATE remote_enrollment_commands SET face_command_sent_at=sent_at WHERE serial=? AND method='face' AND sent_at IS NOT NULL").run(serial);
 const pending="(return_code IS NULL OR (method='face' AND return_code=0 AND (face_seen_at IS NULL OR face_setup_code IS NULL)))";
 return {
  receive(jobs){
   if(!Array.isArray(jobs)||jobs.length>20)throw Error('Invalid enrollment batch');
   const rows=jobs.map(validateRemoteJob),insert=db.prepare('INSERT INTO remote_enrollment_commands(id,serial,pin,expires_at,method) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING');
   for(const row of rows)insert.run(row.id,serial,row.pin,Date.parse(row.expiresAt),row.method||'fingerprint');
  },
  candidate(){
   db.prepare(`UPDATE remote_enrollment_commands SET return_code=-999 WHERE serial=? AND ${pending} AND expires_at<=?`).run(serial,Date.now());
   if(db.prepare(`SELECT id FROM remote_enrollment_commands WHERE serial=? AND sent_at IS NOT NULL AND ${pending} LIMIT 1`).get(serial))return null;
   return db.prepare('SELECT id,pin FROM remote_enrollment_commands WHERE serial=? AND sent_at IS NULL AND return_code IS NULL AND expires_at>? ORDER BY id LIMIT 1').get(serial,Date.now())||null;
  },
  dispatch(job){
   const row=validateRemoteJob(job),method=row.method||'fingerprint',setupId=method==='face'?1900000000+(row.id%100000000):null;
   const selectedType=faceType();if(![2,9].includes(selectedType))throw Error('Invalid Face enrollment profile');
   const saved=db.prepare('UPDATE remote_enrollment_commands SET sent_at=?,expires_at=?,face_setup_id=?,face_type=? WHERE id=? AND serial=? AND pin=? AND method=? AND sent_at IS NULL AND return_code IS NULL').run(Date.now(),Date.parse(row.expiresAt),setupId,selectedType,row.id,serial,row.pin,method);
   if(saved.changes!==1)return null;
   if(method==='face')return `C:${setupId}:DATA UPDATE USERINFO PIN=${row.pin}\tName=${row.pin}\tPri=0\n`;
   return `C:${row.id}:ENROLL_FP PIN=${row.pin}\tFID=1\tRETRY=1\tOVERWRITE=2\n`;
  },
  faceCandidate(){
   this.candidate();
   return db.prepare("SELECT id,pin FROM remote_enrollment_commands WHERE serial=? AND method='face' AND sent_at IS NOT NULL AND face_setup_code=0 AND face_command_sent_at IS NULL AND return_code IS NULL AND expires_at>? ORDER BY id LIMIT 1").get(serial,Date.now())||null;
  },
  dispatchFace(job){
   const row=validateRemoteJob(job);if(row.method!=='face')throw Error('Face continuation method changed');
   const saved=db.prepare("SELECT face_type FROM remote_enrollment_commands WHERE id=? AND serial=? AND method='face'").get(row.id,serial);
   if(!saved)return null;
   if(![2,9].includes(saved.face_type))throw Error('Invalid Face enrollment profile');
   const sent=db.prepare("UPDATE remote_enrollment_commands SET face_command_sent_at=?,expires_at=? WHERE id=? AND serial=? AND pin=? AND method='face' AND sent_at IS NOT NULL AND face_setup_code=0 AND face_command_sent_at IS NULL AND return_code IS NULL AND expires_at>?").run(Date.now(),Date.parse(row.expiresAt),row.id,serial,row.pin,Date.now());
   if(sent.changes!==1)return null;
   return `C:${row.id}:ENROLL_BIO TYPE=${saved.face_type}\tPIN=${row.pin}\tCardNo=\tRETRY=3\tOVERWRITE=0${saved.face_type===9?'\tMODE=1':''}\n`;
  },
  cancelFace(id){db.prepare("UPDATE remote_enrollment_commands SET return_code=-998,result_synced=1 WHERE id=? AND serial=? AND method='face' AND face_command_sent_at IS NULL AND return_code IS NULL").run(id,serial);},
  decline(id){db.prepare('UPDATE remote_enrollment_commands SET return_code=-998,result_synced=1 WHERE id=? AND serial=? AND sent_at IS NULL').run(id,serial);},
  acknowledge(id,code,command='ENROLL_FP'){
   if(!Number.isSafeInteger(id)||!Number.isInteger(code)||Math.abs(code)>1000000000)return false;
   if(['DATA','DATA UPDATE'].includes(command)){
    const result=db.prepare("UPDATE remote_enrollment_commands SET face_setup_code=?,return_code=CASE WHEN ?<>0 THEN -1100 ELSE return_code END WHERE face_setup_id=? AND serial=? AND method='face' AND sent_at IS NOT NULL AND face_setup_code IS NULL AND (return_code IS NULL OR return_code=0) AND expires_at>?").run(code,code,id,serial,Date.now());return result.changes===1;
   }
   if(!['ENROLL_FP','ENROLL_BIO'].includes(command)||id<1000000000||id>=1900000000)return false;
   validateEnrollmentResults([{id,returnCode:code}]);
   return db.prepare("UPDATE remote_enrollment_commands SET return_code=? WHERE id=? AND serial=? AND method=? AND sent_at IS NOT NULL AND (method<>'face' OR face_command_sent_at IS NOT NULL) AND return_code IS NULL").run(code,id,serial,command==='ENROLL_BIO'?'face':'fingerprint').changes===1;
  },
  observeUpload(evidence){
   let changed=0;for(const row of evidence)if([2,9].includes(row.type)&&/^[A-Za-z0-9_-]{1,64}$/.test(row.pin||''))changed+=db.prepare("UPDATE remote_enrollment_commands SET face_seen_at=? WHERE serial=? AND pin=? AND face_type=? AND method='face' AND face_command_sent_at IS NOT NULL AND expires_at>? AND face_seen_at IS NULL AND (return_code IS NULL OR return_code=0)").run(Date.now(),serial,row.pin,row.type,Date.now()).changes;
   return changed>0;
  },
  results(){
   this.candidate();return db.prepare("SELECT id,return_code AS returnCode,method FROM remote_enrollment_commands WHERE serial=? AND return_code IS NOT NULL AND result_synced=0 AND (return_code<>0 OR method='fingerprint' OR face_seen_at IS NOT NULL AND face_setup_code=0) ORDER BY id LIMIT 20").all(serial).map(({method,...row})=>({...row,...(method==='face'&&row.returnCode===0?{faceCaptured:true}:{})}));
  },
  confirm(rows){const update=db.prepare('UPDATE remote_enrollment_commands SET result_synced=1 WHERE id=? AND serial=? AND return_code=?');for(const row of rows)update.run(row.id,serial,row.returnCode);},
  diagnostics(){return db.prepare('SELECT id,method,face_type AS faceType,sent_at AS setupSentAt,face_setup_code AS setupReturnCode,face_command_sent_at AS faceCommandSentAt,expires_at AS expiresAt,return_code AS returnCode,face_seen_at IS NOT NULL AS faceUploadSeen,result_synced AS resultSynced FROM remote_enrollment_commands WHERE serial=? ORDER BY id DESC LIMIT 5').all(serial);}
 };
}
