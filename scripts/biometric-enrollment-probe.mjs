// Opt-in, local operator diagnostic. No enrollment commands are enabled by default.
import {readFileSync,writeFileSync} from 'node:fs';
export function enrollmentProbe(path,serial){
 const read=()=>{try{const row=JSON.parse(readFileSync(path,'utf8'));if(row.serial!==serial||!/^(?:9\d{5}|ME-TEST-\d{2})$/.test(row.pin)||!Number.isInteger(row.id)||row.id<1900000000||row.id>1999999999||!['query','enroll','create','remove'].includes(row.action)||['create','remove'].includes(row.action)&&(!/^ME-TEST-\d{2}$/.test(row.pin)||row.testOnly!==true)||!Number.isFinite(row.expiresAt)||row.expiresAt<Date.now())return null;return row;}catch{return null;}};
 const save=row=>writeFileSync(path,JSON.stringify(row,null,2));
 return {
  next(){const row=read();if(!row||row.state!=='queued')return null;row.state='sent';row.sentAt=new Date().toISOString();save(row);const text=row.action==='query'?`DATA QUERY USERINFO PIN=${row.pin}`:row.action==='create'?`DATA UPDATE USERINFO PIN=${row.pin}\tName=ID Format Test`:row.action==='remove'?`DATA DELETE USERINFO PIN=${row.pin}`:`ENROLL_FP PIN=${row.pin}\tFID=1\tRETRY=1\tOVERWRITE=2`;return `C:${row.id}:${text}\n`;},
  acknowledge(id,code,command){const row=read();if(!row||row.id!==id||row.state!=='sent'||command!==(row.action==='enroll'?'ENROLL_FP':'DATA'))return false;row.state='acknowledged';row.returnCode=code;row.acknowledgedAt=new Date().toISOString();save(row);return true;},
  expectsUserInfo(){const row=read();return !!row&&row.action==='query'&&['sent','acknowledged'].includes(row.state);},
  observe(line){const row=read();if(!row||row.action!=='query')return;const pin=line.match(/\bPIN=([A-Za-z0-9_-]+)/i)?.[1];if(pin!==row.pin)return;const name=line.match(/(?:^|\t)Name=([^\t\r\n]*)/i)?.[1];row.userFound=true;row.namePresent=!!name?.trim();save(row);},
  status(){const row=read();if(!row)return null;return {id:row.id,action:row.action,state:row.state,returnCode:row.returnCode,userFound:row.userFound===true};}
 };
}
