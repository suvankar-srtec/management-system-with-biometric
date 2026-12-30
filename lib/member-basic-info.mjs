export const memberBasicFields=[{key:'name',label:'Name',required:true},{key:'phone',label:'Phone',required:false},{key:'email',label:'Email',required:false},{key:'gender',label:'Gender',required:true},{key:'dob',label:'Date of birth',required:true},{key:'age',label:'Age',required:true},{key:'address',label:'Address',required:true}];
export function normalizeMemberBasicInfo(input){
 if(input===undefined)return Object.fromEntries(memberBasicFields.map(row=>[row.key,row.required]));
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!memberBasicFields.some(row=>row.key===key))||Object.values(input).some(value=>typeof value!=='boolean'))throw Error('Select valid Basic Info requirements');
 return Object.fromEntries(memberBasicFields.map(row=>[row.key,input[row.key]??row.required]));
}
export function memberBasicRequirements(user={}){
 let policy=user?.organizationAccess??user?.organization_access??user??{};
 if(typeof policy==='string'){try{policy=JSON.parse(policy);}catch{return normalizeMemberBasicInfo();}}
 try{return normalizeMemberBasicInfo(policy.memberBasicInfo);}catch{return normalizeMemberBasicInfo();}
}
