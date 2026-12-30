import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdmsTransport} from '../scripts/biometric-adms-transport.mjs';

test('access inspection reads only one user and never returns credentials or templates',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:1,timeout:500});
 try{const result=transport.invoke({serial:'TEST',pin:'ME-TEST-01',action:'inspect-access'});const command=transport.next();assert.match(command,/DATA QUERY USERINFO PIN=ME-TEST-01/);assert.doesNotMatch(command,/UPDATE|DELETE|FINGERTMP/);const id=Number(command.match(/^C:(\d+):/)[1]);transport.observe('USER PIN=ME-TEST-01\tName=Private\tPri=1\tPasswd=secret\tCard=12345\tEndDatetime=2026-12-29','USERINFO');transport.acknowledge(id,0,'DATA');assert.deepEqual(await result,{exists:true,settings:{pri:'1',enddatetime:'2026-12-29'}});}finally{transport.stop();}
});

test('targeted member validity writes dates and time-validity mode, then reads them back',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:1,timeout:500}),writes=[];let updated=false;
 const timer=setInterval(()=>{for(const line of (transport.next()||'').trim().split('\n').filter(Boolean)){const [,id,text]=/^C:(\d+):(.*)$/.exec(line);if(text.startsWith('DATA UPDATE')){writes.push(text);updated=true;}else transport.observe('USER PIN=ME-TEST-01\tPri=1\tValid='+(updated?'1\tStartDatetime=2026-12-29 00:00:00\tEndDatetime=2026-12-29 23:59:59':'0\tStartDatetime=0\tEndDatetime=0'),'USERINFO');transport.acknowledge(Number(id),0,'DATA');}},2);
 try{const result=await transport.invoke({serial:'TEST',pin:'ME-TEST-01',action:'set-member-validity',from:'2026-12-29',to:'2026-12-29'});assert.equal(writes.length,1);assert.equal(writes[0],'DATA UPDATE USERINFO PIN=ME-TEST-01\tPri=0\tValid=1\tStartDatetime=2026-12-29 00:00:00\tEndDatetime=2026-12-29 23:59:59');assert.doesNotMatch(writes[0],/DELETE|TMP|Passwd|Card=/);assert.equal(result.settings.valid,'1');assert.equal(result.settings.enddatetime,'2026-12-29 23:59:59');}finally{clearInterval(timer);transport.stop();}
});

