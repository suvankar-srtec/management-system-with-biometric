'use client';
import {useEffect,useId,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import styles from './BiometricEnrollmentFields.module.css';
export default function BiometricEnrollmentFields({kind,locationId,locationName,onStateChange,disabled=false}){
 const id=useId(),[devices,setDevices]=useState([]),[deviceId,setDeviceId]=useState(''),[pin,setPin]=useState(''),[token,setToken]=useState(''),[status,setStatus]=useState('idle'),[error,setError]=useState(''),[loading,setLoading]=useState(false),[requesting,setRequesting]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  setToken('');setStatus('idle');setError('');setDevices([]);setDeviceId('');setLoading(false);
  if(!locationId&&!locationName)return;
  const controller=new AbortController();setLoading(true);
  fetch('/api/biometric-enrollment?'+new URLSearchParams(locationId?{locationId}:{locationName}),{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error);setDevices(result.devices);if(result.devices.length===1)setDeviceId(String(result.devices[0].id));}).catch(error=>{if(!controller.signal.aborted)setError(error.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[locationId,locationName,retry]);
 useEffect(()=>{onStateChange?.({required:devices.length>0,verified:status==='verified',loading,error:!!error});},[devices.length,status,loading,error,onStateChange]);
 useEffect(()=>{
  if(!token||status==='expired')return;let active=true,pending=false;
  async function poll(){if(pending||document.hidden)return;pending=true;try{const result=await requestApi('biometric-enrollment','POST',{action:'status',token},{silent:true});if(active){setStatus(result.status);setError('');}}catch(error){if(active){setError(error.message);if(error.status===409){setStatus('expired');setToken('');}}}finally{pending=false;}}
  void poll();const timer=setInterval(poll,2500);return()=>{active=false;clearInterval(timer);};
 },[token]);
 async function start(){setRequesting(true);setError('');try{const result=await requestApi('biometric-enrollment','POST',{action:'start',deviceId:Number(deviceId),pin:pin.trim(),kind});setToken(result.token);setStatus('waiting');}catch(error){setError(error.message);}finally{setRequesting(false);}}
 function reset(){setToken('');setStatus('idle');setError('');}
 if(!devices.length&&!loading&&!error)return null;
 return <section className={styles.section} aria-label="Fingerprint enrollment">
  <header><h3>Fingerprint enrollment</h3><p>The company has assigned a biometric device to this branch. Verify this person's fingerprint before saving.</p></header>
  {loading&&<p role="status">Checking assigned device...</p>}
  {devices.length>1&&<label>Assigned device<select value={deviceId} disabled={disabled||!!token} onChange={e=>{setDeviceId(e.target.value);reset();}}><option value="">Select device</option>{devices.map(device=><option key={device.id} value={device.id}>{device.name}</option>)}</select></label>}
  {devices.length===1&&<p><strong>Device:</strong> {devices[0].name}</p>}
  {!!devices.length&&<>
   <label htmlFor={id}>User ID on the biometric terminal<input id={id} value={pin} maxLength={64} disabled={disabled||!!token} onChange={e=>{setPin(e.target.value);reset();}} placeholder="For example, E105" autoComplete="off"/></label>
   <ol><li>At the terminal, enroll this person's fingerprint using the User ID above.</li><li>Click <strong>Wait for fingerprint scan</strong>, then ask them to scan their enrolled finger once.</li><li>After verification, save this form. The account and device User ID are linked automatically.</li></ol>
   <div className={styles.actions}>{!token?<button type="button" disabled={disabled||requesting||!deviceId||!pin.trim()} onClick={start}>{requesting?'Starting...':'Wait for fingerprint scan'}</button>:<button type="button" className="secondary" disabled={disabled} onClick={reset}>Start again</button>}<span role="status" className={status==='verified'?styles.verified:''}>{status==='verified'?'Fingerprint scan verified':status==='waiting'?'Waiting for a new fingerprint scan...':status==='expired'?'Verification expired':''}</span></div>
  </>}
  {error&&<p className={styles.error} role="alert">{error} {!devices.length&&<button type="button" disabled={disabled||loading} onClick={()=>setRetry(n=>n+1)}>Retry device check</button>}</p>}
  <input type="hidden" name="biometricEnrollmentToken" value={status==='verified'?token:''}/>
 </section>;
}
