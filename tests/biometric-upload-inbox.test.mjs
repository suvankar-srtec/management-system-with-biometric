import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve,sep} from 'node:path';
import {biometricUploadInbox} from '../scripts/biometric-upload-inbox.mjs';
function fixture(){const directory=mkdtempSync(join(tmpdir(),'biometric-inbox-')),databasePath=join(directory,'test.sqlite'),keyPath=join(directory,'test.key'),db=new DatabaseSync(databasePath);return {db,keyPath,databasePath,close(){db.close();assert.ok(resolve(directory).startsWith(resolve(tmpdir())+sep));rmSync(directory,{recursive:true,force:true});}};}
const payload=Buffer.from('BIODATA Pin=TEST\tType=9\tTmp=synthetic-private-template\n');
test('biometric uploads are encrypted, verified and deduplicated before acknowledgement',()=>{
 const f=fixture();try{let inbox=biometricUploadInbox(f.db,{serial:'TEST',keyPath:f.keyPath});assert.deepEqual(inbox.store(payload),{records:1,duplicate:false});assert.equal(readFileSync(f.databasePath).includes(Buffer.from('synthetic-private-template')),false);assert.equal(readFileSync(f.keyPath).length,32);
  inbox=biometricUploadInbox(f.db,{serial:'TEST',keyPath:f.keyPath});assert.deepEqual(inbox.store(payload),{records:1,duplicate:true});assert.deepEqual({...inbox.status()},{uploads:1,bytes:payload.length});
 }finally{f.close();}
});
test('missing or replaced keys never result in an acknowledgement of unreadable biometric data',()=>{
 const f=fixture();try{const inbox=biometricUploadInbox(f.db,{serial:'TEST',keyPath:f.keyPath});inbox.store(payload);writeFileSync(f.keyPath,Buffer.alloc(32));assert.throws(()=>inbox.store(payload),/BIOMETRIC_INBOX_CORRUPT/);rmSync(f.keyPath);assert.throws(()=>inbox.store(payload),/BIOMETRIC_INBOX_KEY_UNAVAILABLE/);assert.equal(inbox.status().uploads,1);}finally{f.close();}
});
test('oversized uploads and a full inbox fail without claiming data was saved',()=>{
 const f=fixture();try{const inbox=biometricUploadInbox(f.db,{serial:'TEST',keyPath:f.keyPath,maxBytes:payload.length});inbox.store(payload);assert.throws(()=>inbox.store(Buffer.from('second private record')),/BIOMETRIC_INBOX_FULL/);assert.throws(()=>inbox.store(Buffer.alloc(1024*1024+1)),/BIOMETRIC_UPLOAD_TOO_LARGE/);assert.equal(inbox.status().uploads,1);}finally{f.close();}
});
