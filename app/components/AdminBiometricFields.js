'use client';
import {useEffect,useId,useState} from 'react';
import styles from './AdminBiometricFields.module.css';

export default function AdminBiometricFields({adminId,value,onChange,disabled=false}){
 const prefix=useId(),[data,setData]=useState(null),[error,setError]=useState('');
 useEffect(()=>{if(!adminId)return;const controller=new AbortController();fetch('/api/biometric-admin?adminId='+adminId,{signal:controller.signal,cache:'no-store'}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);setData(body);}).catch(error=>{if(error.name!=='AbortError')setError(error.message);});return()=>controller.abort();},[adminId]);
 const devices=(data?.devices||[]).filter(row=>row.admin_id===adminId),locations=(data?.locations||[]).filter(row=>row.admin_id===adminId);
 function patch(update){onChange({...value,...update});}
 function choose(choice){
  if(!choice)return onChange(null);
  if(choice==='new')return onChange({mode:'new',name:'',serial:'',locationId:'',locationName:'',enabled:true});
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
    <label htmlFor={prefix+'serial'}>Device serial number<input id={prefix+'serial'} value={value.serial} onChange={e=>patch({serial:e.target.value})} disabled={disabled} readOnly={value.mode==='existing'} maxLength={64} placeholder="Serial from Device Info" required/></label>
    {value.mode==='new'&&adminId&&<label>Assigned branch<select value={value.locationId||''} disabled={disabled||!data} onChange={e=>patch({locationId:e.target.value})}><option value="">Create or reuse a branch by name</option>{locations.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
    {value.mode==='new'&&!value.locationId&&<label htmlFor={prefix+'branch'}>Branch name<input id={prefix+'branch'} value={value.locationName||''} onChange={e=>patch({locationName:e.target.value})} disabled={disabled} maxLength={120} placeholder="Main branch" required/></label>}
    {value.mode==='existing'&&<label>Assigned branch<input value={locations.find(row=>String(row.id)===value.locationId)?.name||'Registered branch'} readOnly/></label>}
   </div>
   <label className={styles.enable}><input type="checkbox" checked={value.enabled} disabled={disabled} onChange={e=>patch({enabled:e.target.checked})}/><span>Enable attendance from this device</span></label>
   <p className={styles.hint}>{value.mode==='new'?'The device will be registered when you save this admin. You can then download its private receiver connection file.':'The serial number and branch stay fixed to protect attendance history. Name and enabled status are saved with this admin.'}</p>
   <div className={styles.notice}><strong>One device, all company users</strong><p>Company admin, managers, supervisors, trainers, employees and members use the same device. Give each person a unique device User ID and link it to their company account.</p></div>
  </>}
  {adminId&&<a href={'/biometric?adminId='+adminId} target="_blank" rel="noopener noreferrer">Manage User ID links and receiver connection</a>}
 </section>;
}
