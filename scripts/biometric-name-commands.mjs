import {validateNameUpdate,validateNameResults} from '../lib/biometric-name-sync.mjs';
export function nameCommandStore(db,serial){
 db.exec(`CREATE TABLE IF NOT EXISTS name_commands(id INTEGER PRIMARY KEY,serial TEXT NOT NULL,pin TEXT NOT NULL,name TEXT NOT NULL,sent_at INTEGER,attempts INTEGER NOT NULL DEFAULT 0,return_code INTEGER,result_synced INTEGER NOT NULL DEFAULT 0)`);
 if(!db.prepare('PRAGMA table_info(name_commands)').all().some(row=>row.name==='enabled'))db.exec('ALTER TABLE name_commands ADD COLUMN enabled INTEGER');
 return {
  receive(updates){if(!Array.isArray(updates)||updates.length>20)throw Error('Invalid name command batch');const rows=updates.map(validateNameUpdate);const insert=db.prepare(`INSERT INTO name_commands(id,serial,pin,name,enabled) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,enabled=excluded.enabled,sent_at=NULL,attempts=0,return_code=NULL,result_synced=0 WHERE name_commands.serial=excluded.serial AND name_commands.pin=excluded.pin AND (name_commands.name<>excluded.name OR name_commands.enabled IS NOT excluded.enabled OR name_commands.result_synced=1)`);for(const row of rows){db.prepare('UPDATE name_commands SET return_code=-998,result_synced=1 WHERE serial=? AND pin=? AND id<? AND return_code IS NULL').run(serial,row.pin,row.id);insert.run(row.id,serial,row.pin,row.name,row.enabled===undefined?null:Number(row.enabled));}},
  next(){
   const now=Date.now();db.prepare('UPDATE name_commands SET return_code=-999 WHERE serial=? AND return_code IS NULL AND attempts>=5 AND sent_at<?').run(serial,now-30000);
   const row=db.prepare('SELECT * FROM name_commands WHERE serial=? AND return_code IS NULL AND (sent_at IS NULL OR sent_at<?) ORDER BY id LIMIT 1').get(serial,now-30000);
   if(!row)return null;
   db.prepare('UPDATE name_commands SET sent_at=?,attempts=attempts+1 WHERE id=? AND serial=?').run(now,row.id,serial);
   return `C:${row.id}:DATA UPDATE USERINFO PIN=${row.pin}\tName=${row.name}${row.enabled===null?'':'\tPri='+(row.enabled?0:1)}\n`;
  },
  acknowledge(id,returnCode){validateNameResults([{id,returnCode}]);return db.prepare('UPDATE name_commands SET return_code=? WHERE id=? AND serial=? AND sent_at IS NOT NULL AND return_code IS NULL').run(returnCode,id,serial).changes===1;},
  results(){return db.prepare('SELECT id,return_code AS returnCode FROM name_commands WHERE serial=? AND return_code IS NOT NULL AND result_synced=0 ORDER BY id LIMIT 20').all(serial);},
  confirm(results){const update=db.prepare('UPDATE name_commands SET result_synced=1 WHERE id=? AND serial=? AND return_code=?');for(const row of results)update.run(row.id,serial,row.returnCode);}
 };
}
