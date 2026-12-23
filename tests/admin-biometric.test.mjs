process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAdminBiometric,prepareAdminBiometricWrite,createAdminWithBiometric} from '../lib/admin-biometric.mjs';
const draft={mode:'new',name:'Front entrance',serial:'TEST123',enabled:true,locationName:'City branch'};
test('new devices enable remote enrollment for both existing and automatically created branches',async()=>{
 for(const locationId of [null,3]){
  let insert;
  const sql=(parts,...values)=>{const text=parts.join('?');if(text.startsWith('SELECT'))return Promise.resolve([{id:3}]);insert=text;return {text,values};};
  await prepareAdminBiometricWrite(sql,8,{...draft,locationId});
  assert.match(insert,/receiver_config_ciphertext,remote_enrollment_enabled\)/);assert.match(insert,/TRUE FROM (?:branch|gym_locations)/);
 }
});
test('optional admin device settings validate serial, branch and editable fields',()=>{
 assert.equal(parseAdminBiometric(''),null);assert.deepEqual(parseAdminBiometric(JSON.stringify(draft),{creating:true}),{...draft,locationId:null});
 for(const invalid of [{...draft,serial:'bad serial'},{...draft,locationName:'Main location'},{...draft,locationId:'bad'},{...draft,locationId:'0'},{...draft,enabled:'true'},{...draft,name:''}])assert.throws(()=>parseAdminBiometric(invalid),error=>error.code==='BIOMETRIC_SETUP_INVALID');
 assert.throws(()=>parseAdminBiometric({...draft,mode:'existing',deviceId:1},{creating:true}));
 assert.throws(()=>parseAdminBiometric({...draft,locationId:5},{creating:true}));
});
test('edit cannot write a device or branch belonging to another company',async()=>{
 let calls=0;const sql=async(strings,...values)=>{calls++;assert.match(strings.join('?'),/admin_id=/);assert.equal(values.at(-1),8);return [];};
 await assert.rejects(()=>prepareAdminBiometricWrite(sql,8,{mode:'existing',deviceId:99,name:'Foreign',enabled:true}),/does not belong/);
 await assert.rejects(()=>prepareAdminBiometricWrite(sql,8,{...draft,locationId:99}),/branch belonging/);assert.equal(calls,2);
});
test('new admin, subscription, branch and device are queued in one transaction',async()=>{
 let transactions=0;
 const sql=(strings,...values)=>{const text=strings.join('?');if(text.includes('nextval'))return Promise.resolve([{id:33}]);return {text,values};};
 sql.transaction=async queries=>{transactions++;assert.equal(queries.length,3);assert.match(queries[0].text,/INSERT INTO users/);assert.match(queries[1].text,/INSERT INTO gym_subscriptions/);assert.match(queries[2].text,/INSERT INTO gym_locations/);assert.match(queries[2].text,/INSERT INTO biometric_devices/);return [[{id:33}],[],[{id:9}]];};
 const result=await createAdminWithBiometric(sql,{body:{name:'Owner',gymName:'Company',email:'owner@example.com'},phone:'+919999999999',password:'not-a-real-password',gymLogo:'test',branding:{},organizationAccess:{},limits:{},creatorId:1},parseAdminBiometric(draft,{creating:true}));
 assert.equal(transactions,1);assert.equal(result.admin.id,33);assert.equal(result.config.serial,'TEST123');assert.match(result.config.token,/^[a-f0-9]{64}$/);
});
test('existing device edit changes only name/status without rotating its credential or ownership',async()=>{
 const sql=(strings,...values)=>{const text=strings.join('?');if(text.startsWith('SELECT'))return Promise.resolve([{id:4}]);assert.match(text,/UPDATE biometric_devices SET name=\?,enabled=\?/);assert.doesNotMatch(text,/SET token_hash|SET location_id|SET admin_id/);return {text,values};};
 const write=await prepareAdminBiometricWrite(sql,8,{mode:'existing',deviceId:4,name:'Renamed',enabled:false});assert.equal(write.config,null);
});

test('new company device defaults to its automatic branch',()=>{assert.equal(parseAdminBiometric({...draft,locationName:''},{creating:true}).locationName,'Default branch');});
