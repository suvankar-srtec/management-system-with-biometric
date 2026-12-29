'use client';
import {useEffect,useRef} from 'react';
import styles from './DeviceInfoDialog.module.css';
import CompanyDevices from './CompanyDevices';
import SuperadminDeviceInfo from './SuperadminDeviceInfo';
export function DeviceInfoIcon(){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M9 6h6m-6 3h6m-6 4v3m3-3v3m3-3v3m-5 3h4"/></svg>;}
export default function DeviceInfoDialog(props){return props.user?.role==='superadmin'?<SuperadminDeviceInfo onClose={props.onClose}/>:<CompanyDeviceInfo {...props}/>;}
function CompanyDeviceInfo({onClose,user={}}){
 const dialog=useRef(null);
 useEffect(()=>{const element=dialog.current,previous=document.activeElement;element.showModal();return()=>{element.close();previous?.focus?.();};},[]);
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby="device-info-title" onCancel={event=>{event.preventDefault();onClose();}}><header className={styles.header}><div className={styles.title}><span className={styles.icon}><DeviceInfoIcon/></span><h2 id="device-info-title">Device info</h2></div><button type="button" className={styles.close} aria-label="Close device info" onClick={onClose}>&times;</button></header><div className={styles.body}><CompanyDevices adminId={user.id}/></div></dialog>;
}