test('validity updates reject malformed dates and staff IDs before issuing commands',async()=>{
 const transport=createAdmsTransport({serial:'TEST'});try{for(const patch of [{pin:'EM-TEST-01'},{from:'2026-02-30'},{to:'2026-01-01'}])await assert.rejects(transport.invoke({serial:'TEST',pin:'ME-TEST-01',action:'set-member-validity',from:'2026-12-29',to:'2026-12-29',...patch}),/INVALID_MEMBER_VALIDITY/);assert.equal(transport.next(),null);}finally{transport.stop();}
});
const snapshot={format:'zk-finger-vx10',serial:'TEST',pin:'ME-TEST-01',profile:{name:'Test Person',password:'',card:'0',privilege:0,enabled:true},fingers:[{index:1,flag:1,length:4,template:'dGVz'}]};
test('missing fingerprint code is accepted only when a successful user query also confirms absence',async()=>{
 for(const present of [false,true]){const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500});try{const result=transport.invoke({serial:'TEST',pin:snapshot.pin,action:'export'});const lines=transport.next().trim().split('\n');if(present)transport.observe('USER PIN=ME-TEST-01\tName=Member\tPri=0\tCard=0','USERINFO');for(const line of lines)transport.acknowledge(Number(line.match(/^C:(\d+):/)[1]),line.includes('FINGERTMP')?-10:0,'DATA');if(present)await assert.rejects(result,/ADMS_COMMAND_REJECTED/);else assert.deepEqual(await result,{ok:true,exists:false,snapshot:null});}finally{transport.stop();}}
});
test('a rejected user query is never interpreted as proof of absence',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:1,timeout:500});try{const result=transport.invoke({serial:'TEST',pin:snapshot.pin,action:'export'});const line=transport.next().trim().split('\n')[0];transport.acknowledge(Number(line.match(/^C:(\d+):/)[1]),-10,'DATA');await assert.rejects(result,/ADMS_COMMAND_REJECTED/);}finally{transport.stop();}
});
test('retransmitted identical fingerprint records are deduplicated but conflicting records stop export',async()=>{
 for(const conflict of [false,true]){const transport=createAdmsTransport({serial:'TEST',quiet:1,timeout:500});try{const result=transport.invoke({serial:'TEST',pin:snapshot.pin,action:'export'});const batch=transport.next();transport.observe('USER PIN=ME-TEST-01\tName=Member\tPri=0\tCard=0','USERINFO');for(const template of ['dGVz',conflict?'YWJj':'dGVz'])transport.observe('FP PIN=ME-TEST-01\tFID=1\tValid=1\tTMP='+template,'FINGERTMP');for(const line of batch.trim().split('\n'))transport.acknowledge(Number(line.match(/^C:(\d+):/)[1]),0,'DATA');if(conflict)await assert.rejects(result,/ADMS_FINGERPRINT_QUERY_CONFLICT/);else assert.equal((await result).snapshot.fingers.length,1);}finally{transport.stop();}}
});
test('expiry backup accepts the app-set inactive flag only for member IDs and still rejects administrators',async()=>{
 for(const [pin,pri,allowed] of [['ME-TEST-01',1,true],['EM-TEST-01',1,false],['ME-TEST-01',14,false]]){const transport=createAdmsTransport({serial:'TEST',quiet:1,timeout:500});try{const result=transport.invoke({serial:'TEST',pin,action:'export',allowInactiveMember:true});const commands=transport.next().trim().split('\n');transport.observe(`USER PIN=${pin}\tName=Member\tPri=${pri}\tPasswd=\tCard=0`,'USERINFO');transport.observe(`FP PIN=${pin}\tFID=1\tValid=1\tSize=4\tTMP=dGVz`,'FINGERTMP');for(const command of commands)transport.acknowledge(Number(command.match(/^C:(\d+):/)[1]),0,'DATA');if(allowed)assert.equal((await result).snapshot.profile.privilege,0);else await assert.rejects(result,/PRIVILEGED_DEVICE_USER/);}finally{transport.stop();}}
});
test('source profile and fingerprints are queried in one device poll while retaining independent acknowledgements',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500});
 try{const exported=transport.invoke({action:'export',serial:'TEST',pin:snapshot.pin});const batch=transport.next();assert.match(batch,/DATA QUERY USERINFO/);assert.match(batch,/DATA QUERY FINGERTMP/);let resolved=false;exported.then(()=>{resolved=true;});
  const commands=batch.trim().split('\n').map(line=>Number(/^C:(\d+):/.exec(line)[1]));
  transport.observe('USER PIN=ME-TEST-01\tName=Test Person\tPri=0\tPasswd=\tCard=0','OPERLOG');transport.observe('FP PIN=ME-TEST-01\tFID=1\tValid=1\tSize=4\tTMP=dGVz','OPERLOG');
  transport.acknowledge(commands[0],0,'DATA');await new Promise(resolve=>setTimeout(resolve,6));assert.equal(resolved,false);transport.acknowledge(commands[1],0,'DATA');assert.equal((await exported).snapshot.fingers.length,1);
 }finally{transport.stop();}
});
function device(transport,{present=false,reject=false,alterReadback=false,ignoreDelete=false}={}){
 let user=present,fp=present;const writes=[],queries=[];
 const timer=setInterval(()=>{const batch=transport.next();if(!batch)return;for(const line of batch.trimEnd().split('\n')){
  const [,id,text]=/^C:(\d+):(.*)$/.exec(line);
  if(text.startsWith('DATA QUERY '))queries.push(text);
  if(text.startsWith('DATA QUERY USERINFO')&&user)transport.observe('USER PIN=ME-TEST-01\tName=Test Person\tPri=0\tPasswd=\tCard=0000','OPERLOG');
  if(text.startsWith('DATA QUERY FINGERTMP')&&fp)transport.observe('FP PIN=ME-TEST-01\tFID=1\tValid=1\tSize=4\tTMP='+(alterReadback?'YmFk':'dGVz'),'OPERLOG');
  if(text.startsWith('DATA UPDATE USERINFO')){user=true;writes.push('user');}
  if(text.startsWith('DATA UPDATE FINGERTMP')){fp=true;writes.push('finger');}
  if(text.startsWith('DATA DELETE USERINFO')){if(!ignoreDelete){user=false;fp=false;}writes.push('delete');}
  transport.acknowledge(Number(id),reject?-1002:0,text.split(' ').slice(0,2).join(' '));
 }},2);
 return {writes,queries,stop(){clearInterval(timer);transport.stop();}};
}
test('cloud restoration writes the same User ID and verifies the exact fingerprint read-back',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport);
 try{assert.deepEqual(await transport.invoke({action:'restore',serial:'TEST',pin:snapshot.pin,snapshot}),{ok:true,restored:true});assert.deepEqual(emulator.writes,['user','finger']);}finally{emulator.stop();}
});
test('a command acknowledgement alone cannot confirm a mismatched fingerprint',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{alterReadback:true});
 try{await assert.rejects(transport.invoke({action:'restore',serial:'TEST',pin:snapshot.pin,snapshot}),/DEVICE_RESTORE_NOT_CONFIRMED/);}finally{emulator.stop();}
});
test('unsupported device queries fail before any fingerprint update',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{reject:true});
 try{await assert.rejects(transport.invoke({action:'restore',serial:'TEST',pin:snapshot.pin,snapshot}),/ADMS_COMMAND_REJECTED/);assert.deepEqual(emulator.writes,[]);}finally{emulator.stop();}
});

