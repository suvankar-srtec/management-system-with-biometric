import test from 'node:test';
import assert from 'node:assert/strict';
import {linkExistingFaceMember} from '../lib/link-existing-face-member.mjs';
const args={serial:'FACE-TEST',memberId:'ME-TEST-03'},target={deviceId:7,memberRecordId:9,eligible:true,faceScanFound:true,conflict:false,linked:false};
function fixture(row=target){
 let transactions=0;
 const sql=(parts,...values)=>Promise.resolve([row].filter(Boolean));
 sql.transaction=async queries=>{transactions++;await Promise.all(queries);return [[],[{device_id:7}],[{id:72,result:'Applied'},{id:73,result:'Applied'}],[{linked:true}]];};
 return {sql,transactions:()=>transactions};
}
test('preview is read-only even when a Face identity is ready to link',async()=>{
 const f=fixture();const result=await linkExistingFaceMember(f.sql,args);
 assert.equal(result.readOnly,true);assert.equal(result.code,'READY_TO_LINK');assert.equal(f.transactions(),0);
});
test('missing assignments, conflicting identity, inactive membership and missing Face proof block writes',async()=>{
 for(const row of [null,{...target,eligible:false},{...target,conflict:true},{...target,faceScanFound:false}]){
  const f=fixture(row),result=await linkExistingFaceMember(f.sql,{...args,apply:true});
  assert.equal(result.readOnly,true);assert.notEqual(result.code,'READY_TO_LINK');assert.equal(f.transactions(),0);
 }
});
test('explicit repair reports mapping and replay results without changing another reader',async()=>{
 const f=fixture(),result=await linkExistingFaceMember(f.sql,{...args,apply:true});
 assert.equal(result.linked,true);assert.equal(result.mappingAdded,true);assert.deepEqual(result.reprocessedScans.map(row=>row.result),['Applied','Applied']);assert.equal(f.transactions(),1);
});
test('invalid targets never reach the database',async()=>{
 await assert.rejects(linkExistingFaceMember(()=>{throw Error('Must not query');},{serial:'bad\n',memberId:args.memberId,apply:true}),/INVALID_LINK_TARGET/);
});
