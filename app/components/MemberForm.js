'use client';
import {memberFormPolicy,memberSectionError,memberWithoutPlan} from '../../lib/member-form-policy.mjs';
import {memberBasicRequirements} from '../../lib/member-basic-info.mjs';
import useFieldAutosave from '../hooks/useFieldAutosave';
import AutosaveFeedback from './AutosaveFeedback';
import ReturningMemberLookup from './ReturningMemberLookup';
import useBranchPhoneCheck from '../hooks/useBranchPhoneCheck';
import {planDayCount,validatePlanValidity} from '../../lib/manual-plan-validity.mjs';
import {CUSTOM_PLAN_MONTHS,customPlanEndDate} from '../../lib/member-plan-items.mjs';
import {planDiscount} from '../../lib/plan-discount.mjs';
import MemberPlanRows from './MemberPlanRows';
import {MessageNotice} from './MessagePopup';

import { useEffect, useRef, useState } from 'react';
import PaymentInfo from './PaymentInfo';
import MembershipAddons from './MembershipAddons';
import paymentStyles from './MemberFormPayment.module.css';


import {reserveMemberId} from '../../lib/member-reservation.mjs';
import TrainerSelect from './TrainerSelect';
import PhoneInput from './PhoneInput';
import BiometricEnrollmentFields from './BiometricEnrollmentFields';
import MemberIdentityFields from './MemberIdentityFields';
import MemberAdditionalFields from './MemberAdditionalFields';
import { validateMember, validateMemberBasicInfo, ageFromDateOfBirth, memberToday, membershipEndDate } from '../../lib/members.mjs';
import { requestApi } from '../../lib/api-client.mjs';
import {canUpgradePlan} from '../../lib/member-upgrade.mjs';
import {normalizeMemberAdditionalInfo} from '../../lib/member-additional-info.mjs';
import { PAYMENT_MODES, registrationPayment } from '../../lib/payments.mjs';

