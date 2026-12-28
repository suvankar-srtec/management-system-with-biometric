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
 const [open,setOpen]=useState(false),[saved,setSaved]=useState(false);
 const ready=admin.passwordReady||saved;
 return <span className={styles.control+(compact?' '+styles.compact:'')}><span className={styles.label}>Password</span><input className={styles.mask} aria-label={'Password status for '+admin.userId} type="password" readOnly value={ready?'********':''} placeholder="Not set" tabIndex={-1}/><button type="button" className={'secondary '+styles.edit} disabled={disabled} aria-label={(ready?'Reset':'Set')+' password for '+admin.userId} title={ready?'Reset password':'Set password'} onClick={()=>setOpen(true)}><Pencil/></button>{saved&&<small role="status" className={styles.saved}>Updated</small>}{open&&<PasswordDialog endpoint={endpoint} kind={kind} accountLabel={accountLabel} admin={admin} ready={ready} onClose={()=>setOpen(false)} onSaved={()=>{setSaved(true);setOpen(false);}}/>}</span>;
}
