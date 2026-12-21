import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
export function vaultKey(value=process.env.BIOMETRIC_BACKUP_KEY){
 if(typeof value!=='string'||! /^[a-f0-9]{64}$/i.test(value))throw Error('BACKUP_KEY_UNAVAILABLE');
 return Buffer.from(value,'hex');
}
export function templateSnapshot(value,{serial,pin}){
 if(!value||value.serial!==serial||value.pin!==pin||value.format!=='zk-finger-vx10'||!value.profile||!Array.isArray(value.fingers)||value.fingers.length>10)throw Error('INVALID_TEMPLATE_BACKUP');
 const p=value.profile;
 if(typeof p.name!=='string'||p.name.length>100||typeof p.password!=='string'||p.password.length>100||typeof p.card!=='string'||!/^\d{0,32}$/.test(p.card)||p.privilege!==0||typeof p.enabled!=='boolean')throw Error('UNSUPPORTED_DEVICE_USER');
 const seen=new Set();const fingers=value.fingers.map(f=>{
  if(!f||!Number.isInteger(f.index)||f.index<0||f.index>9||seen.has(f.index)||![0,1,3].includes(f.flag)||!Number.isInteger(f.length)||f.length<1||f.length>32768||typeof f.template!=='string'||f.template.length>65536||! /^[A-Za-z0-9+/=]+$/.test(f.template))throw Error('INVALID_TEMPLATE_BACKUP');
  seen.add(f.index);return {index:f.index,flag:f.flag,length:f.length,template:f.template};
 }).sort((a,b)=>a.index-b.index);
 const snapshot={format:'zk-finger-vx10',serial,pin,profile:{name:p.name,password:p.password,card:p.card,privilege:0,enabled:p.enabled},fingers};
 if(Buffer.byteLength(JSON.stringify(snapshot))>256*1024)throw Error('INVALID_TEMPLATE_BACKUP');
 return snapshot;
}
export const snapshotDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const vaultContext=job=>JSON.stringify([1,job.admin_id,job.location_id,job.device_id,job.pin,job.subject_kind,job.subject_id]);
export function sealTemplate(snapshot,context,key=vaultKey()){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(context));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(snapshot),'utf8'),cipher.final()]);
 return Buffer.concat([Buffer.from([1]),iv,cipher.getAuthTag(),ciphertext]).toString('hex');
}
export function openTemplate(encoded,context,key=vaultKey()){
 if(typeof encoded!=='string'||encoded.length>600000||! /^[a-f0-9]+$/.test(encoded)||encoded.length%2)throw Error('INVALID_TEMPLATE_BACKUP');
 const envelope=Buffer.from(encoded,'hex');if(envelope.length<30||envelope[0]!==1)throw Error('INVALID_TEMPLATE_BACKUP');
 const decipher=createDecipheriv('aes-256-gcm',key,envelope.subarray(1,13));decipher.setAAD(Buffer.from(context));decipher.setAuthTag(envelope.subarray(13,29));
 const plain=Buffer.concat([decipher.update(envelope.subarray(29)),decipher.final()]);
 try{return JSON.parse(plain.toString('utf8'));}finally{plain.fill(0);}
}