export default function MemberForm({organizationAccess,reservationResource,gymAdminId,assignedLocation=null,plans,member=null,onSave,onCancel,onCreatePlan,createdPlanId=null,onReturningMember,onAutoSaved,biometricEnabled=true}) {
 const required=memberBasicRequirements({organizationAccess}),formPolicy=memberFormPolicy({organizationAccess});
 const [enrollNow,setEnrollNow]=useState(false),[deferPayment,setDeferPayment]=useState(false);
 const star=key=>required[key]?<span className="required">*</span>:null;
 useEffect(()=>{if(createdPlanId)setPlanId(String(createdPlanId));},[createdPlanId]);
 const [contact,setContact]=useState(null),[returningCheck,setReturningCheck]=useState({loading:false,needsChoice:false,error:false});
 const returningBlocked=!member&&(returningCheck.loading||returningCheck.needsChoice||returningCheck.error);
 const [enrollmentState,setEnrollmentState]=useState({required:false,verified:false,loading:false,error:false});
 const [customFields,setCustomFields]=useState(()=>Object.fromEntries((member?.current_custom_fields||[]).map(f=>[f.id,f.value])));
 const [planId,setPlanId]=useState(member?.plan_id?String(member.plan_id):''),[from,setFrom]=useState(member?.current_plan_items?.[0]?.validFrom||member?.valid_from||''),[to,setTo]=useState(member?.current_plan_items?.[0]?.validTo||member?.valid_to||''),[durationDays,setDurationDays]=useState(()=>planDayCount(member?.current_plan_items?.[0]?.validFrom||member?.valid_from,member?.current_plan_items?.[0]?.validTo||member?.valid_to)||''),[photo,setPhoto]=useState(member?.profilePictureUrl||null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [dob,setDob]=useState(member?.dob||''),[age,setAge]=useState(member?.dob?ageFromDateOfBirth(member.dob):member?.age??'');
 const [additionalInfo,setAdditionalInfo]=useState(()=>member?.additional_info?.length?member.additional_info.map(row=>({...row})):[{key:'',value:''}]);
 const [photoChanged,setPhotoChanged]=useState(false);
 const [step,setStep]=useState('details'),[draft,setDraft]=useState(null),[paymentMode,setPaymentMode]=useState(''),[paymentType,setPaymentType]=useState('Full'),[partAmount,setPartAmount]=useState('');
 const [addon,setAddon]=useState(null);
 const [trainerId,setTrainerId]=useState(member?.trainer_id?String(member.trainer_id):'');
 const trainerLocation=assignedLocation?.name||member?.locationName||'Default branch';
 const phoneCheck=useBranchPhoneCheck({contact,adminId:gymAdminId,locationId:assignedLocation?.id,locationName:trainerLocation||'Default branch',enabled:!member});
 const [discount,setDiscount]=useState(String(member?.current_plan_items?.[0]?.discountAmount??member?.current_discount_amount??0));
 const [extraRows,setExtraRows]=useState(()=>(member?.current_plan_items||[]).slice(1).map((row,i)=>({...row,key:'saved-'+i,custom:true,customId:row.customId||'legacy-'+row.planId,name:row.name||'',amount:row.amount??'',durationMonths:row.durationMonths||(row.durationDays>=360?12:row.durationDays>=180?6:row.durationDays>=90?3:1)})));
 const planItems=[{planId:Number(planId),discountAmount:discount||0,manualValidity:true,durationDays:Number(durationDays),validFrom:from,validTo:to},...extraRows.map(row=>({custom:true,customId:row.customId,name:row.name,amount:row.amount,durationMonths:row.durationMonths,discountAmount:row.discountAmount||0,manualValidity:true,durationDays:row.durationDays!==undefined?Number(row.durationDays):planDayCount(row.validFrom??memberToday(),row.validTo??customPlanEndDate(row.validFrom??memberToday(),row.durationMonths)),validFrom:row.validFrom??memberToday(),validTo:row.validTo??customPlanEndDate(row.validFrom??memberToday(),row.durationMonths)}))];
 const noPlan=memberWithoutPlan(formPolicy,{planId});
 const tabs=[['details','Basic Info'],...(formPolicy.additional.enabled?[['additional','Additional Info']]:[]),...(formPolicy.plan.enabled?[['plan','Plan Info']]:[]),...(formPolicy.payment.enabled&&formPolicy.plan.enabled&&(!noPlan||member)?[['payment','Payment Info']]:[]),...(biometricEnabled?[['biometric','Biometric']]:[])];
 const steps=tabs.filter(([key])=>key!=='biometric'||member||enrollNow).map(([key])=>key);

 const selectedPlan=plans.find(plan=>String(plan.id)===planId);
 const pricing=planDiscount(selectedPlan?.amount??0,discount||0);
 const extraPricing=extraRows.map(row=>row.name?.trim()&&CUSTOM_PLAN_MONTHS.includes(Number(row.durationMonths))?planDiscount(row.amount,row.discountAmount||0):null);
 const validPlanRows=!!pricing&&extraPricing.every(Boolean)&&planItems.every(row=>!validatePlanValidity(row).error);
 const paymentTotal=Number(pricing?.net??0)+extraPricing.reduce((sum,row)=>sum+Number(row?.net??0),0)+Number(addon?.amount||0);
 const addonInvalid=!!addon&&(!addon.name||!addon.amount);
 const photoReading=useRef(null),linkedEnrollmentToken=useRef('');
 const autosave=useFieldAutosave({enabled:!!member,record:'member',id:member?.id,
  resolveField:element=>{
   if(element.closest('[aria-label="Payment Info"]'))return null;
   if(element.closest('.member-plan-grid'))return 'membership';
   if(element.closest('.member-custom-details'))return 'additionalInfo';
   if(element.id==='profilePicture')return 'profilePicture';
   if(element.name==='biometricEnrollmentToken')return 'biometricEnrollment';
   if(['identityType','identityNumber'].includes(element.name))return 'identity';
   if(element.closest('.phone-input')||['phone','country'].includes(element.name))return 'phone';
   return ['name','email','gender','dob','age','address','motherName','fatherName','trainerId'].includes(element.name)?element.name:null;
  },
  readValue:(field,form)=>{const data=new FormData(form);if(field==='phone')return {phone:data.get('phone')||'',country:data.get('country')||''};
   if(field==='identity')return {type:data.get('identityType')||'',number:data.get('identityNumber')||''};
   if(field==='additionalInfo')return additionalInfo.filter(row=>row.value?.trim()||row.key?.trim()&&!row.fixed).map(({key,value})=>({key,value}));
   if(field==='profilePicture')return photo;
   if(field==='biometricEnrollment'){const token=data.get('biometricEnrollmentToken');if(token)linkedEnrollmentToken.current=token;return linkedEnrollmentToken.current;}
   if(field==='membership')return {planId,planItems};
   return data.get(field)??'';
  },observe:['profilePicture','biometricEnrollment'],
  validate:(field,form)=>{const data=new FormData(form);if(field==='identity'&&data.get('identityType')&&!data.get('identityNumber')?.trim())return 'Enter the selected ID number';if(field==='membership'&&!validPlanRows)return 'Check all plans and discounts';if(field==='additionalInfo')return normalizeMemberAdditionalInfo(additionalInfo).error||null;if(field==='biometricEnrollment'&&!linkedEnrollmentToken.current)return 'Complete biometric registration first';return null;}
 });
 async function closeEditor(){if(!member){onCancel();return;}if(photoReading.current){try{await photoReading.current;}catch{return;}await new Promise(resolve=>setTimeout(resolve,0));}await autosave.close(async saved=>{if(saved)await onAutoSaved?.();onCancel();});}
 const dialog=useRef(null),paymentSelect=useRef(null);
 useEffect(()=>{dialog.current?.querySelector('.member-form-sections')?.scrollTo(0,0);if(step==='payment'){dialog.current?.scrollTo(0,0);paymentSelect.current?.focus();}else if(step==='additional')dialog.current?.querySelector('.member-additional-grid input')?.focus();},[step]);
 useEffect(()=>{const bodyOverflow=document.body.style.overflow,rootOverflow=document.documentElement.style.overflow;document.body.style.overflow='hidden';document.documentElement.style.overflow='hidden';return()=>{document.body.style.overflow=bodyOverflow;document.documentElement.style.overflow=rootOverflow;};},[]);
 const fileInput=useRef(null),reservationRequest=useRef(null),localReservation=useRef(null);
 const [registration,setRegistration]=useState(member?{registrationNo:member.memberId}:null);
 const [registrationFailed,setRegistrationFailed]=useState(false);
 useEffect(()=>{if(member)return;let current=true;setRegistrationFailed(false);if(!reservationRequest.current)reservationRequest.current=reserveMemberId(reservationResource||localReservation,requestApi);reservationRequest.current.then(value=>{if(current){setRegistration(value);setError('');}}).catch(e=>{reservationRequest.current=null;if(current){setRegistrationFailed(true);setError(e.message);}});return()=>{current=false;};},[member]);
 useEffect(()=>{const escape=e=>{if(e.key==='Escape'&&!busy&&!document.querySelector('.plan-editor-dialog'))void closeEditor();};document.addEventListener('keydown',escape);return()=>document.removeEventListener('keydown',escape);});

 useEffect(()=>{const form=autosave.formRef.current;if(!form)return;for(const [key,needed] of Object.entries(formPolicy.additional.required)){if(['additionalInfo','profilePicture'].includes(key))continue;const input=form.elements.namedItem(key);if(input&&'required' in input)input.required=formPolicy.additional.enabled&&needed;}},[organizationAccess,step]);
 useEffect(()=>{if(!tabs.some(([key])=>key===step))setStep('details');},[formPolicy.additional.enabled,formPolicy.plan.enabled,formPolicy.payment.enabled,noPlan]);
 async function choosePhoto(e){const file=e.target.files?.[0];setError('');if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){e.target.value='';setError('Choose a JPG, PNG or WebP image up to 2 MB');return;}const pending=new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});photoReading.current=pending;try{const data=await pending;setPhotoChanged(true);setPhoto(data);}catch{setError('Unable to read picture');}finally{photoReading.current=null;}}
 function formValues(form){
  const data={heightFt:'',weightKg:'',interestedArea:'',...Object.fromEntries(new FormData(form)),planId,validFrom:from||memberToday(),validTo:to||memberToday(),additionalInfo:formPolicy.additional.enabled?additionalInfo:[],customFields,planItems:noPlan?undefined:planItems,status:member?.status||'Active',profilePicture:formPolicy.additional.enabled?photo:undefined,registrationToken:registration?.registrationToken,locationName:trainerLocation,locationId:assignedLocation?.id||member?.location_id,discountAmount:discount||0};
  if(noPlan){data.planId='';data.status='Inactive';}
  if(!formPolicy.additional.enabled)for(const key of ['motherName','fatherName','identityType','identityNumber'])delete data[key];
  if(!enrollNow&&!member)delete data.biometricEnrollmentToken;
  return data;
 }
 async function submit(event){
  event.preventDefault();setError('');
  if(member){if(!await autosave.flush())return;const index=steps.indexOf(step);if(index===steps.length-1)await closeEditor();else setStep(steps[index+1]);return;}
  if(phoneCheck.blocked||returningBlocked){setError(phoneCheck.error||'Finish checking this mobile number before saving.');return;}
  const data=formValues(event.currentTarget),basic=validateMemberBasicInfo(data,required);if(basic.error){setError(basic.error);setStep('details');return;}
  if(step==='plan'&&!noPlan&&!validPlanRows){setError('Select a plan and valid membership dates.');return;}
  if(['details','additional','plan'].includes(step)){
   const section=event.currentTarget.querySelector(step==='details'?'.member-basic-grid':step==='additional'?'.member-additional-grid':'.member-plan-grid');
   if(!(step==='plan'&&noPlan))for(const input of section.querySelectorAll('input,select,textarea'))if(!input.reportValidity())return;
   const next=steps[steps.indexOf(step)+1];if(next){setDraft(data);setStep(next);return;}
  }
  const deferred=noPlan||!formPolicy.payment.enabled||deferPayment;
  Object.assign(data,{deferPayment:deferred,paymentMode,paymentType,paymentAmount:deferred?undefined:registrationPayment(paymentType,paymentTotal.toFixed(2),partAmount),addonName:deferred?'':addon?.name||'',addonAmount:deferred?0:addon?.amount??0,trainerId:!deferred&&/trainer/i.test(addon?.name||'')?Number(trainerId):null});
  const sectionError=memberSectionError(data,formPolicy);if(sectionError){setError(sectionError);return;}
  if(!noPlan&&!validPlanRows){setError('Select a plan and valid membership dates.');setStep('plan');return;}
  if(!deferred&&(!PAYMENT_MODES.includes(paymentMode)||data.paymentAmount===null)){setError('Select a payment mode and valid amount, or choose to record payment later.');return;}
  if(!deferred&&addonInvalid){setError('Select an add-on and save its amount');return;}
  if(!noPlan&&step!=='biometric'&&enrollNow&&biometricEnabled){setDraft(data);setStep('biometric');return;}
  if(!noPlan&&enrollNow&&(enrollmentState.loading||enrollmentState.error||enrollmentState.required&&!enrollmentState.verified)){setError('Complete biometric registration, or uncheck Register biometrics now to save it later.');return;}
  const checked=validateMember(data,{requireBasicInfo:true,requiredFields:required,allowNoPlan:noPlan});if(checked.error){setError(checked.error);return;}
  setBusy(true);try{await onSave(data);}catch(error){setError(error.message);}finally{setBusy(false);}
 }

 return <div className="modal-overlay member-form-overlay"><section data-company-form="member" ref={dialog} className={'modal-card member-registration '+(step==='payment'&&!member?paymentStyles.dialog+' ':'')+(step==='payment'?(member?'member-payment-profile':'member-payment-step'):'')} role="dialog" aria-modal="true" aria-labelledby="memberFormTitle"><form ref={autosave.formRef} className={member?"field-autosave-form":undefined} {...autosave.handlers} onSubmit={submit} noValidate><header className="member-form-header"><h2 id="memberFormTitle">{member?'Edit Member':step==='payment'?'Member Payment':'Add Member'}</h2><button type="button" className="member-close" aria-label="Close registration" disabled={busy||autosave.closing} onClick={closeEditor}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button></header><nav className="member-info-tabs" aria-label="Member profile sections">{tabs.map(([key,label])=><button type="button" key={key} aria-current={step===key?'step':undefined} className={step===key?'':'secondary'} disabled={busy||key==='biometric'&&noPlan&&!member||(returningBlocked||phoneCheck.blocked)&&key!=='details'} onClick={e=>{if(!member&&key!=='details'){const basic=validateMemberBasicInfo(formValues(e.currentTarget.form),required);if(basic.error){setError(basic.error);setStep('details');return;}}if(key==='biometric'){setEnrollNow(true);setEnrollmentState({required:false,verified:false,loading:true,error:false});}setDraft(formValues(e.currentTarget.form));setError('');setStep(key);}}>{label}</button>)}</nav><div className="member-form-sections"><fieldset className="member-form-grid member-basic-grid" hidden={step!=='details'} >
 <legend>Basic Info</legend><div className="member-field"><label htmlFor="registration">ID (ME)<span className="required">*</span></label><input id="registration" value={member?member.memberId:registrationFailed?'ID unavailable':enrollmentState.userId||'Generated on save'} readOnly/></div>
 <div className="member-field"><label htmlFor="memberName">Name{star('name')}</label><input id="memberName" name="name" required={required.name} maxLength={100} defaultValue={member?.name||''} autoFocus/></div>
 <div className="member-field"><label htmlFor="memberPhone">Phone{star('phone')}</label><PhoneInput id="memberPhone" required={required.phone} defaultValue={member?.phone||''} onValueChange={member?undefined:setContact}/>{!member&&onReturningMember?<ReturningMemberLookup contact={contact} onSelect={onReturningMember} onStateChange={setReturningCheck} disabled={busy} numberError={phoneCheck.error} numberLoading={phoneCheck.loading}/>:<>{phoneCheck.loading&&<small role="status">Checking...</small>}{phoneCheck.error&&<small className="member-phone-error" role="alert">{phoneCheck.error}</small>}</>}</div>
 <div className="member-field"><label htmlFor="memberEmail">Email{star('email')}</label><input id="memberEmail" name="email" required={required.email} type="email" maxLength={254} defaultValue={member?.email||''}/></div> <div className="member-field"><label htmlFor="gender">Gender{star('gender')}</label>{member?.gender&&<input type="hidden" name="gender" value={member.gender}/>}<select required={required.gender} id="gender" name={member?.gender?undefined:"gender"} disabled={!!member?.gender} defaultValue={member?.gender||(required.gender?'Male':'')}><option value="">Select gender</option><option>Male</option><option>Female</option><option>Other</option></select></div>
 <div className="member-field member-birth-field"><div><label htmlFor="memberDob">Date of birth{star('dob')}</label><input required={required.dob} id="memberDob" name="dob" type="date" readOnly={!!member?.dob} value={dob} max={memberToday()} onChange={event=>{setDob(event.target.value);setAge(ageFromDateOfBirth(event.target.value)??'');}}/></div><div><label htmlFor="age">Age{star('age')}</label><input required={required.age} id="age" name="age" type="number" min="1" max="120" value={age} onChange={event=>setAge(event.target.value)} readOnly={!!dob} aria-label={dob?'Calculated age':'Age'}/></div></div>
