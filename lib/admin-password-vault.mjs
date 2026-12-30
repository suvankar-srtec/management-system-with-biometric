import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
const context=(id,hash)=>Buffer.from(JSON.stringify(['admin-password-v1',id,hash]));
function key(){const value=process.env.ADMIN_PASSWORD_VAULT_KEY;if(!/^[a-f0-9]{64}$/i.test(value||''))throw Error('ADMIN_PASSWORD_VAULT_UNAVAILABLE');return Buffer.from(value,'hex');}
export const adminPasswordVaultConfigured=()=>process.env.ADMIN_PASSWORD_VAULT_KEY!==undefined;
export function sealAdminPassword(password,id,hash){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);cipher.setAAD(context(id,hash));
 const encrypted=Buffer.concat([cipher.update(password,'utf8'),cipher.final()]);return Buffer.concat([Buffer.from([1]),iv,cipher.getAuthTag(),encrypted]).toString('hex');
}
export function openAdminPassword(encoded,id,hash){
 if(typeof encoded!=='string'||!/^[a-f0-9]+$/.test(encoded)||encoded.length%2||encoded.length>20000)throw Error('INVALID_ADMIN_PASSWORD_COPY');
 const bytes=Buffer.from(encoded,'hex');if(bytes.length<30||bytes[0]!==1)throw Error('INVALID_ADMIN_PASSWORD_COPY');
 const decipher=createDecipheriv('aes-256-gcm',key(),bytes.subarray(1,13));decipher.setAAD(context(id,hash));decipher.setAuthTag(bytes.subarray(13,29));
 const clear=Buffer.concat([decipher.update(bytes.subarray(29)),decipher.final()]);try{return clear.toString('utf8');}finally{clear.fill(0);}
}
