'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {normalizeWhatsAppPhone as loginPhone} from '../../lib/whatsapp.mjs';
import styles from './ReturningMemberLookup.module.css';
export default function ReturningMemberLookup({contact,onSelect,onStateChange,disabled,numberError='',numberLoading=false}){
 const phone=loginPhone(contact?.phone,contact?.country);
 const dialog=useRef(null),[expanded,setExpanded]=useState(false);
 const [state,setState]=useState({phone:null,matches:[],loading:false,error:''}),[allowNew,setAllowNew]=useState(''),[selecting,setSelecting]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!phone){setState({phone:null,matches:[],loading:false,error:''});return;}
  let current=true;const controller=new AbortController();setExpanded(false);setAllowNew('');setState({phone,matches:[],loading:true,error:''});
  const timer=setTimeout(()=>fetch('/api/returning-member',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error);return result;}).then(result=>{if(current)setState({phone,matches:result.matches,loading:false,error:''});}).catch(()=>{if(current)setState({phone,matches:[],loading:false,error:'Unable to check existing members. Please retry.'});}),400);
  return()=>{current=false;clearTimeout(timer);controller.abort();};
 },[phone,retry]);
 const loading=!!phone&&(state.phone!==phone||state.loading)||selecting;
 const needsChoice=state.phone===phone&&state.matches.length>0&&allowNew!==phone;
 useEffect(()=>onStateChange({loading,needsChoice,error:state.phone===phone&&!!state.error}),[loading,needsChoice,state.phone,state.error,phone,onStateChange]);
 useEffect(()=>{const element=dialog.current;if(!element)return;if(expanded&&!element.open)element.showModal();else if(!expanded&&element.open)element.close();},[expanded,phone]);
 if(!phone)return numberError?<small className="member-phone-error" role="alert">{numberError}</small>:null;
 async function choose(member){setSelecting(true);try{await onSelect(member);}catch(error){setState(previous=>({...previous,error:error.message}));}finally{setSelecting(false);}}
 const matches=state.phone===phone?state.matches:[],error=state.phone===phone?state.error:'';
 return <>
  <div className={styles.statusRow} aria-live="polite">
   {numberError&&<small className="member-phone-error" role="alert">{numberError}</small>}
   {numberError&&<span className={styles.separator} aria-hidden="true">|</span>}
   {loading||numberLoading?<small className={styles.checking}>Checking...</small>:error?<small className={styles.failed}>Check failed <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></small>:matches.length?<button type="button" className={styles.existing} onClick={()=>setExpanded(true)}>Existing Member</button>:<small className={styles.available}>No Existing Member</small>}
  </div>
  {typeof document!=='undefined'&&createPortal(<dialog ref={dialog} className={styles.dialog} aria-labelledby="existing-member-title" onCancel={event=>{event.preventDefault();setExpanded(false);}}>
   <header><h2 id="existing-member-title">Existing members</h2><button type="button" className="secondary" aria-label="Close existing members" onClick={()=>setExpanded(false)}>&times;</button></header>
   <div className={styles.matches}>{matches.map(member=><article key={member.id}><div><strong>{member.name}</strong><small>{member.memberId} &middot; {member.locationName||'Unassigned branch'} &middot; {member.requiresRenewal?'Expired':member.archived?'Deleted':'Active'}</small><span className={(member.fingerprintRegistered||member.fingerprintBackedUp)?styles.enrolled:styles.missing}>{member.fingerprintBackedUp?'Fingerprint saved':member.fingerprintRegistered?'Fingerprint linked':'No saved fingerprint'}</span></div><button type="button" disabled={disabled||selecting} onClick={()=>choose(member)}>{member.requiresRenewal?'Renew & pay':member.archived?'Restore member':'Use existing member'}</button></article>)}</div>
   {error&&<p role="alert">{error}</p>}
   <footer><button type="button" className="secondary" aria-pressed={allowNew===phone} disabled={disabled||selecting} onClick={()=>{setAllowNew(phone);setExpanded(false);}}>Different person</button><button type="button" onClick={()=>setExpanded(false)}>Close</button></footer>
  </dialog>,document.body)}
 </>;
}
