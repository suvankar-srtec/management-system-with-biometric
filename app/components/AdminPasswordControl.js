'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {requestApi} from '../../lib/api-client.mjs';
import styles from './AdminPasswordControl.module.css';
function Pencil(){return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6ZM14 5l5 5"/></svg>;}
function PasswordDialog({admin,ready,onClose,onSaved,endpoint,kind,accountLabel}){
 const dialog=useRef(null),id=useId();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[visible,setVisible]=useState(false);
 useEffect(()=>{const element=dialog.current,previous=document.activeElement;element.showModal();return()=>{element.close();if(previous?.isConnected)previous.focus();};},[]);
 async function save(event){
  event.preventDefault();const form=event.currentTarget,values=new FormData(form),password=values.get('password'),confirmPassword=values.get('confirmPassword');
  if(password!==confirmPassword){setError('Passwords do not match');return;}
  setBusy(true);setError('');
  try{await requestApi(endpoint,'POST',{id:admin.id,password,confirmPassword,...(kind?{kind}:{})});form.reset();onSaved();}catch(error){setError(error.message);}finally{setBusy(false);}
 }
 return createPortal(<dialog className={styles.dialog} ref={dialog} aria-labelledby={id+'title'} onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
  <form onSubmit={save}>
   <header><div><h2 id={id+'title'}>{ready?'Reset':'Set'} {accountLabel} password</h2><p>{admin.name} · {admin.userId}</p></div><button type="button" className="secondary" aria-label="Close password editor" disabled={busy} onClick={onClose}>&times;</button></header>
   <div className={styles.fields}>
    <label htmlFor={id+'new'}>New password</label><div className={styles.password}><input id={id+'new'} name="password" type={visible?'text':'password'} autoComplete="new-password" required autoFocus disabled={busy}/><button type="button" className="secondary" onClick={()=>setVisible(!visible)} aria-label={visible?'Hide new password':'Show new password'} aria-pressed={visible}>{visible?'Hide':'Show'}</button></div>
    <label htmlFor={id+'confirm'}>Confirm password</label><input id={id+'confirm'} name="confirmPassword" type="password" autoComplete="new-password" required disabled={busy}/>
    {error&&<p className={styles.error} role="alert">{error}</p>}
   </div>
   <footer><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button disabled={busy}>{busy?'Saving...':'Save password'}</button></footer>
  </form>
 </dialog>,document.body);
}
export default function AdminPasswordControl({admin,disabled=false,endpoint='admin-password',kind,accountLabel='admin',compact=false}){
 const [open,setOpen]=useState(false),[saved,setSaved]=useState(false),[revealed,setRevealed]=useState(''),[revealing,setRevealing]=useState(false),[revealError,setRevealError]=useState('');
 const revealAllowed=endpoint==='admin-password'&&!kind;
 useEffect(()=>{if(!revealed)return;const hide=()=>setRevealed('');const timer=setTimeout(hide,20000);window.addEventListener('blur',hide);document.addEventListener('visibilitychange',hide);return()=>{clearTimeout(timer);window.removeEventListener('blur',hide);document.removeEventListener('visibilitychange',hide);};},[revealed]);
 async function reveal(){if(revealed){setRevealed('');return;}if(revealing)return;setRevealing(true);setRevealError('');try{const data=await requestApi(endpoint,'POST',{id:admin.id,action:'reveal'},{silent:true});setRevealed(data.password);}catch(failure){setRevealError(failure.message);}finally{setRevealing(false);}}
 const ready=admin.passwordReady||saved;
 return <span className={styles.control+(compact?' '+styles.compact:'')}><span className={styles.label}>Password</span><input className={styles.mask} aria-label={'Password status for '+admin.userId} type={revealed?'text':'password'} autoComplete="off" readOnly value={revealed||(ready?'********':'')} placeholder="Not set" tabIndex={-1}/>
 {revealAllowed&&<button type="button" className={'secondary '+styles.edit} disabled={disabled||revealing||!ready} aria-label={(revealed?'Hide':'Show')+' password for '+admin.userId} aria-pressed={!!revealed} onClick={()=>void reveal()}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{revealed&&<path d="m3 3 18 18"/>}</svg></button>}
 <button type="button" className={'secondary '+styles.edit} disabled={disabled} aria-label={(ready?'Reset':'Set')+' password for '+admin.userId} title={ready?'Reset password':'Set password'} onClick={()=>{setRevealed('');setRevealError('');setOpen(true);}}><Pencil/></button>{revealError&&<small role="alert" className={styles.error}>{revealError}</small>}{saved&&<small role="status" className={styles.saved}>Updated</small>}{open&&<PasswordDialog endpoint={endpoint} kind={kind} accountLabel={accountLabel} admin={admin} ready={ready} onClose={()=>setOpen(false)} onSaved={()=>{setSaved(true);setOpen(false);}}/>}</span>;
}
