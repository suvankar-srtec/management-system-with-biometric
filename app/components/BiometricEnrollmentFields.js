'use client';
import {useEffect,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import {readerEnrollmentMethods,selectedEnrollmentMethod} from '../../lib/biometric-enrollment-methods.mjs';
import styles from './BiometricEnrollmentFields.module.css';
const cancel=token=>fetch('/api/biometric-enrollment',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel',token}),keepalive:true}).catch(()=>{});
export default function BiometricEnrollmentFields({kind,locationId,locationName,onStateChange,disabled=false,active=true,accountPrefix,memberId,autoSaveState}){
 const [method,setMethod]=useState('');
 const [startRequested,setStartRequested]=useState(false);
 const [userId,setUserId]=useState(''),[devices,setDevices]=useState([]),[deviceId,setDeviceId]=useState(''),[token,setToken]=useState(''),[status,setStatus]=useState('idle'),[progress,setProgress]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(false),[requesting,setRequesting]=useState(false),[retry,setRetry]=useState(0),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  setMethod('');setStartRequested(false);setToken('');setUserId('');setStatus('idle');setProgress('');setError('');setDevices([]);setDeviceId('');setLoading(false);setRequesting(false);
  if(!locationId&&!locationName)return;
  const controller=new AbortController();setLoading(true);
  fetch('/api/biometric-enrollment?'+new URLSearchParams(locationId?{locationId,...(memberId?{memberId}:{})}:{locationName,...(memberId?{memberId}:{})}),{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error);setDevices(result.devices);const linked=result.devices.find(device=>device.linked_pin);if(linked){setDeviceId(String(linked.id));setUserId(linked.linked_pin);setStatus('linked');}else if(result.devices.some(device=>device.fingerprint_status==='restoring')){setDeviceId(String(result.devices.find(device=>device.fingerprint_status==='restoring').id));setStatus('restoring');}else if(result.devices.length===1)setDeviceId(String(result.devices[0].id));}).catch(error=>{if(!controller.signal.aborted)setError(error.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[locationId,locationName,retry,memberId]);
 useEffect(()=>{onStateChange?.({required:devices.length>0,verified:status==='verified'||status==='linked',loading:loading||requesting||status==='restoring',error:!!error,userId});},[devices.length,status,loading,requesting,error,userId,onStateChange]);
 const selected=devices.find(device=>String(device.id)===deviceId),methods=readerEnrollmentMethods(selected),remote=methods.remote;
 const faceAvailable=methods.face;
 const enrollmentMethod=selectedEnrollmentMethod(methods,method),face=enrollmentMethod==='face';
 const methodLabel=face?'Face':'Fingerprint';
 const selectionPrompt=faceAvailable?(methods.fingerprint?'Choose Face or Fingerprint':'Choose Face'):methods.fingerprint?'Choose Fingerprint to start registration':'No enrollment method is available for this reader.';
 const startReady=active||!!token;
 const prefix=accountPrefix||(kind==='member'?'ME':'EM');
 function chooseDevice(value){
  if(token)void cancel(token);
  const device=devices.find(item=>String(item.id)===value);
  setMethod('');setStartRequested(false);setToken('');setUserId(device?.linked_pin||'');setProgress('');setError('');setRequesting(false);
  setStatus(device?.linked_pin?'linked':device?.fingerprint_status==='restoring'?'restoring':'idle');setDeviceId(value);
 }
 function chooseMethod(value){
  if(token)void cancel(token);
  setMethod(value);setStartRequested(false);setToken('');setUserId('');setStatus('idle');setProgress('');setError('');
 }
 useEffect(()=>{
  if(!deviceId||!enrollmentMethod||disabled||!startReady||remote&&!startRequested||selected?.linked_pin||selected?.fingerprint_status==='restoring')return;
  let active=true;
  const ticket=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const abandon=()=>{active=false;void cancel(ticket);};
  window.addEventListener('pagehide',abandon);
  setToken('');setUserId('');setStatus('idle');setError('');setRequesting(true);
  requestApi('biometric-enrollment','POST',{action:remote?'remote':'automatic',deviceId:Number(deviceId),kind,token:ticket,method:enrollmentMethod,...(memberId?{memberId}:{}),...(remote?{accountPrefix:prefix}:{})},{silent:true}).then(result=>{if(remote&&result.method!==enrollmentMethod){void cancel(ticket);throw Error('Registration method changed. Refresh this page before retrying.');}if(active){setToken(result.token);setUserId(result.userId||'');setStatus('waiting');}else void cancel(ticket);}).catch(error=>{if(active)setError(error.message);}).finally(()=>{if(active)setRequesting(false);});
  return()=>{window.removeEventListener('pagehide',abandon);abandon();};
 },[deviceId,kind,attempt,startReady,remote,prefix,memberId,enrollmentMethod,startRequested,selected?.linked_pin,selected?.fingerprint_status]);
 useEffect(()=>{
  if(!token||!['waiting','enrolling'].includes(status))return;let active=true,pending=false;
  async function poll(){if(pending||document.hidden)return;pending=true;try{const result=await requestApi('biometric-enrollment','POST',{action:'status',token},{silent:true});if(active){setStatus(result.status);setProgress(result.message||'');if(result.userId)setUserId(result.userId);setError(result.issue||'');}}catch(error){if(active){setError(error.message);if(error.status===409){setStatus('expired');setToken('');}}}finally{pending=false;}}
  void poll();const timer=setInterval(poll,2000);return()=>{active=false;clearInterval(timer);};
 },[token,status]);
 useEffect(()=>{if(status!=='restoring')return;const timer=setInterval(()=>setRetry(n=>n+1),3000);return()=>clearInterval(timer);},[status]);
 if(!devices.length&&!loading&&!error)return null;
 const linked=status==='linked',verified=status==='verified'||linked;
 return <section className={styles.section} aria-label="Biometric enrollment">
  <header><h3>Biometric registration</h3></header>
  {loading&&<p role="status">Checking assigned device...</p>}
  {devices.length>1&&<label>Device<select value={deviceId} disabled={disabled} onChange={e=>chooseDevice(e.target.value)}><option value="">Select device</option>{devices.map(device=><option key={device.id} value={device.id}>{device.name}</option>)}</select></label>}
  {!!deviceId&&remote&&status!=='linked'&&status!=='restoring'&&<label>Registration method<select aria-label="Registration method" value={enrollmentMethod} disabled={disabled||requesting||['waiting','enrolling'].includes(status)||!faceAvailable&&!methods.fingerprint} onChange={event=>chooseMethod(event.target.value)}>{(!enrollmentMethod||faceAvailable)&&<option value="">Choose registration method</option>}{methods.fingerprint&&<option value="fingerprint">Fingerprint</option>}{faceAvailable&&<option value="face">Face</option>}</select></label>}
  {!!deviceId&&remote&&!methods.faceKnown&&!loading&&!verified&&<p>Face registration is available only after this reader reports face support. <button type="button" className="secondary" disabled={disabled||requesting||['waiting','enrolling'].includes(status)} onClick={()=>setRetry(n=>n+1)}>Refresh reader</button></p>}
  {!!deviceId&&<div className={styles.scan} role="status" aria-live="polite">
   <span className={verified?styles.tick:styles.fingerprint} aria-hidden="true">{verified?<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m5 12 4 4L19 6"/></svg>:face?<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3"/><path d="M8 11V9a4 4 0 0 1 8 0v2a4 4 0 0 1-8 0Zm-2 9a6 6 0 0 1 12 0"/></svg>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M8 16v-5a4 4 0 0 1 8 0v4M5 14v-3a7 7 0 0 1 14 0v3M11 21c1-3 1-6 1-10M7 20c1-2 1-4 1-4M16 19c0-1 0-2 0-3M3 9a9 9 0 0 1 18 0"/></svg>}</span>
   <div><strong className={verified?styles.verified:''}>{status==='restoring'?'Restoring saved fingerprint...':linked?'Biometric already enrolled':verified?methodLabel+' verified':error?'Enrollment needs attention':requesting?'Getting ready...':!enrollmentMethod?selectionPrompt:remote?(status==='enrolling'?(face?'Face request sent — waiting for capture':'Place your finger on the device'):'Enrollment queued'):'Scan your fingerprint on the device'}</strong><p>{status==='restoring'?'Keep the device receiver online. Your saved fingerprint will be restored automatically.':linked?'Saved device User ID '+userId+' is linked to this account. No new enrollment is needed.':verified?(autoSaveState!==undefined?(autoSaveState==='saved'?'User ID '+userId+' is linked to this account.':autoSaveState==='error'?'Account linking failed. Check the error below.':'Linking verified biometric to this account...'):(userId?'User ID '+userId+' is ready. Save to link your account.':'Your biometric is ready. Save to link your account.')):remote&&status==='enrolling'?(face?'If the reader opens its Face screen, follow the camera prompts. Registration is verified only after a fresh face capture.':'Follow the device prompts to capture your finger.'):progress||devices.find(device=>String(device.id)===deviceId)?.name}</p></div>
  </div>}
  {remote&&enrollmentMethod&&!startRequested&&!verified&&status!=='restoring'&&<div className={styles.actions}><button type="button" disabled={disabled||loading||requesting||!active} onClick={()=>setStartRequested(true)}>Start {methodLabel} registration</button></div>}
  {remote&&['waiting','enrolling'].includes(status)&&<div className={styles.actions}><button type="button" className="secondary" onClick={()=>{void cancel(token);setMethod('');setStartRequested(false);setToken('');setStatus('idle');setError('Exit the registration screen on the reader before starting again.');}}>Cancel registration</button></div>}
  {error&&<p className={styles.error} role="alert">{error} <button type="button" className="secondary" disabled={disabled||loading||requesting} onClick={async()=>{if(token)await cancel(token);if(!devices.length)setRetry(n=>n+1);else setAttempt(n=>n+1);}}>Retry</button></p>}
  <input type="hidden" name="biometricEnrollmentToken" value={verified&&!linked?token:''}/>
 </section>;
}
