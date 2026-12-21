'use client';
import {useEffect,useState} from 'react';
import {normalizeWhatsAppPhone as loginPhone} from '../../lib/whatsapp.mjs';
import styles from './ReturningMemberLookup.module.css';
export default function ReturningMemberLookup({contact,onSelect,onStateChange,disabled}){
 const phone=loginPhone(contact?.phone,contact?.country);
 const [state,setState]=useState({phone:null,matches:[],loading:false,error:''}),[allowNew,setAllowNew]=useState(''),[selecting,setSelecting]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!phone){setState({phone:null,matches:[],loading:false,error:''});return;}
  let current=true;const controller=new AbortController();setAllowNew('');setState({phone,matches:[],loading:true,error:''});
  const timer=setTimeout(()=>fetch('/api/returning-member',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error);return result;}).then(result=>{if(current)setState({phone,matches:result.matches,loading:false,error:''});}).catch(()=>{if(current)setState({phone,matches:[],loading:false,error:'Unable to check existing members. Please retry.'});}),400);
  return()=>{current=false;clearTimeout(timer);controller.abort();};
 },[phone,retry]);
 const loading=!!phone&&(state.phone!==phone||state.loading)||selecting;
 const needsChoice=state.phone===phone&&state.matches.length>0&&allowNew!==phone;
 useEffect(()=>onStateChange({loading,needsChoice,error:state.phone===phone&&!!state.error}),[loading,needsChoice,state.phone,state.error,phone,onStateChange]);
 if(!phone)return null;
 async function choose(member){setSelecting(true);try{await onSelect(member);}catch(error){setState(previous=>({...previous,error:error.message}));}finally{setSelecting(false);}}
 return <section className={styles.panel} aria-label="Existing member check" aria-busy={loading}>
  {loading?<p role="status">Checking existing member records...</p>:state.error?<p role="alert">{state.error} <button type="button" className="secondary" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>:state.matches.length>0?<>
   <h3>Members with this mobile number</h3><p>Select the same person to keep their User ID and history. Expired memberships require renewal payment.</p>
   <div className={styles.matches}>{state.matches.map(member=><article key={member.id}><div><strong>{member.name}</strong><small>{member.memberId} · {member.locationName||'Unassigned branch'} · {member.requiresRenewal?'Expired — payment required':member.archived?'Deleted':'Existing member'}</small><span className={(member.fingerprintRegistered||member.fingerprintBackedUp)?styles.enrolled:styles.missing}>{member.fingerprintBackedUp?'Fingerprint securely saved':member.fingerprintRegistered?'Fingerprint linked':'No saved fingerprint link'}</span></div><button type="button" disabled={disabled||selecting} onClick={()=>choose(member)}>{member.requiresRenewal?'Renew & pay':member.archived?'Restore member':'Use existing member'}</button></article>)}</div>
   <p className={styles.note}>Expired members are reactivated only after renewal payment is recorded. Their original User ID and history are kept.</p>
   <button type="button" className="secondary" aria-pressed={allowNew===phone} disabled={disabled||selecting} onClick={()=>setAllowNew(phone)}>{allowNew===phone?'Different person selected':'Different person — continue as new'}</button>
  </>:<p role="status">No existing member found for this mobile number.</p>}
 </section>;
}