test('an exact existing fingerprint is verified without unnecessary device rewrites',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{present:true});
 try{assert.equal((await transport.invoke({action:'restore',serial:'TEST',pin:snapshot.pin,snapshot})).restored,true);assert.deepEqual(emulator.writes,[]);}finally{emulator.stop();}
});

test('cloud deletion removes the matching user and confirms absence by querying again',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{present:true});
 try{assert.equal((await transport.invoke({action:'remove',serial:'TEST',pin:snapshot.pin,snapshot})).removed,true);assert.deepEqual(emulator.writes,['delete']);assert.equal((await transport.invoke({action:'export',serial:'TEST',pin:snapshot.pin})).exists,false);}finally{emulator.stop();}
});

test('a successful delete acknowledgement cannot hide a user still present on the device',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{present:true,ignoreDelete:true});
 try{await assert.rejects(transport.invoke({action:'remove',serial:'TEST',pin:snapshot.pin,snapshot}),/DEVICE_DELETE_NOT_CONFIRMED/);}finally{emulator.stop();}
});

test('changed fingerprints are never deleted using a different saved snapshot',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{present:true,alterReadback:true});
 try{await assert.rejects(transport.invoke({action:'remove',serial:'TEST',pin:snapshot.pin,snapshot}),/DEVICE_USER_CHANGED/);assert.deepEqual(emulator.writes,[]);}finally{emulator.stop();}
});

test('a fresh same-transport export avoids duplicate reads but still verifies deletion',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{present:true});
 try{const result=await transport.invoke({action:'export',serial:'TEST',pin:snapshot.pin});assert.match(result.removalReceipt,/^[a-f0-9]{64}$/);await transport.invoke({action:'remove',serial:'TEST',pin:snapshot.pin,snapshot,removalReceipt:result.removalReceipt});assert.equal(emulator.queries.length,4);assert.deepEqual(emulator.writes,['delete']);}finally{emulator.stop();}
});

test('expired, foreign and invalidated export receipts force fresh reads before deletion',async()=>{
 for(const mode of ['expired','foreign','notification','cancelled']){
  let time=1000;const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500,now:()=>time}),emulator=device(transport,{present:true});
  try{const result=await transport.invoke({action:'export',serial:'TEST',pin:snapshot.pin});if(mode==='expired')time+=5001;if(mode==='notification')transport.observe('USER PIN=ME-TEST-01','OPERLOG');if(mode==='cancelled')transport.cancel();await transport.invoke({action:'remove',serial:'TEST',pin:snapshot.pin,snapshot,removalReceipt:mode==='foreign'?'0'.repeat(64):result.removalReceipt});assert.equal(emulator.queries.length,6,mode);}finally{emulator.stop();}
 }
});

test('the fast deletion path still rejects a successful acknowledgement when the user remains',async()=>{
 const transport=createAdmsTransport({serial:'TEST',quiet:2,timeout:500}),emulator=device(transport,{present:true,ignoreDelete:true});
 try{const result=await transport.invoke({action:'export',serial:'TEST',pin:snapshot.pin});await assert.rejects(transport.invoke({action:'remove',serial:'TEST',pin:snapshot.pin,snapshot,removalReceipt:result.removalReceipt}),/DEVICE_DELETE_NOT_CONFIRMED/);}finally{emulator.stop();}
});