<div className="member-field member-address"><label htmlFor="address">Address{star('address')}</label><textarea required={required.address} id="address" name="address" defaultValue={member?.address||''} maxLength={1000} rows={1}/></div>
 </fieldset><fieldset className="member-form-grid member-additional-grid" hidden={step!=='additional'} disabled={!formPolicy.additional.enabled}><legend>Additional Info</legend><input type="hidden" name="locationName" value={trainerLocation}/>{(assignedLocation?.id||member?.location_id)&&<input type="hidden" name="locationId" value={assignedLocation?.id||member.location_id}/>}
<input type="hidden" name="groupName" value={member?.group_name||'Default'}/><input type="hidden" name="heightFt" value={member?.height_ft??''}/><input type="hidden" name="weightKg" value={member?.weight_kg??''}/><input type="hidden" name="interestedArea" value={member?.interested_area||''}/>
<MemberIdentityFields member={member} gymAdminId={gymAdminId} disabled={busy}/><section className="member-family-fields" aria-label="Family details">{[['Mother Name','motherName','mother_name'],['Father Name','fatherName','father_name']].map(([key,name,field])=><div className="member-family-row" key={name}><div><label htmlFor={name+'Key'}>Key</label><input id={name+'Key'} value={key} readOnly/></div><div><label htmlFor={name+'Value'}>Value</label><input id={name+'Value'} aria-label={key} name={name} maxLength={100} defaultValue={member?.[field]||''}/></div></div>)}</section><MemberAdditionalFields rows={additionalInfo} onChange={setAdditionalInfo} gymAdminId={gymAdminId} active={step==='additional'} disabled={busy}/>
 <div className="member-field member-photo-field"><label htmlFor="profilePicture">Profile Picture</label><div className="photo-upload compact-photo-upload">{photo?<img src={photo} alt="Profile preview"/>:<span className="photo-placeholder" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m3 17 6-6 5 5 3-3 4 4"/></svg></span>}<input ref={fileInput} id="profilePicture" type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} hidden/><button type="button" className="photo-select secondary" onClick={()=>fileInput.current.click()}>Upload</button><span className="photo-filename" title={photo?fileInput.current?.files?.[0]?.name:undefined}>{photo?(fileInput.current?.files?.[0]?.name||'Current photo'):'No file selected'}</span>{photo&&<button type="button" className="photo-remove secondary" aria-label="Remove profile picture" onClick={()=>{setPhotoChanged(true);setPhoto(null);fileInput.current.value='';}}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button>}</div></div></fieldset><fieldset className="member-form-grid member-plan-grid" hidden={step!=='plan'} disabled={!formPolicy.plan.enabled}><legend>Plan Info</legend><MemberPlanRows onCreatePlan={onCreatePlan} plans={plans} primaryId={planId} onPrimaryChange={value=>{setPlanId(value);setDiscount('0');const selected=plans.find(plan=>String(plan.id)===value),start=from||memberToday(),end=to||membershipEndDate(start,selected?.duration_days);setFrom(start);setTo(end);setDurationDays(planDayCount(start,end));}} discount={discount} onDiscountChange={setDiscount} from={from} to={to} durationDays={durationDays} onValidityChange={row=>{setFrom(row.validFrom);setTo(row.validTo);setDurationDays(row.durationDays);}} extraRows={extraRows} onExtraChange={setExtraRows} onAdd={()=>{const id=crypto.randomUUID();setExtraRows(rows=>[...rows,{key:id,custom:true,customId:id,name:'',amount:'',durationMonths:1,durationDays:'',validFrom:'',validTo:'',discountAmount:'0'}]);}} busy={busy} canSelectPrimary={member?plan=>canUpgradePlan(member.plan_id,member.current_plan_items?.[0]?.amount??member.current_plan_amount??plans.find(p=>p.id===member.plan_id)?.amount,plan):undefined}/></fieldset>{formPolicy.payment.enabled&&step==='payment'&&member&&<PaymentInfo memberId={member.id} staff/>}{!member&&formPolicy.payment.enabled&&<section hidden={step!=='payment'} className={'member-payment-content '+paymentStyles.content} aria-label="Member payment">{!formPolicy.payment.required.paymentAmount&&<label style={{display:'flex',gap:10,alignItems:'center',padding:12}}><input type="checkbox" checked={deferPayment} onChange={event=>setDeferPayment(event.target.checked)}/>Record payment later (leave the amount unpaid)</label>}<div data-card-surface="" data-form-summary="" className={paymentStyles.summary}><div className={paymentStyles.identity}><span className={paymentStyles.avatar} aria-hidden="true">{draft?.name?.trim().charAt(0).toUpperCase()||'M'}</span><div><strong>{draft?.name}</strong><span>{[selectedPlan?.name,...extraRows.map(row=>row.name)].filter(Boolean).join(' + ')}</span></div></div><div className={paymentStyles.total}><span>Total payable</span><strong>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paymentTotal)}</strong></div></div><div className={paymentStyles.addons}><MembershipAddons loadEnabled={step==='payment'} disabled={busy} onChange={setAddon}/>{/trainer/i.test(addon?.name||'')&&<TrainerSelect locationId={assignedLocation?.id} locationName={trainerLocation} value={trainerId} onChange={setTrainerId} required/>}</div><div className={paymentStyles.typeField}><span>Payment type</span><div className={paymentStyles.paymentTypes} role="group" aria-label="Payment type">{[['Full','Full payment'],['Part','Part payment']].map(([value,label])=><button key={value} type="button" aria-pressed={paymentType===value} disabled={busy} onClick={()=>setPaymentType(value)}>{label}</button>)}</div></div><div className={paymentStyles.fields}><label htmlFor="memberPaidAmount">Amount received (INR)<span className="required">*</span><input id="memberPaidAmount" type="number" min="0.01" step="0.01" max={paymentType==='Full'?paymentTotal:paymentTotal-0.01} readOnly={paymentType==='Full'} disabled={busy} value={paymentType==='Full'?paymentTotal:partAmount} onChange={event=>setPartAmount(event.target.value)} required/></label><label htmlFor="memberPaymentMode">Payment mode<span className="required">*</span><select ref={paymentSelect} id="memberPaymentMode" disabled={busy} required value={paymentMode} onChange={event=>setPaymentMode(event.target.value)}><option value="" disabled>Select mode</option>{PAYMENT_MODES.map(mode=><option key={mode}>{mode}</option>)}</select></label></div><div className={paymentStyles.due} data-outstanding={paymentType==='Part'&&Number(partAmount||0)<paymentTotal}><span>Balance due</span><strong>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Math.max(0,paymentTotal-Number(paymentType==='Full'?paymentTotal:partAmount||0)))}</strong></div></section>}{biometricEnabled&&step==='biometric'&&<fieldset data-autosave-box="" className="member-form-grid member-biometric-grid"><legend>Biometric registration</legend><BiometricEnrollmentFields autoSaveState={member?(autosave.fields.biometricEnrollment?.state||'clean'):undefined} active={!returningBlocked&&!phoneCheck.blocked} kind="member" memberId={member?.id} locationId={assignedLocation?.id||member?.location_id} locationName={trainerLocation} onStateChange={setEnrollmentState} disabled={busy}/>{!enrollmentState.loading&&!enrollmentState.error&&!enrollmentState.required&&<p role="status" className="member-biometric-empty">No enabled biometric reader is assigned to this branch.</p>}</fieldset>}</div><footer className="member-form-footer"><MessageNotice>{error}</MessageNotice>{member&&<AutosaveFeedback state={autosave}/>}{!member&&biometricEnabled&&<label style={{display:'flex',alignItems:'center',gap:8,margin:'0 0 12px'}}><input type="checkbox" checked={enrollNow} disabled={busy||noPlan} onChange={event=>{setEnrollNow(event.target.checked);if(!event.target.checked&&step==='biometric')setStep(steps.filter(key=>key!=='biometric').at(-1)||'details');}}/>Register biometrics now (optional)</label>}<div className="actions">{!member&&<button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button>}{step!=='details'&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setStep(steps[Math.max(0,steps.indexOf(step)-1)]);setError('');}}>Back</button>}<button className="save-member" disabled={busy||!member&&!registration}>{busy?'Saving...':steps.indexOf(step)===steps.length-1?(member?'Done':'Save Member'):'Next'}</button></div></footer></form></section></div>;
}
