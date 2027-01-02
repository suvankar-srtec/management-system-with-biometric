import test from 'node:test';
import assert from 'node:assert/strict';
import {receiverOptions} from '../scripts/biometric-receiver-options.mjs';
test('Face readers negotiate unified Face data while other readers keep attendance-only options',()=>{
 const face=receiverOptions('TEST',{capabilities:{methods:{face:true}}});
 for(const line of ['PushOptionsFlag=1','PushProtVer=2.4.1','BioDataFun=1','VisilightFun=1','TransTables=ATTLOG,BIODATA'])assert.ok(face.split('\n').includes(line));
 assert.doesNotMatch(face,/BIODATAStamp=0|DELETE|SET OPTION|REBOOT/);
 for(const supported of [false,null,undefined]){
  const other=receiverOptions('TEST',{capabilities:{methods:{face:supported}}});
  assert.match(other,/TransTables=ATTLOG\n/);assert.doesNotMatch(other,/BioDataFun|VisilightFun|PushProtVer/);
 }
});
