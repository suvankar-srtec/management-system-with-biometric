import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';

// Retain newer firmware uploads before acknowledging them. They are not yet
// interpreted as verified enrollment or as a cross-device template format.
export function biometricUploadInbox(db,{serial,keyPath,maxBytes=64*1024*1024}){
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||''))throw Error('INVALID_BIOMETRIC_INBOX');
 db.exec('CREATE TABLE IF NOT EXISTS biometric_upload_inbox(serial TEXT NOT NULL,digest TEXT NOT NULL,ciphertext BLOB NOT NULL,bytes INTEGER NOT NULL,records INTEGER NOT NULL,received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(serial,digest))');
 const aad=digest=>Buffer.from(JSON.stringify(['adms-biometric-inbox-v1',serial,'BIODATA',digest]));
 function key(){
  let value;try{value=readFileSync(keyPath);}catch(error){
   if(error.code!=='ENOENT'||db.prepare('SELECT count(*) AS count FROM biometric_upload_inbox').get().count>0)throw Error('BIOMETRIC_INBOX_KEY_UNAVAILABLE');
   try{writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw Error('BIOMETRIC_INBOX_KEY_UNAVAILABLE');}
   value=readFileSync(keyPath);
  }
  if(value.length!==32)throw Error('BIOMETRIC_INBOX_KEY_UNAVAILABLE');return value;
 }
 function open(envelope,digest,secret){
  const bytes=Buffer.from(envelope);if(bytes.length<29||bytes[0]!==1)throw Error('BIOMETRIC_INBOX_CORRUPT');
  const decipher=createDecipheriv('aes-256-gcm',secret,bytes.subarray(1,13));decipher.setAAD(aad(digest));decipher.setAuthTag(bytes.subarray(13,29));
  try{return Buffer.concat([decipher.update(bytes.subarray(29)),decipher.final()]);}catch{throw Error('BIOMETRIC_INBOX_CORRUPT');}
 }
 return {
  store(payload){
   if(!Buffer.isBuffer(payload)||payload.length>1024*1024)throw Error('BIOMETRIC_UPLOAD_TOO_LARGE');
   const records=payload.toString('utf8').split(/\r?\n/).filter(line=>line.trim()).length;
   if(records>10000)throw Error('BIOMETRIC_UPLOAD_TOO_LARGE');if(!records)return {records:0,duplicate:false};
   const secret=key(),digest=createHash('sha256').update(payload).digest('hex');
   try{
    const existing=db.prepare('SELECT ciphertext,records FROM biometric_upload_inbox WHERE serial=? AND digest=?').get(serial,digest);
    if(existing){const restored=open(existing.ciphertext,digest,secret);try{if(!restored.equals(payload))throw Error('BIOMETRIC_INBOX_CORRUPT');}finally{restored.fill(0);}return {records:existing.records,duplicate:true};}
    const used=db.prepare('SELECT COALESCE(sum(bytes),0) AS bytes FROM biometric_upload_inbox WHERE serial=?').get(serial).bytes;
    if(used+payload.length>maxBytes)throw Error('BIOMETRIC_INBOX_FULL');
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);cipher.setAAD(aad(digest));
    const encrypted=Buffer.concat([cipher.update(payload),cipher.final()]),envelope=Buffer.concat([Buffer.from([1]),iv,cipher.getAuthTag(),encrypted]);
    db.prepare('INSERT INTO biometric_upload_inbox(serial,digest,ciphertext,bytes,records) VALUES(?,?,?,?,?)').run(serial,digest,envelope,payload.length,records);
    const saved=db.prepare('SELECT ciphertext FROM biometric_upload_inbox WHERE serial=? AND digest=?').get(serial,digest),restored=open(saved.ciphertext,digest,secret);
    try{if(!restored.equals(payload))throw Error('BIOMETRIC_INBOX_CORRUPT');}finally{restored.fill(0);}
    return {records,duplicate:false};
   }finally{secret.fill(0);}
  },
  status(){return db.prepare('SELECT count(*) AS uploads,COALESCE(sum(bytes),0) AS bytes FROM biometric_upload_inbox WHERE serial=?').get(serial);}
 };
}
