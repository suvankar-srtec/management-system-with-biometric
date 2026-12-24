'use client';
import {MessageNotice} from './MessagePopup';
import OrganizationAccessFields from './OrganizationAccessFields';
import AdminBiometricFields from './AdminBiometricFields';
import {defaultOrganizationAccess} from '../../lib/organization-access.mjs';
import {useState} from 'react';
import GymSubscriptionFields from './GymSubscriptionFields';
import GymBrandingFields from './GymBrandingFields';
import OrganizationThemePicker from './OrganizationThemePicker';
const steps=['Plan Creation','Roles & Features','Admin Creation','Biometric Device','Theme'];
export default function AdminCreationForm({busy,error,onSubmit,onCancel}){
 const [step,setStep]=useState(0),[access,setAccess]=useState(defaultOrganizationAccess),[biometric,setBiometric]=useState(null);
 const [logo,setLogo]=useState(''),[theme,setTheme]=useState('neumorphism'),[companyName,setCompanyName]=useState('');
 function go(next,form){
  if(next>step){
   if(step===3&&biometric&&!biometric.serial)return;
   const panel=form.querySelector('[data-step="'+step+'"]');
   for(const field of panel.querySelectorAll('input,select'))if(!field.disabled&&!field.reportValidity())return;
   if(step===0){const values=new FormData(form);if(values.get('subscriptionFrom')&&values.get('subscriptionUntil')&&values.get('subscriptionUntil')<values.get('subscriptionFrom')){const input=panel.querySelector('[name=subscriptionUntil]');input.setCustomValidity('End date must follow start date');input.reportValidity();return;}}
  }
  setStep(next===3&&access.attendance?.biometric===false?(next>step?4:2):next);
 }
 function next(event){go(step+1,event.currentTarget.form||event.currentTarget);}
 return <div className="modal-overlay"><section className="modal-card admin-creation-wizard" role="dialog" aria-modal="true" aria-labelledby="adminCreationTitle">
  <form onInvalid={event=>{const panel=event.target.closest('[data-step]');if(panel)setStep(Number(panel.dataset.step));}} onSubmit={event=>{if(step<4){event.preventDefault();next(event);}else onSubmit(event);}}>
   <header><h2 id="adminCreationTitle">Add an administrator</h2><button type="button" className="secondary" aria-label="Close" disabled={busy} onClick={onCancel}>&#215;</button></header>
   <div className="subscription-tabs" role="tablist" aria-label="Admin creation">{steps.map((name,index)=>index===3&&access.attendance?.biometric===false?null:<button key={name} type="button" role="tab" aria-selected={step===index} disabled={busy||index>step+1&&!(step===2&&index===4&&access.attendance?.biometric===false)} onClick={event=>go(index,event.currentTarget.form)}>{index+1-(index===4&&access.attendance?.biometric===false?1:0)}. {name}</button>)}</div>
   <div className="admin-creation-panel" data-step="0" hidden={step!==0} onChange={event=>event.target.setCustomValidity?.('')}><GymSubscriptionFields/></div>
   <input type="hidden" name="organizationAccess" value={JSON.stringify({...access,theme})}/>
   <div className="admin-creation-panel" data-step="1" hidden={step!==1}><OrganizationAccessFields value={access} onChange={setAccess} disabled={busy}/></div>
   <div className="admin-creation-panel" data-step="3" hidden={step!==3}>{access.attendance?.biometric!==false&&<AdminBiometricFields value={biometric} onChange={setBiometric} disabled={busy}/>}</div>
   <fieldset data-admin-panel data-step="2" className="admin-creation-grid admin-creation-panel" hidden={step!==2} disabled={step<2||busy}>
    <div><label htmlFor="adminFullName">Owner name</label><input id="adminFullName" name="name" required maxLength={100}/></div>
    <div><label htmlFor="adminGymName">Organization name</label><input id="adminGymName" name="gymName" required maxLength={100} onChange={event=>setCompanyName(event.target.value)}/></div>
    <GymBrandingFields prefix="adminGym" fieldClass="admin-creation-field" onLogoChange={setLogo}/>
    <div><label htmlFor="adminEmail">Organization email</label><input id="adminEmail" name="email" type="email" required maxLength={254}/></div>
   </fieldset>
   <div className="admin-creation-panel" data-step="4" hidden={step!==4}><OrganizationThemePicker logo={logo} value={theme} onChange={setTheme} companyName={companyName} disabled={busy}/></div>
   {error&&<MessageNotice>{error}</MessageNotice>}
   <footer><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button><button type="button" className="secondary" hidden={step===0} disabled={busy} onClick={event=>go(step-1,event.currentTarget.form)}>Back</button>{step===4?<button disabled={busy||!logo}>{busy?'Creating...':'Create admin'}</button>:<button type="button" disabled={busy} onClick={next}>Next</button>}</footer>
  </form>
 </section></div>;
}
