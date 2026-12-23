import {createHash} from 'node:crypto';
import {sealTemplate,openTemplate} from './biometric-template-vault.mjs';
export const receiverTokenHash=token=>createHash('sha256').update(token).digest('hex');
const context=(serial,hash)=>JSON.stringify(['receiver-config-v1',serial,hash]);
export function sealReceiverConfig(serial,token){
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||'')||!/^[a-f0-9]{64}$/.test(token||''))throw Error('INVALID_RECEIVER_CONFIG');
 const origin=new URL(process.env.BIOMETRIC_APP_ORIGIN||'https://srtecbiometric.vercel.app');
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('INVALID_RECEIVER_ORIGIN');
 return sealTemplate({serial,token,url:new URL('/api/biometric-sync',origin).href},context(serial,receiverTokenHash(token)));
}
export function openReceiverConfig(row){
 const config=openTemplate(row.receiver_config_ciphertext,context(row.serial,row.token_hash));
 if(config.serial!==row.serial||!/^[a-f0-9]{64}$/.test(config.token||'')||receiverTokenHash(config.token)!==row.token_hash)throw Error('INVALID_RECEIVER_CONFIG');
 const url=new URL(config.url);if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/api/biometric-sync'||url.search||url.hash)throw Error('INVALID_RECEIVER_CONFIG');
 return {serial:config.serial,url:url.href,token:config.token};
}
