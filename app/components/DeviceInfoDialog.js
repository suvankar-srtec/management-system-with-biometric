'use client';
import {useEffect,useRef,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import styles from './DeviceInfoDialog.module.css';
import CompanyDevices from './CompanyDevices';
import ManualDeviceSync from './ManualDeviceSync';
export function DeviceInfoIcon(){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M9 6h6m-6 3h6m-6 4v3m3-3v3m3-3v3m-5 3h4"/></svg>;}
export default function DeviceInfoDialog({onClose,user={}}){
 const [syncOpen,setSyncOpen]=useState(false);
 const compact=user.role==='admin';
 const dialog=useRef(null),[devices,setDevices]=useState(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[manage,setManage]=useState(false);
 useEffect(()=>{const element=dialog.current,previous=document.activeElement;element.showModal();return()=>{element.close();previous?.focus?.();};},[]);
 useEffect(()=>{let active=true;setError('');setDevices(null);requestApi('device-info').then(data=>{if(active)setDevices(data.devices);}).catch(error=>{if(active)setError(error.message);});return()=>{active=false;};},[revision]);
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby="device-info-title" onCancel={event=>{event.preventDefault();onClose();}}>
  <header className={styles.header}><div className={styles.title}><span className={styles.icon}><DeviceInfoIcon/></span><div><h2 id="device-info-title">Device info</h2></div></div><button type="button" className={styles.close} aria-label="Close device info" onClick={onClose}>×</button></header>
  <div className={styles.body}>{syncOpen?<ManualDeviceSync adminId={user.id} onClose={()=>setSyncOpen(false)}/>:manage?<CompanyDevices adminId={user.id}/>:error?<div className={styles.empty} role="alert"><p>{error}</p><button type="button" onClick={()=>setRevision(value=>value+1)}>Retry</button></div>:!devices?<p className={styles.empty} role="status">Loading devices…</p>:devices.length===0?<div className={styles.empty}><DeviceInfoIcon/><h3>No assigned devices</h3><p>Assigned biometric devices will appear here.</p></div>:<div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Assigned biometric devices"><table className={styles.table+(compact?' '+styles.compactTable:'')}><caption className={styles.srOnly}>Assigned biometric devices and their local network addresses</caption><thead><tr>{(compact?['No.','Device Name','Serial Number','Branch','Status']:['No.','Device Name','Serial Number','Local IP address','Company','Branch','Status']).map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{devices.map((device,index)=><tr key={device.id}><td className={styles.number}>{index+1}</td><td className={styles.name}>{device.name}</td><td><code>{device.serial}</code></td>{!compact&&<><td><code>{device.ip_address||'Not available'}</code></td><td>{device.company}</td></>}<td>{device.branch}</td><td><span className={device.enabled?styles.enabled:styles.disabled}>{device.enabled?'Enabled':'Disabled'}</span></td></tr>)}</tbody></table></div>}</div>
  <footer className={styles.footer}>{user.role==='admin'&&!syncOpen&&<button type="button" onClick={()=>setSyncOpen(true)}>Manual sync</button>}{user.role==='admin'&&<button type="button" onClick={()=>{setManage(!manage);setRevision(value=>value+1);}}>{manage?'Back to device info':'Manage devices'}</button>}<button type="button" onClick={onClose}>Close</button></footer>
 </dialog>;
}
