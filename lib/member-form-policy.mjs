export const memberFormSections=[
 {key:'additional',label:'Additional Info',fields:[['identityType','ID type'],['identityNumber','ID number'],['motherName','Mother name'],['fatherName','Father name'],['additionalInfo','Additional details'],['profilePicture','Profile picture']]},
 {key:'plan',label:'Plan Info',fields:[['planId','Membership plan',true],['validFrom','Valid from'],['validTo','Valid to'],['discountAmount','Discount']]},
 {key:'payment',label:'Payment Info',fields:[['paymentType','Payment type'],['paymentAmount','Amount received'],['paymentMode','Payment mode',true],['addonName','Add-on'],['trainerId','Trainer']]}
];
export function normalizeMemberForm(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!memberFormSections.some(s=>s.key===key)))throw Error('Select valid member form sections');
 return Object.fromEntries(memberFormSections.map(section=>{const value=input[section.key]??{};if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['enabled','required'].includes(key))||value.enabled!==undefined&&typeof value.enabled!=='boolean')throw Error('Select valid member form sections');const required=value.required??{};if(!required||typeof required!=='object'||Array.isArray(required)||Object.keys(required).some(key=>!section.fields.some(f=>f[0]===key))||Object.values(required).some(v=>typeof v!=='boolean'))throw Error('Select valid member field requirements');return [section.key,{enabled:value.enabled??true,required:Object.fromEntries(section.fields.map(([key,,defaultRequired=false])=>[key,required[key]??defaultRequired]))}];}));
}
export function memberFormPolicy(user={}){let policy=user?.organizationAccess??user?.organization_access??user??{};if(typeof policy==='string'){try{policy=JSON.parse(policy);}catch{return normalizeMemberForm();}}try{return normalizeMemberForm(policy.memberForm);}catch{return normalizeMemberForm();}}
export function memberSectionError(data,policy){
 if(policy.payment.enabled&&policy.plan.enabled&&data.planId&&policy.payment.required.paymentAmount&&data.deferPayment)return 'A payment is required for this organization';
 for(const section of memberFormSections){const selected=policy[section.key];if(!selected.enabled)continue;for(const [key,label] of section.fields){if(!selected.required[key])continue;const value=data[key];if(section.key==='plan'&&!data.planId&&key!=='planId')continue;if(section.key==='payment'&&(!policy.plan.enabled||!data.planId||data.deferPayment&&key!=='paymentAmount'))continue;if(key==='additionalInfo'? !Array.isArray(value)||!value.some(row=>row.key?.trim()&&row.value?.trim()):value===undefined||value===null||typeof value==='string'&&!value.trim())return 'Enter '+label.toLowerCase();}}
 return null;
}
export function memberWithoutPlan(policy,data){return !policy.plan.enabled||!policy.plan.required.planId&&(data.planId==null||String(data.planId).trim()==='');}
