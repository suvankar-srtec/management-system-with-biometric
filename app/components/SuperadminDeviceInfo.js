'use client';
import {useEffect,useRef,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import DeviceIp from './DeviceIp';
import DeviceNameEditor from './DeviceNameEditor';
import {confirmMessage} from './MessagePopup';
import styles from './DeviceInfoDialog.module.css';

export default function SuperadminDeviceInfo({onClose}){
 const dialog=useRef(null),[data,setData]=useState(null),[error,setError]=useState(''),[loadError,setLoadError]=useState(''),[busy,setBusy]=useState(false);
 const refresh=async()=>{const result=await requestApi('device-info','GET',undefined,{silent:true});setData(result);return result;};
 useEffect(()=>{const element=dialog.current,previous=document.activeElement;element.showModal();return()=>{element.close();previous?.focus?.();};},[]);
 useEffect(()=>{let active=true,inFlight=false;async function load(){if(inFlight)return;inFlight=true;try{const result=await requestApi('device-info','GET',undefined,{silent:true});if(active){setData(result);setLoadError('');}}catch(failure){if(active)setLoadError(failure.message);}finally{inFlight=false;}}void load();const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},30000);return()=>{active=false;clearInterval(timer);};},[]);
 useEffect(()=>{let active=true,inFlight=false;const controller=new AbortController();async function live(){if(inFlight||document.visibilityState!=='visible')return;inFlight=true;try{const result=await requestApi('device-info?live=1','GET',undefined,{silent:true,signal:controller.signal});if(!active)return;setData(previous=>{
   if(!previous)return previous;
   if(!result.receiverAvailable)return {...previous,receiverAvailable:false};
   const contacts=new Map(result.devices.map(device=>[device.serial,device]));
   const update=device=>({...device,...(contacts.get(device.serial)?.deviceIp?{deviceIp:contacts.get(device.serial).deviceIp}:{}),...(contacts.get(device.serial)?.detectedIp?{detectedIp:contacts.get(device.serial).detectedIp}:{}),connectionState:contacts.get(device.serial)?.connectionState||'disconnected'});
   const known=new Set([...previous.devices,...previous.availableDevices].map(device=>device.serial));
   return {...previous,receiverAvailable:true,devices:previous.devices.map(update),availableDevices:[...previous.availableDevices.map(update),...result.devices.filter(device=>!known.has(device.serial)).map(device=>({...device,name:device.serial,requiresReset:false}))]};});setLoadError('');}catch{if(active)setData(previous=>previous?{...previous,receiverAvailable:false}:previous);}finally{inFlight=false;}}
  const timer=setInterval(()=>void live(),2000);document.addEventListener('visibilitychange',live);return()=>{active=false;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',live);};},[]);
 async function allocate(device,companyId){
  if(busy||companyId===String(device.admin_id||''))return;
  if(device.assigned&&!await confirmMessage('Release '+device.name+' from '+device.company+'? Its history will be retained.'))return;
  setBusy(true);setError('');
  try{
   let requiresReset=device.requiresReset;
   if(device.assigned){await requestApi('company-devices?adminId='+device.admin_id,'DELETE',{deviceId:device.id},{silent:true});requiresReset=true;}
   if(companyId){
    if(requiresReset&&!await confirmMessage('Confirm that old users, fingerprints and attendance logs have been cleared from this released reader before assigning it again.')){await refresh();return;}
    const company=await requestApi('company-devices?adminId='+companyId,'GET',undefined,{silent:true});
    const locations=company.locations;
    await requestApi('company-devices?adminId='+companyId,'POST',{name:device.name||device.serial,serial:device.serial,...(locations.length?{locationId:locations[0].id}:{locationName:'Default branch'}),enabled:locations.length<=1,resetConfirmed:!!requiresReset},{silent:true});
   }
   await refresh();
  }catch(failure){setError(failure.message);await refresh().catch(()=>{});}finally{setBusy(false);}
 }
 function renamed(serial,name){setData(previous=>previous?{...previous,devices:previous.devices.map(device=>device.serial===serial?{...device,name}:device),availableDevices:previous.availableDevices.map(device=>device.serial===serial?{...device,name}:device)}:previous);}
 const rows=data?[...data.devices.map(row=>({...row,assigned:true})),...data.availableDevices.map(row=>({...row,assigned:false}))]:[];
 const networkState=device=>loadError||data?.receiverAvailable===false?'unknown':device.connectionState||(device.connectionStatus==='Connected'?'connected':['Offline','Waiting for device','Disconnected'].includes(device.connectionStatus)?'disconnected':'unknown');
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby="device-info-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
  <header className={styles.header}><div className={styles.title}><div><h2 id="device-info-title">Device info</h2><p>All known readers, including offline and unassigned devices</p></div></div><button type="button" className={styles.close} aria-label="Close device info" disabled={busy} onClick={onClose}>&times;</button></header>
  <div className={styles.body}>
   {(error||loadError)&&<p role="alert" className={styles.error}>{error||loadError}</p>}
   {data?.receiverAvailable===false&&<p role="status">Receiver unavailable. Saved assignments are shown; detected readers could not be refreshed.</p>}
   {!data?<p className={styles.empty}>Loading devices...</p>:!rows.length?<div className={styles.empty}><h3>No known devices yet</h3><p>Devices appear automatically when they contact this VPS receiver.</p></div>:<div className={styles.tableWrap} tabIndex={0} role="region" aria-label="All biometric devices"><table className={styles.table}><thead><tr>{['Device Name','Serial Number','Device IP','Status'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(device=><tr key={device.serial} data-device-connection={networkState(device)} className={networkState(device)==='disconnected'?styles.disconnectedRow:undefined}><td className={styles.name}><DeviceNameEditor device={device} disabled={busy} onSaved={name=>renamed(device.serial,name)}/></td><td><code>{device.serial}</code></td><td><DeviceIp device={device}/></td><td><span role="status" className={styles.networkBadge+' '+(networkState(device)==='connected'?styles.networkConnected:networkState(device)==='disconnected'?styles.networkDisconnected:styles.networkUnknown)}>{networkState(device)==='connected'?'Connected':networkState(device)==='disconnected'?'Disconnected':'Status unavailable'}</span><label className={styles.rowAdminLabel}><select className={styles.rowAdminSelect} aria-label={'Company for '+device.serial} disabled={busy} value={device.assigned?String(device.admin_id):''} onChange={event=>void allocate(device,event.target.value)}><option value="">Unassigned</option>{device.assigned&&!(data.admins||[]).some(admin=>admin.id===device.admin_id)&&<option value={device.admin_id}>{device.company}</option>}{(data.admins||[]).map(admin=><option key={admin.id} value={admin.id} disabled={!admin.biometricEnabled}>{admin.company}</option>)}</select></label></td></tr>)}</tbody></table></div>}
  </div>
 </dialog>;
}
