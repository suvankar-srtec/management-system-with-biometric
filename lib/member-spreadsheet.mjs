import {registrationPayment} from './payments.mjs';
import {validateMember,memberToday,membershipEndDate} from './members.mjs';
import {memberBasicFields} from './member-basic-info.mjs';
import {memberFormSections,normalizeMemberForm} from './member-form-policy.mjs';
export const memberExcelColumns=[['Member ID','memberId'],['Name','name'],['Phone','phone'],['Country','country'],['Email','email'],['Gender','gender'],['Date of birth','dob'],['Age','age'],['Address','address'],['Branch','locationName'],['ID type','identityType'],['ID number','identityNumber'],['Mother name','motherName'],['Father name','fatherName'],['Group','groupName'],['Height (ft)','heightFt'],['Weight (kg)','weightKg'],['Interested area','interestedArea'],['Additional details (JSON)','additionalInfo'],['Profile picture (data URL)','profilePicture'],['Status','status'],['Plan ID','planId'],['Plan name','plan'],['Valid from','validFrom'],['Valid to','validTo'],['Discount','discountAmount'],['Plan items (JSON)','planItems'],['Custom plan fields (JSON)','customFields'],['Add-on','addonName'],['Add-on amount','addonAmount'],['Trainer ID','trainerId'],['Payment mode','paymentMode'],['Payment type','paymentType'],['Amount received','paymentAmount']];
export function spreadsheetValue(value){if(value==null)return '';if(value instanceof Date)return value.toISOString().slice(0,10);if(typeof value==='string'||typeof value==='number'||typeof value==='boolean')return String(value).trim();throw Error('Use plain values only; formulas and linked cells are not supported.');}
// Excel is an explicit admin-only workflow. Blank cells do not inherit the
// interactive form's required switches. Supplied values still get validated.
export const memberExcelRequirements=Object.fromEntries(memberBasicFields.map(field=>[field.key,false]));
export function memberExcelPolicy(){return normalizeMemberForm(Object.fromEntries(memberFormSections.map(section=>[section.key,{enabled:true,required:Object.fromEntries(section.fields.map(([key])=>[key,false]))}])));}
export function spreadsheetMember(row,{plans}){
 const data={name:'',phone:'',email:'',gender:'',dob:'',age:'',address:'',heightFt:'',weightKg:'',interestedArea:'',...row,country:row.country||'IN',groupName:row.groupName||'Default',discountAmount:row.discountAmount||'0',status:row.status||'Active',paymentType:row.paymentType||'Full',additionalInfo:[],deferPayment:!row.paymentMode&&!row.paymentAmount};
 delete data.memberId;delete data.biometricEnrollmentToken;delete data.registrationToken;
 for(const key of ['additionalInfo','planItems','customFields']){if(row[key]){try{data[key]=JSON.parse(row[key]);}catch{throw Error(key+' must contain valid JSON.');}}else if(key!=='additionalInfo')delete data[key];}
 const matching=plans.filter(p=>row.planId?String(p.id)===String(row.planId):row.plan&&p.name.toLowerCase()===row.plan.toLowerCase());if(matching.length>1)throw Error('Plan name is ambiguous; use Plan ID.');const plan=matching[0];
 if(row.planId||row.plan){if(!plan)throw Error('Plan not found in your organization.');data.planId=plan.id;}
 for(const key of ['validFrom','validTo'])if(row[key]&&!/^\d{4}-\d{2}-\d{2}$/.test(row[key]))throw Error('Dates must use YYYY-MM-DD.');
 const profileOnly=!plan||!row.validTo&&!Number(plan.duration_days);
 if(profileOnly){data.planId=plan?.id||'';data.status='Inactive';if(row.paymentMode||row.paymentAmount||row.addonName||row.addonAmount||data.planItems?.length||data.customFields?.length)throw Error('Complete a membership before importing payment or plan extras. Leave those cells blank to save a profile.');data.deferPayment=true;}
 else{data.validFrom=row.validFrom||memberToday();data.validTo=row.validTo||membershipEndDate(data.validFrom,plan.duration_days);if(row.validFrom||row.validTo)data.planItems=[{planId:plan.id,discountAmount:row.discountAmount||0,manualValidity:true,durationDays:Math.round((new Date(data.validTo)-new Date(data.validFrom))/86400000)+1,validFrom:data.validFrom,validTo:data.validTo}];}
 const checked=validateMember({...data,validFrom:data.validFrom||data.validTo||memberToday(),validTo:data.validTo||data.validFrom||memberToday()},{requireBasicInfo:true,requiredFields:memberExcelRequirements,allowNoPlan:!plan});if(checked.error)throw Error(checked.error);
 if(!profileOnly&&!data.deferPayment&&registrationPayment(data.paymentType,Number(plan.amount).toFixed(2),data.paymentAmount)===null)throw Error('Enter a valid Full or Part payment.');
 if(!data.deferPayment&&!['Cash','Online'].includes(data.paymentMode))throw Error('Payment mode must be Cash or Online.');
 return data;
}
