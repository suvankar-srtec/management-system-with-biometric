'use client';
import {useEffect,useId,useState} from 'react';
import {DEFAULT_BRANCH_NAME} from '../../lib/gym-locations.mjs';
import styles from './AdminBiometricFields.module.css';

export default function AdminBiometricFields({adminId,value,onChange,disabled=false}){
 const prefix=useId(),[data,setData]=useState(null),[error,setError]=useState(''),[detecting,setDetecting]=useState(false),[detectionError,setDetectionError]=useState(''),[detectedDevices,setDetectedDevices]=useState([]);
 useEffect(()=>{if(!adminId)return;const controller=new AbortController();fetch('/api/biometric-admin?adminId='+adminId,{signal:controller.signal,cache:'no-store'}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);setData(body);}).catch(error=>{if(error.name!=='AbortError')setError(error.message);});return()=>controller.abort();},[adminId]);
 const devices=(data?.devices||[]).filter(row=>row.admin_id===adminId),locations=(data?.locations||[]).filter(row=>row.admin_id===adminId);
 async function detect(){
  setDetecting(true);setDetectionError('');
  try{
   const response=await fetch('/api/device-discovery',{signal:AbortSignal.timeout(10000),cache:'no-store'});
   const body=await response.json(),found=(Array.isArray(body.devices)?body.devices:[]).filter(device=>/^[A-Za-z0-9_-]{1,64}$/.test(device.serial||''));if(!response.ok)throw Error(body.error||'Cloud receiver unavailable. Please retry.');if(!found.length)throw Error(body.assignedCount?'All detected devices are already assigned. Connect an unassigned device to the cloud receiver.':'No unassigned device has contacted the cloud receiver. Check the device’s internet connection and cloud server settings.');
   setDetectedDevices(found);
   onChange(current=>current?.mode==='new'?{...current,resetConfirmed:false,serial:found.length===1?found[0].serial:found.some(device=>device.serial===current.serial)?current.serial:''}:current);
  }catch(error){setDetectedDevices([]);setDetectionError(error.name==='TimeoutError'?'Cloud detection timed out. Please retry.':error.message);}
  finally{setDetecting(false);}
 }
 useEffect(()=>{if(value?.mode==='new'&&!value.serial)detect();},[value?.mode]);
 function patch(update){onChange({...value,...update});}
 function choose(choice){
  if(!choice)return onChange(null);
  if(choice==='new')return onChange({mode:'new',name:'',serial:'',locationId:locations.length===1?String(locations[0].id):'',locationName:DEFAULT_BRANCH_NAME,enabled:true});
  const device=devices.find(row=>String(row.id)===choice);
  if(device)onChange({mode:'existing',deviceId:device.id,name:device.name,serial:device.serial,locationId:String(device.location_id),enabled:device.enabled});
 }
 return <section className={styles.section} aria-label="Biometric device setup">
  <header><h3>Biometric device setup</h3><p>Connect one device for all company user types in its assigned branch.</p></header>
  <input type="hidden" name="biometricSetup" value={value?JSON.stringify(value):''}/>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  {adminId?<label className={styles.selector}>Device<select value={value?.mode==='existing'?String(value.deviceId):value?.mode||''} disabled={disabled||!data} onChange={e=>choose(e.target.value)}><option value="">Keep current device settings</option>{devices.map(row=><option key={row.id} value={row.id}>{row.name} ({row.serial})</option>)}<option value="new">Register a new device</option></select></label>:
   <label className={styles.enable}><input type="checkbox" checked={!!value} disabled={disabled} onChange={e=>choose(e.target.checked?'new':'')}/><span>Set up a biometric device with this admin</span></label>}
  {!value&&<p className={styles.hint}>{adminId?'Select a registered device to edit it, or add a new device.':'Optional. You can also register a device after creating the company.'}</p>}
  {value&&<>
   <div className={styles.fields}>
    <label htmlFor={prefix+'name'}>Device name<input id={prefix+'name'} value={value.name} onChange={e=>patch({name:e.target.value})} disabled={disabled} maxLength={100} placeholder="Front entrance" required/></label>
    <label htmlFor={prefix+'serial'}>Device serial number<input id={prefix+'serial'} value={value.serial} disabled={disabled} readOnly maxLength={64} placeholder={detecting?'Detecting connected device...':'No device detected'}/></label>
    {value.mode==='new'&&detectedDevices.length>1&&<label htmlFor={prefix+'detected'}>Detected devices<select id={prefix+'detected'} value={value.serial||''} disabled={disabled||detecting} onChange={e=>patch({serial:e.target.value,resetConfirmed:false})}><option value="">Select a device</option>{detectedDevices.map(device=><option key={device.serial} value={device.serial}>{device.serial}{device.address?' — '+device.address:''}</option>)}</select></label>}
    {value.mode==='new'&&<div><button type="button" disabled={disabled||detecting} onClick={detect}>{detecting?'Detecting...':'Detect device'}</button>{detectionError&&<p role="status" className={styles.hint}>{detectionError}</p>}</div>}
    {value.mode==='new'&&detectedDevices.find(device=>device.serial===value.serial)?.requiresReset&&<label className={styles.enable}><input type="checkbox" required checked={value.resetConfirmed===true} onChange={event=>patch({resetConfirmed:event.target.checked})}/><span>Reader reset: previous users, fingerprints and attendance logs cleared.</span></label>}{value.mode==='new'&&adminId&&<label>Assigned branch<select value={value.locationId||''} disabled={disabled||!data} onChange={e=>patch({locationId:e.target.value})}><option value="">Create or reuse a branch by name</option>{locations.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
    {value.mode==='new'&&!value.locationId&&<label htmlFor={prefix+'branch'}>Branch name<input id={prefix+'branch'} value={value.locationName||''} onChange={e=>patch({locationName:e.target.value})} disabled={disabled} readOnly={!adminId} maxLength={120} placeholder="Default branch" required/></label>}
    {value.mode==='existing'&&<label>Assigned branch<input value={locations.find(row=>String(row.id)===value.locationId)?.name||'Registered branch'} readOnly/></label>}
   </div>
   <label className={styles.enable}><input type="checkbox" checked={value.enabled} disabled={disabled} onChange={e=>patch({enabled:e.target.checked})}/><span>Enable attendance from this device</span></label>
  </>}
  {adminId&&<a href={'/biometric?adminId='+adminId} target="_blank" rel="noopener noreferrer">Manage User ID links and receiver connection</a>}
 </section>;
}
