'use client';
import {MessageNotice,showMessage} from './MessagePopup';
import {useEffect,useRef,useState} from 'react';
import PhoneInput from './PhoneInput';
import {requestApi} from '../../lib/api-client.mjs';
import {normalizeWhatsAppPhone} from '../../lib/whatsapp.mjs';

function Secret({name,label,autoComplete='new-password'}){
 const [visible,setVisible]=useState(false);
 const id='auth-'+name;
 return <div className="auth-field"><label htmlFor={id}>{label}</label><div className="password-field">
  <input id={id} name={name} placeholder={label==='Password'?'Enter your password':label} type={visible?'text':'password'} autoComplete={autoComplete} required/>
  <button type="button" className="password-toggle" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(!visible)}>
   <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg>
  </button>
 </div></div>;
}
function MethodIcon({type}){
 return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{type==='email'?<><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></>:type==='phone'?<><rect x="7" y="2" width="10" height="20" rx="3"/><path d="M10 18h4"/></>:<><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2"/><path d="M6 16c0-3 6-3 6 0m3-6h3m-3 4h3"/></>}</svg>;
}
export default function LoginPanel({onSignIn,error,onClearError,busy:signingIn}){
 const inFlight=useRef(false);
 const [nativeApp,setNativeApp]=useState(false),[method,setMethod]=useState('phone');
 const [channel,setChannel]=useState('whatsapp'),[mode,setMode]=useState('login');
 const [phone,setPhone]=useState(null),[emailAddress,setEmailAddress]=useState(''),[userId,setUserId]=useState(''),[needsUserId,setNeedsUserId]=useState(false);
 const [recovery,setRecovery]=useState(null),[challenge,setChallenge]=useState(null),[resetToken,setResetToken]=useState(null);
 const [localError,setLocalError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[cooldown,setCooldown]=useState(0);
 useEffect(()=>{setNativeApp(navigator.userAgent.includes('MembershipAndroid/')||navigator.userAgent.includes('MembershipIOS/'));try{const saved=localStorage.getItem('membership-login-method');if(['phone','email','id'].includes(saved))setMethod(saved);}catch{}if(new URLSearchParams(window.location.search).get('setup')==='1')setMode('setup');},[]);
 useEffect(()=>{if(!cooldown)return;const timer=setTimeout(()=>setCooldown(value=>Math.max(0,value-1)),1000);return()=>clearTimeout(timer);},[cooldown]);
 function change(next){setMode(next);setLocalError('');setNotice('');setChallenge(null);setResetToken(null);setNeedsUserId(false);setCooldown(0);onClearError?.();}
 function chooseMethod(next){setMethod(next);try{localStorage.setItem('membership-login-method',next);}catch{}setUserId('');change('login');}
 async function requestCode(data){const result=await requestApi('otp-request','POST',data);setRecovery(data);if(data.phone)setPhone(data);setChallenge(result.challengeId);setMode('otp');setCooldown(result.resendAfter||60);setNotice(result.message||'');}
 async function submit(event){
  event.preventDefault();if(inFlight.current)return;inFlight.current=true;
  const data=Object.fromEntries(new FormData(event.currentTarget));setLocalError('');setNotice('');onClearError?.();setBusy(true);
  try{
   if(mode==='login'){if(method==='phone')setPhone({phone:data.phone,country:data.country});await onSignIn(data);}
   else if(mode==='setup')await requestCode({...data,channel});
   else if(mode==='otp'){const result=await requestApi('otp-verify','POST',{challengeId:challenge,code:data.code});setResetToken(result.resetToken);setMode('password');}
   else{await requestApi('otp-set-password','POST',{challengeId:challenge,resetToken,password:data.password,confirmPassword:data.confirmPassword});setMode('login');setChallenge(null);setResetToken(null);setNeedsUserId(false);setNotice('Password saved. Sign in with your email, mobile number or User ID.');}
  }catch(error){
   if(['MEMBERSHIP_EXPIRED','MEMBER_INACTIVE','SUBSCRIPTION_EXPIRED'].includes(error.code)){showMessage(error.message,{code:error.code,organizationName:error.organizationName});setLocalError('');return;}
   setLocalError(error.message);
   if(error.code==='ACCOUNT_SELECTION_REQUIRED')setNeedsUserId(true);
   if(error.code==='PASSWORD_SETUP_REQUIRED'){setChannel(method==='email'?'email':'whatsapp');setMode('setup');}
  }finally{inFlight.current=false;setBusy(false);}
 }
 async function resend(){if(inFlight.current)return;inFlight.current=true;setBusy(true);setLocalError('');try{await requestCode({...recovery,challengeId:challenge});}catch(error){setLocalError(error.message);}finally{inFlight.current=false;setBusy(false);}}
 const disabled=busy||signingIn;
 const emailField=mode==='login'&&method==='email'||mode==='setup'&&channel==='email';
 const phoneField=mode==='login'&&method==='phone'||mode==='setup'&&channel==='whatsapp';
 const idField=mode==='login'&&(method==='id'||needsUserId)||mode==='setup'&&(needsUserId||!!userId);
 return <div className={'login-page'+(nativeApp?' native-login-page':'')+(mode!=='login'?' verification-page':'')}>
  <div className="login-ambient" aria-hidden="true"/>
  <section data-card-surface="" className="login-panel" aria-labelledby="loginTitle">
   <header className="login-panel-header"><h1 id="loginTitle" className="system-title"><span>Membership Management</span><span>System</span></h1><p className="login-brand-caption">Your members. Your team. One workspace.</p></header>
   <form key={mode+method} className={'login-form phone-login-form '+(mode!=='login'?'verification-form':'')} onSubmit={submit} aria-busy={disabled}>
    <div className="auth-intro"><h2>{mode==='login'?'Welcome back':mode==='setup'?'Set or reset your password':mode==='otp'?'Check your '+(channel==='email'?'email':'WhatsApp'):'Choose your password'}</h2><p>{mode==='login'?'Choose a sign-in method to continue.':mode==='setup'?'We will send a verification code to your registered contact.':mode==='otp'?'Enter the six-digit code sent to your registered '+(channel==='email'?'email address.':'mobile number.'):'Save a password to use with any sign-in method.'}</p></div>
    {mode==='login'&&<div className="login-methods" role="group" aria-label="Login method">{[['phone','Mobile'],['email','Email'],['id','User ID']].map(([value,label])=><button key={value} type="button" aria-pressed={method===value} disabled={disabled} onClick={()=>chooseMethod(value)}><MethodIcon type={value}/>{label}</button>)}</div>}
    {mode==='setup'&&<div className="verification-tabs auth-recovery-methods" role="group" aria-label="OTP delivery">{[['whatsapp','WhatsApp'],['email','Email']].map(([value,label])=><button key={value} type="button" aria-pressed={channel===value} disabled={disabled} onClick={()=>{setChannel(value);setLocalError('');setNeedsUserId(false);onClearError?.();}}><MethodIcon type={value==='email'?'email':'phone'}/>{label}</button>)}</div>}
    {emailField&&<div className="auth-field"><label htmlFor="loginEmail">Email address</label><input id="loginEmail" type="email" name="email" placeholder="you@example.com" autoComplete={mode==='login'?'username':'email'} autoCapitalize="none" spellCheck={false} value={emailAddress} onChange={e=>{setEmailAddress(e.target.value);if(needsUserId)setNeedsUserId(false);}} required maxLength={254}/></div>}
    {phoneField&&<div className="auth-field"><label htmlFor="loginPhone">Mobile number</label><PhoneInput id="loginPhone" placeholder="Enter mobile number" autoComplete="tel-national" pattern="[+0-9 ]{6,24}" maxLength={24} defaultValue={phone?normalizeWhatsAppPhone(phone.phone,phone.country)||'':''}/></div>}
    {idField&&<div className="auth-field"><label htmlFor="loginUserId">User ID</label><input id="loginUserId" name="userId" placeholder="Enter your User ID" autoComplete={method==='id'&&mode==='login'?'username':'off'} autoCapitalize="none" spellCheck={false} value={userId} onChange={e=>setUserId(e.target.value)} required maxLength={100}/>{needsUserId&&<p className="auth-field-help">Your contact is shared by more than one account. Use the ID assigned by your organization.</p>}</div>}
    {mode==='login'&&<Secret name="password" label="Password" autoComplete="current-password"/>}
    {mode==='otp'&&<div className="auth-field"><label htmlFor="loginOtp">Verification code</label><input id="loginOtp" className="verification-code" name="code" placeholder="000000" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoFocus/></div>}
    {mode==='password'&&<><Secret name="password" label="New password"/><Secret name="confirmPassword" label="Confirm password"/></>}
    {(localError||error)&&<MessageNotice>{localError||error}</MessageNotice>}{notice&&<MessageNotice>{notice}</MessageNotice>}
    <button className="login-submit" disabled={disabled}>{disabled?'Please wait...':mode==='login'?'Sign in':mode==='setup'?(channel==='email'?'Send email code':'Send WhatsApp code'):mode==='otp'?'Verify code':'Save password'}{mode==='login'&&!disabled&&<span aria-hidden="true">&#8594;</span>}</button>
    {mode==='login'?<div className="login-links"><button type="button" disabled={disabled} onClick={()=>{setChannel(method==='email'?'email':'whatsapp');change('setup');}}>Set or reset password</button></div>:<div className="login-links">{mode==='otp'&&<button type="button" onClick={resend} disabled={disabled||cooldown>0}>{cooldown?'Resend code in '+cooldown+'s':'Resend code'}</button>}<button type="button" disabled={disabled} onClick={()=>change('login')}>Back to sign in</button></div>}
   </form>
  </section>
  <footer className="login-footer"><span>Version 1.0.0</span><span>Powered by Digigraptek</span></footer>
 </div>;
}
