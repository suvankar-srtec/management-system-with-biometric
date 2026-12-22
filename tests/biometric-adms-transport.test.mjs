import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdmsTransport} from '../scripts/biometric-adms-transport.mjs';
const snapshot={format:'zk-finger-vx10',serial:'TEST',pin:'ME-TEST-01',profile:{name:'Test Person',password:'',card:'0',privilege:0,enabled:true},fingers:[{index:1,flag:1,length:4,template:'dGVz'}]};
function device(transport,{present=false,reject=false,alterReadback=false}={}){
 let user=present,fp=present;const writes=[];
 const timer=setInterval(()=>{const batch=transport.next();if(!batch)return;for(const line of batch.trimEnd().split('\n')){
  const [,id,text]=/^C:(\d+):(.*)$/.exec(line);
  if(text.startsWith('DATA QUERY USERINFO')&&user)transport.observe('USER PIN=ME-TEST-01\tName=Test Person\tPri=0\tPasswd=\tCard=0000','OPERLOG');
  if(text.startsWith('DATA QUERY FINGERTMP')&&fp)transport.observe('FP PIN=ME-TEST-01\tFID=1\tValid=1\tSize=4\tTMP='+(alterReadback?'YmFk':'dGVz'),'OPERLOG');
  if(text.startsWith('DATA UPDATE USERINFO')){user=true;writes.push('user');}
  if(text.startsWith('DATA UPDATE FINGERTMP')){fp=true;writes.push('finger');}
  transport.acknowledge(Number(id),reject?-1002:0,text.split(' ').slice(0,2).join(' '));
 }},2);
 return {writes,stop(){clearInterval(timer);transport.stop();}};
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
