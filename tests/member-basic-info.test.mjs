import test from 'node:test';
import assert from 'node:assert/strict';
import {memberBasicFields,memberBasicRequirements} from '../lib/member-basic-info.mjs';
import {defaultOrganizationAccess,normalizeOrganizationAccess} from '../lib/organization-access.mjs';
import {validateMember} from '../lib/members.mjs';
const optional=Object.fromEntries(memberBasicFields.map(row=>[row.key,false]));
const blank={name:'',phone:'',email:'',gender:'',dob:'',age:'',address:'',interestedArea:'',planId:1,status:'Active',validFrom:'2026-12-01',validTo:'2026-12-31'};
test('legacy Basic Info defaults remain unchanged and per-organization flags round-trip',()=>{
 const defaults=memberBasicRequirements();assert.equal(defaults.phone,false);assert.equal(defaults.name,true);assert.equal(defaults.dob,true);
 const policy=normalizeOrganizationAccess({...defaultOrganizationAccess(),memberBasicInfo:optional});assert.deepEqual(memberBasicRequirements({organizationAccess:policy}),optional);assert.deepEqual(memberBasicRequirements({organization_access:JSON.stringify(policy)}),optional);
 for(const memberBasicInfo of [{phone:'false'},{unknown:false},null,[]])assert.throws(()=>normalizeOrganizationAccess({...defaultOrganizationAccess(),memberBasicInfo}));
});
test('optional fields may be blank while supplied values retain format validation',()=>{
 const result=validateMember(blank,{requireBasicInfo:true,requiredFields:optional});assert.equal(result.error,undefined);assert.equal(result.gender,null);assert.equal(result.dob,null);assert.equal(result.age,null);
 for(const change of [{phone:'abc'},{email:'invalid'},{gender:'invalid'},{dob:'invalid'},{age:'999'}])assert.ok(validateMember({...blank,...change},{requireBasicInfo:true,requiredFields:optional}).error);
 for(const key of ['name','phone','email','gender','dob','age','address'])assert.ok(validateMember(blank,{requireBasicInfo:true,requiredFields:{...optional,[key]:true}}).error,key);
 assert.equal(validateMember({...blank,age:28},{requireBasicInfo:true,requiredFields:{...optional,age:true}}).age,28);
});
