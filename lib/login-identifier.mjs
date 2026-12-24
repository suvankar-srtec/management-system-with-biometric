import {normalizeEmail} from './email-otp.mjs';
import {normalizeWhatsAppPhone} from './whatsapp.mjs';
export function loginIdentifier(value,{recovery=false}={}){
 const text=typeof value==='string'?value.trim():'';
 if(text.includes('@')){const email=normalizeEmail(text);if(email)return {email};throw Error('Enter a valid email address.');}
 if(/^[+0-9 ()-]+$/.test(text)){const phone=normalizeWhatsAppPhone(text,'IN');if(phone)return {phone,country:'IN'};throw Error('Enter a valid mobile number, including the country code if outside India.');}
 if(!recovery&&/^[A-Za-z0-9-]{1,100}$/.test(text))return {userId:text};
 throw Error(recovery?'Enter your registered email address or mobile number.':'Enter your email address, mobile number or User ID.');
}
