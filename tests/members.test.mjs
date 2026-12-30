import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {validateMember,membershipEndDate,validDate,ageFromDateOfBirth,memberToday} from '../lib/members.mjs';
import {normalizeMemberPicture} from '../lib/member-picture.mjs';
const data={name:' Member ',phone:'9876543210',country:'IN',planId:'1',gender:'Male',status:'Active',age:'30',heightFt:'5.8',weightKg:'70.5',address:' Address ',interestedArea:' Strength ',validFrom:'2026-11-03',validTo:'2026-12-03'};
test('registration fields normalize and invalid dates or measurements fail',()=>{const member=validateMember(data);assert.equal(member.name,'Member');assert.equal(member.phone,'+919876543210');assert.equal(member.age,30);assert.equal(member.weight,70.5);assert.equal(member.address,'Address');for(const change of [{age:150},{heightFt:-1},{status:'Wrong'},{validTo:'2026-10-01'},{validFrom:'2026-02-30'}])assert.ok(validateMember({...data,...change}).error);});
test('plan duration calculates across month and leap year boundaries',()=>{assert.equal(membershipEndDate('2024-12-12',60),'2025-02-10');assert.equal(membershipEndDate('2024-02-28',2),'2024-03-01');assert.equal(validDate('2026-02-29'),false);assert.equal(membershipEndDate('2026-11-03',null),'');});
test('optional identity numbers are normalized, bounded and distinct from generated member IDs',()=>{
 assert.equal(validateMember({...data,identityNumber:'  REF-001  '}).identityNumber,'REF-001');
 assert.equal(validateMember({...data,identityNumber:''}).identityNumber,'');
 assert.equal(validateMember(data).identityNumber,undefined);
 for(const identityNumber of [null,42,'x'.repeat(101),'ID\n002'])assert.ok(validateMember({...data,identityNumber}).error);
});

test('basic information is required while parent names and identity details are optional',()=>{
 const complete={...data,email:'member@example.test',dob:'2000-01-01',motherName:'Mother',fatherName:'Father',identityType:'Aadhar',identityNumber:'REF-001'};
 assert.equal(validateMember(complete,{requireBasicInfo:true}).error,undefined);
 for(const key of ['name','gender','dob','address'])assert.ok(validateMember({...complete,[key]:''},{requireBasicInfo:true}).error,key);
 for(const email of ['',undefined,null])assert.equal(validateMember({...complete,email},{requireBasicInfo:true}).email,'');
 assert.ok(validateMember({...complete,email:'invalid'},{requireBasicInfo:true}).error);
 assert.ok(validateMember({...complete,address:'  '},{requireBasicInfo:true}).error);
 assert.equal(validateMember({...complete,motherName:'',fatherName:'',identityType:'',identityNumber:''},{requireBasicInfo:true}).error,undefined);
 assert.ok(validateMember({...complete,identityRequired:true,identityNumber:42},{requireBasicInfo:true}).error);
 assert.equal(validateMember({...complete,identityRequired:'true',identityNumber:'REF-001'},{requireBasicInfo:true}).identityNumber,'REF-001');
 assert.equal(validateMember({...complete,additionalInfo:[{key:'Goal',value:'Fitness'}]},{requireBasicInfo:true}).additionalInfo[0].key,'Goal');
});

test('age updates on the birthday and handles leap days',()=>{
 assert.equal(ageFromDateOfBirth('2000-11-04','2026-11-03'),25);
 assert.equal(ageFromDateOfBirth('2000-11-04','2026-11-04'),26);
 assert.equal(ageFromDateOfBirth('2000-12-31','2026-01-01'),25);
 assert.equal(ageFromDateOfBirth('2000-02-29','2025-02-28'),24);
 assert.equal(ageFromDateOfBirth('2000-02-29','2025-03-01'),25);
 assert.equal(ageFromDateOfBirth('2026-02-30','2026-11-04'),null);
 assert.equal(ageFromDateOfBirth('2027-01-01','2026-11-04'),null);
});
test('server derives age from DOB instead of trusting the submitted age',()=>{
 assert.equal(validateMember({...data,dob:'2000-01-01',age:99}).age,ageFromDateOfBirth('2000-01-01'));
 assert.ok(validateMember({...data,dob:'2099-01-01'}).error);
 assert.ok(validateMember({...data,dob:'1900-01-01'}).error);
 assert.ok(validateMember({...data,dob:memberToday()}).error);
 assert.equal(validateMember(data).dob,null);
});
test('profile pictures are decoded and normalized, and fake images are rejected',async()=>{const image=await sharp({create:{width:800,height:600,channels:3,background:'#ff0000'}}).png().toBuffer();const base64=await normalizeMemberPicture('data:image/png;base64,'+image.toString('base64'));const result=await sharp(Buffer.from(base64,'base64')).metadata();assert.equal(result.format,'jpeg');assert.equal(result.width,512);assert.equal(result.height,384);await assert.rejects(normalizeMemberPicture('data:image/png;base64,aW52YWxpZA=='),/INVALID_PICTURE/);assert.equal(await normalizeMemberPicture(null),null);});

test('member phone is optional but supplied numbers must be valid',()=>{
 const complete={...data,dob:'2000-01-01'};
 for(const phone of ['',undefined,null,'   '])assert.equal(validateMember({...complete,phone},{requireBasicInfo:true}).phone,'');
 for(const phone of ['abc','123',false,12345])assert.equal(validateMember({...complete,phone},{requireBasicInfo:true}).error,'Invalid phone number');
 assert.equal(validateMember({...complete,phone:'9876543210'},{requireBasicInfo:true}).phone,'+919876543210');
});
