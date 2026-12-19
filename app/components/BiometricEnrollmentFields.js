'use client';
import {useEffect,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import styles from './BiometricEnrollmentFields.module.css';
const cancel=token=>fetch('/api/biometric-enrollment',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel',token}),keepalive:true}).catch(()=>{});
export default function BiometricEnrollmentFields({kind,locationId,locationName,onStateChange,disabled=false,active=true,accountPrefix}){
 const [userId,setUserId]=useState(''),[devices,setDevices]=useState([]),[deviceId,setDeviceId]=useState(''),[token,setToken]=useState(''),[status,setStatus]=useState('idle'),[error,setError]=useState(''),[loading,setLoading]=useState(false),[requesting,setRequesting]=useState(false),[retry,setRetry]=useState(0),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  setToken('');setUserId('');setStatus('idle');setError('');setDevices([]);setDeviceId('');setLoading(false);setRequesting(false);
  if(!locationId&&!locationName)return;
  const controller=new AbortController();setLoading(true);
  fetch('/api/biometric-enrollment?'+new URLSearchParams(locationId?{locationId}:{locationName}),{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error);setDevices(result.devices);if(result.devices.length===1)setDeviceId(String(result.devices[0].id));}).catch(error=>{if(!controller.signal.aborted)setError(error.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[locationId,locationName,retry]);
 useEffect(()=>{onStateChange?.({required:devices.length>0,verified:status==='verified',loading:loading||requesting,error:!!error,userId});},[devices.length,status,loading,requesting,error,userId,onStateChange]);
 const remote=devices.find(device=>String(device.id)===deviceId)?.remote_enrollment_enabled===true;
 const startReady=active||!!token;
 const prefix=accountPrefix||(kind==='member'?'ME':'EM');
 useEffect(()=>{
  if(!deviceId||disabled||!startReady)return;
  let active=true;
  const ticket=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const abandon=()=>{active=false;void cancel(ticket);};
  window.addEventListener('pagehide',abandon);
  setToken('');setUserId('');setStatus('idle');setError('');setRequesting(true);
  requestApi('biometric-enrollment','POST',{action:remote?'remote':'automatic',deviceId:Number(deviceId),kind,token:ticket,...(remote?{accountPrefix:prefix}:{})},{silent:true}).then(result=>{if(active){setToken(result.token);setUserId(result.userId||'');setStatus('waiting');}else void cancel(ticket);}).catch(error=>{if(active)setError(error.message);}).finally(()=>{if(active)setRequesting(false);});
  return()=>{window.removeEventListener('pagehide',abandon);abandon();};
 },[deviceId,kind,attempt,startReady,remote,prefix]);
 useEffect(()=>{
  if(!token||!['waiting','enrolling'].includes(status))return;let active=true,pending=false;
  async function poll(){if(pending||document.hidden)return;pending=true;try{const result=await requestApi('biometric-enrollment','POST',{action:'status',token},{silent:true});if(active){setStatus(result.status);if(result.userId)setUserId(result.userId);setError('');}}catch(error){if(active){setError(error.message);if(error.status===409){setStatus('expired');setToken('');}}}finally{pending=false;}}
  void poll();const timer=setInterval(poll,2000);return()=>{active=false;clearInterval(timer);};
 },[token,status]);
 if(!devices.length&&!loading&&!error)return null;
 const verified=status==='verified';
 return <section className={styles.section} aria-label="Fingerprint enrollment">
  <header><h3>Fingerprint</h3></header>
  {loading&&<p role="status">Checking assigned device...</p>}
  {devices.length>1&&<label>Device<select value={deviceId} disabled={disabled} onChange={e=>setDeviceId(e.target.value)}><option value="">Select device</option>{devices.map(device=><option key={device.id} value={device.id}>{device.name}</option>)}</select></label>}
  {!!deviceId&&<div className={styles.scan} role="status" aria-live="polite">
   <span className={verified?styles.tick:styles.fingerprint} aria-hidden="true">{verified?<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m5 12 4 4L19 6"/></svg>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M8 16v-5a4 4 0 0 1 8 0v4M5 14v-3a7 7 0 0 1 14 0v3M11 21c1-3 1-6 1-10M7 20c1-2 1-4 1-4M16 19c0-1 0-2 0-3M3 9a9 9 0 0 1 18 0"/></svg>}</span>
   <div><strong className={verified?styles.verified:''}>{verified?'Fingerprint verified':error?'Enrollment needs attention':requesting?'Getting ready...':remote?(status==='enrolling'?'Place your finger on the device':'Preparing the device...'):'Scan your fingerprint on the device'}</strong><p>{verified?(userId?'User ID '+userId+' is ready. Save to link your account.':'Your fingerprint is ready. Save to link your account.'):remote&&status==='enrolling'?'Follow the device prompts to capture your finger.':devices.find(device=>String(device.id)===deviceId)?.name}</p></div>
  </div>}
  {error&&<p className={styles.error} role="alert">{error} <button type="button" className="secondary" disabled={disabled||loading||requesting} onClick={()=>!devices.length?setRetry(n=>n+1):setAttempt(n=>n+1)}>Retry</button></p>}
  <input type="hidden" name="biometricEnrollmentToken" value={verified?token:''}/>
 </section>;
}
