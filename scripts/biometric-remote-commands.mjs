import {validateRemoteJob,validateEnrollmentResults} from '../lib/biometric-remote-enrollment.mjs';
export function remoteEnrollmentStore(db,serial){
 db.exec(`CREATE TABLE IF NOT EXISTS remote_enrollment_commands(id INTEGER PRIMARY KEY,serial TEXT NOT NULL,pin TEXT NOT NULL,expires_at INTEGER NOT NULL,sent_at INTEGER,return_code INTEGER,result_synced INTEGER NOT NULL DEFAULT 0)`);
 return {
  receive(jobs){if(!Array.isArray(jobs)||jobs.length>20)throw Error('Invalid enrollment batch');const rows=jobs.map(validateRemoteJob),insert=db.prepare('INSERT INTO remote_enrollment_commands(id,serial,pin,expires_at) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING');for(const row of rows)insert.run(row.id,serial,row.pin,Date.parse(row.expiresAt));},
  candidate(){db.prepare('UPDATE remote_enrollment_commands SET return_code=-999 WHERE serial=? AND return_code IS NULL AND expires_at<=?').run(serial,Date.now());if(db.prepare('SELECT id FROM remote_enrollment_commands WHERE serial=? AND sent_at IS NOT NULL AND return_code IS NULL LIMIT 1').get(serial))return null;return db.prepare('SELECT id,pin FROM remote_enrollment_commands WHERE serial=? AND sent_at IS NULL AND return_code IS NULL AND expires_at>? ORDER BY id LIMIT 1').get(serial,Date.now())||null;},
  dispatch(job){const row=validateRemoteJob(job);const saved=db.prepare('UPDATE remote_enrollment_commands SET sent_at=?,expires_at=? WHERE id=? AND serial=? AND pin=? AND sent_at IS NULL AND return_code IS NULL').run(Date.now(),Date.parse(row.expiresAt),row.id,serial,row.pin);return saved.changes===1?`C:${row.id}:ENROLL_FP PIN=${row.pin}\tFID=1\tRETRY=1\tOVERWRITE=2\n`:null;},
  decline(id){db.prepare('UPDATE remote_enrollment_commands SET return_code=-998,result_synced=1 WHERE id=? AND serial=? AND sent_at IS NULL').run(id,serial);},
  acknowledge(id,code){validateEnrollmentResults([{id,returnCode:code}]);return db.prepare('UPDATE remote_enrollment_commands SET return_code=? WHERE id=? AND serial=? AND sent_at IS NOT NULL AND return_code IS NULL').run(code,id,serial).changes===1;},
  results(){this.candidate();return db.prepare('SELECT id,return_code AS returnCode FROM remote_enrollment_commands WHERE serial=? AND return_code IS NOT NULL AND result_synced=0 ORDER BY id LIMIT 20').all(serial);},
  confirm(rows){const update=db.prepare('UPDATE remote_enrollment_commands SET result_synced=1 WHERE id=? AND serial=? AND return_code=?');for(const row of rows)update.run(row.id,serial,row.returnCode);}
 };
}
