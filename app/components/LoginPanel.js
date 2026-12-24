'use client';
import {MessageNotice,showMessage} from './MessagePopup';
import {useEffect,useRef,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import {loginIdentifier} from '../../lib/login-identifier.mjs';
import NavigationIcon from './NavigationIcon';

function Secret({name,label,autoComplete='new-password'}){
 const [visible,setVisible]=useState(false),id='auth-'+name;
 return <div className="auth-field"><label htmlFor={id}>{label}</label><div className="password-field"><input id={id} name={name} placeholder={label==='Password'?'Enter your password':label} type={visible?'text':'password'} autoComplete={autoComplete} required/><button type="button" className="password-toggle" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(!visible)}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg></button></div></div>;
}
const features=[['Members','members',10,50],['Attendance','attendance',25,18],['Payments','payments',50,7],['Plans','plans',75,18],['Biometrics','scan',90,50],['Branches','organization',75,82],['Your team','employees',50,93],['Reports','reports',25,82]];
function WorkspaceIllustration(){return <aside className="login-showcase" aria-label="Connected membership workspace"><div className="login-orbit" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none">{features.map(([name,,x,y])=><line key={name} x1="50" y1="50" x2={x} y2={y}/>)}</svg><div className="login-orbit-core"><span>D</span><strong>Digigraptek</strong></div>{features.map(([name,icon,x,y])=><div className="login-orbit-node" key={name} style={{left:x+'%',top:y+'%'}}><span><NavigationIcon name={icon} size={23}/></span><strong>{name}</strong></div>)}</div><div className="login-showcase-caption"><h2>One workspace. Every connection.</h2><p>Your members, team and attendance—working together.</p></div></aside>;}
export default function LoginPanel({onSignIn,error,onClearError,busy:signingIn}){
 const inFlight=useRef(false);
 const [mode,setMode]=useState('login'),[identifier,setIdentifier]=useState(''),[userId,setUserId]=useState(''),[needsUserId,setNeedsUserId]=useState(false);
 const [recovery,setRecovery]=useState(null),[challenge,setChallenge]=useState(null),[resetToken,setResetToken]=useState(null);
 const [localError,setLocalError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[cooldown,setCooldown]=useState(0);
 useEffect(()=>{if(new URLSearchParams(window.location.search).get('setup')==='1')setMode('setup');},[]);
 useEffect(()=>{if(!cooldown)return;const timer=setTimeout(()=>setCooldown(value=>Math.max(0,value-1)),1000);return()=>clearTimeout(timer);},[cooldown]);
 function change(next){if(next==='setup'&&!identifier.includes('@'))setIdentifier('');setMode(next);setLocalError('');setNotice('');setChallenge(null);setResetToken(null);setNeedsUserId(false);setCooldown(0);onClearError?.();}
 async function requestCode(data){const result=await requestApi('otp-request','POST',data);setRecovery(data);setChallenge(result.challengeId);setMode('otp');setCooldown(result.resendAfter||60);setNotice(result.message||'');}
 async function submit(event){
  event.preventDefault();if(inFlight.current)return;inFlight.current=true;
  const form=Object.fromEntries(new FormData(event.currentTarget));setLocalError('');setNotice('');onClearError?.();setBusy(true);
  try{
   if(mode==='login'||mode==='setup'){
    const contact=loginIdentifier(form.identifier,{recovery:mode==='setup'});if(mode==='setup'&&!contact.email)throw Error('Enter your registered email address to reset your password.');const data={...contact,...(needsUserId?{userId:form.userId}:{}),...(mode==='login'?{password:form.password}:{channel:'email'})};
    if(mode==='login')await onSignIn(data);else await requestCode(data);
   }else if(mode==='otp'){const result=await requestApi('otp-verify','POST',{challengeId:challenge,code:form.code});setResetToken(result.resetToken);setMode('password');}
   else{await requestApi('otp-set-password','POST',{challengeId:challenge,resetToken,password:form.password,confirmPassword:form.confirmPassword});change('login');setNotice('Password saved. You can sign in now.');}
  }catch(failure){
   if(['MEMBERSHIP_EXPIRED','MEMBER_INACTIVE','SUBSCRIPTION_EXPIRED'].includes(failure.code)){showMessage(failure.message,{code:failure.code,organizationName:failure.organizationName});return;}
   setLocalError(failure.message);if(failure.code==='ACCOUNT_SELECTION_REQUIRED')setNeedsUserId(true);if(failure.code==='PASSWORD_SETUP_REQUIRED')change('setup');
  }finally{inFlight.current=false;setBusy(false);}
 }
 async function resend(){if(inFlight.current)return;inFlight.current=true;setBusy(true);setLocalError('');try{await requestCode({...recovery,challengeId:challenge});}catch(failure){setLocalError(failure.message);}finally{inFlight.current=false;setBusy(false);}}
 const disabled=busy||signingIn,title={login:'Welcome back',setup:'Forgot password?',otp:'Check your email',password:'Set your password'}[mode];
 return <div className={'login-page login-split'+(mode!=='login'?' verification-page':'')}><WorkspaceIllustration/><section data-card-surface="" className="login-panel" aria-labelledby="loginTitle"><header className="login-panel-header"><div className="login-wordmark"><span aria-hidden="true">D</span><strong>Digigraptek</strong></div><p className="login-brand-caption">Membership Management System</p></header><form key={mode} className="login-form" onSubmit={submit} aria-busy={disabled}><div className="auth-intro"><h1 id="loginTitle">{title}</h1><p>{mode==='login'?'Sign in to your company workspace.':mode==='setup'?'Enter your registered email address to reset your password.':mode==='otp'?'Enter the six-digit verification code.':'Choose a password for your account.'}</p></div>
  {['login','setup'].includes(mode)&&<div className="auth-field"><label htmlFor="loginIdentifier">{mode==='setup'?'Email address':'Email or mobile number'}</label><input id="loginIdentifier" name="identifier" type={mode==='setup'?'email':'text'} autoComplete={mode==='setup'?'email':'username'} autoCapitalize="none" spellCheck={false} placeholder={mode==='login'?'Email, mobile number or User ID':'Your registered email address'} value={identifier} onChange={event=>{setIdentifier(event.target.value);if(needsUserId)setNeedsUserId(false);}} required maxLength={254}/></div>}
  {needsUserId&&['login','setup'].includes(mode)&&<div className="auth-field"><label htmlFor="loginUserId">User ID</label><input id="loginUserId" name="userId" autoComplete="off" value={userId} onChange={event=>setUserId(event.target.value)} required maxLength={100}/><p className="auth-field-help">This contact belongs to more than one account. Enter your assigned User ID.</p></div>}
  {mode==='login'&&<><Secret name="password" label="Password" autoComplete="current-password"/><div className="login-forgot"><button type="button" disabled={disabled} onClick={()=>change('setup')}>Forgot password?</button></div></>}
  {mode==='otp'&&<div className="auth-field"><label htmlFor="loginOtp">Verification code</label><input id="loginOtp" name="code" placeholder="000000" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoFocus/></div>}
  {mode==='password'&&<><Secret name="password" label="New password"/><Secret name="confirmPassword" label="Confirm password"/></>}
  {(localError||error)&&<MessageNotice>{localError||error}</MessageNotice>}{notice&&<MessageNotice>{notice}</MessageNotice>}
  <button className="login-submit" disabled={disabled}>{disabled?'Please wait…':{login:'Sign in',setup:'Send verification code',otp:'Verify code',password:'Save password'}[mode]}</button>
  <div className="login-links">{mode==='login'?<span>One account for your company workspace.</span>:<>{mode==='otp'&&<button type="button" disabled={disabled||cooldown>0} onClick={resend}>{cooldown?'Resend code in '+cooldown+'s':'Resend code'}</button>}<button type="button" disabled={disabled} onClick={()=>change('login')}>Back to sign in</button></>}</div>
 </form></section><footer className="login-footer"><span>Version 1.0.0</span><span>Powered by Digigraptek</span></footer></div>;
}
