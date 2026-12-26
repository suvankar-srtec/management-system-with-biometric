'use client';
import WorkspaceStyles from '../WorkspaceStyles';
import {useEffect,useState} from 'react';
import styles from './setup.module.css';

function fingerprintStatus(value){const [operation,state,error]=value.split(':');if(error)return 'Needs attention';if(state!=='complete')return operation==='backup'?'Backup pending':operation==='remove'?'Removal pending':'Restoration pending';return operation==='backup'?'Backup saved':operation==='remove'?'Removed from device':'Restored to device';}
export default function BiometricSetup(){return <><WorkspaceStyles/><BiometricSetupContent/></>;}
function BiometricSetupContent(){
 const [data,setData]=useState(null),[device,setDevice]=useState(''),[gym,setGym]=useState(''),[search,setSearch]=useState('');
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[config,setConfig]=useState(null);
 useEffect(()=>{const params=new URLSearchParams(window.location.search),adminId=params.get('adminId');if(adminId&&/^\d+$/.test(adminId))setGym(adminId);},[]);
 async function load(){
  try{const response=await fetch('/api/biometric-admin?device='+encodeURIComponent(device)+'&search='+encodeURIComponent(search)+'&adminId='+encodeURIComponent(gym),{cache:'no-store'});const result=await response.json();if(!response.ok)throw new Error(result.error);setData(result);setError('');}
  catch(e){setError(e.message);}
 }
 useEffect(()=>{let active=true;const run=()=>{if(active)void load();};run();const timer=setInterval(run,15000);return()=>{active=false;clearInterval(timer);};},[device,search,gym]);
 async function save(body){
  setBusy(true);setError('');setMessage('');
  try{const response=await fetch('/api/biometric-admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(result.error);if(result.config)setConfig(result.config);if(result.device)setDevice(String(result.device.id));setMessage('Saved.');await load();}
  catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const selected=data?.devices.find(row=>String(row.id)===device);
 function download(){const url=URL.createObjectURL(new Blob([JSON.stringify(config,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='cloud-config.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <main className={styles.page}>
  <header><a href="/">← Dashboard</a><h1>{data?(data.permissions?.canManageDevices?'Biometric device setup':'Assigned biometric devices'):'Biometric access'}</h1>{data&&<p>One device for your branch: company admin, managers, supervisors, trainers, employees and members.</p>}</header>
  {error&&<p role="alert" className={styles.error}>{error}. Device configuration is available only to superadmin.</p>}
  {message&&<p role="status">{message}</p>}
  {data&&<>
   {data.permissions?.canManageDevices&&<section><h2>Register device</h2><form onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));void save({...values,action:'create'});}}>
    <label>Organization<select name="adminId" required value={gym} onChange={e=>setGym(e.target.value)}><option value="">Select organization</option>{data.organizations.map(row=><option key={row.id} value={row.id}>{row.gym_name||row.name} ({row.public_id})</option>)}</select></label>
    <label>Branch<select name="locationId" required key={gym} defaultValue=""><option value="">Select branch</option>{data.locations.filter(row=>String(row.admin_id)===gym).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label>Device name<input name="name" required maxLength={100} placeholder="Front entrance"/></label>
    <label>Serial number<input name="serial" required maxLength={64} pattern="[A-Za-z0-9_\-]+"/></label>
    <button disabled={busy}>Register device</button>
   </form>{!data.organizations.length&&<p>Create an organization and branch from the dashboard first.</p>}</section>}
   {config&&<section><h2>Receiver connection file</h2><p>Download this private file and save it as <code>data/biometric/cloud-config.json</code> in the project folder on the receiver computer. The running receiver will load it automatically. Keep the file private.</p><button onClick={download}>Download connection file</button><button onClick={()=>setConfig(null)}>Dismiss</button></section>}
   <section><h2>Devices</h2><label>Device<select value={device} onChange={e=>{setDevice(e.target.value);setConfig(null);}}><option value="">Select device</option>{data.devices.map(row=><option key={row.id} value={row.id}>{row.name} ({row.serial})</option>)}</select></label>
    {selected&&<><p>{selected.enabled?'Enabled':'Disabled'} · Last cloud contact: {selected.last_seen_at?new Date(selected.last_seen_at).toLocaleString():'Waiting for receiver'}</p>
     {data.permissions?.canManageDevices&&<button disabled={busy} onClick={()=>void save({action:'enable',deviceId:device,enabled:!selected.enabled})}>{selected.enabled?'Disable device':'Enable device'}</button>}
     <button disabled={busy} onClick={()=>{if(window.confirm('Replace the receiver credential? The previous connection file will stop working.'))void save({action:'rotate',deviceId:device});}}>Replace connection file</button>
     <button disabled={busy} onClick={()=>void save({action:'reprocess',deviceId:device})}>Process pending events</button></>}
   </section>
   {selected&&<>
    <section><h2>Link a company user</h2><p>Use the exact User ID enrolled on the terminal, including any letters. Choose any member or employee assigned to this branch, or explicitly link the company admin here. Each person needs their own unique device User ID. Links are permanent to protect attendance history.</p>
     <label>Find company user<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name or registration number"/></label>
     <form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget),[kind,personId]=String(form.get('person')).split(':');void save({action:'map',deviceId:device,pin:String(form.get('pin')).trim(),kind,personId});}}>
      <label>Device User ID<input name="pin" required maxLength={64}/></label>
      <label>Company user<select name="person" required defaultValue=""><option value="">Select account</option>{data.people.map(row=><option key={row.kind+row.id} value={row.kind+':'+row.id}>{row.name} · {row.public_id} · {row.role_name||row.kind}</option>)}</select></label>
      <button disabled={busy}>Save link and process pending events</button>
     </form>
     <ul>{data.mappings.map(row=><li key={row.pin}>Device {row.pin} → {row.name} ({row.public_id}) · {row.name_sync_status==='synced'?'Name synced':row.name_sync_status==='failed'?'Name sync failed ('+row.name_sync_code+')':'Name sync pending'}{row.fingerprint_sync_status&&<span> � Fingerprint: {fingerprintStatus(row.fingerprint_sync_status)}</span>}</li>)}</ul>
    </section>
    <section><h2>Recent events</h2><p>Times shown are terminal times in India. “Applied” means attendance was recorded. Unmapped events wait for a link; ineligible accounts do not become Present. Repeated daily scans show the earliest and latest scan, not verified entry/exit direction.</p>
     <div className={styles.table}><table><thead><tr><th>Device User ID</th><th>Terminal time</th><th>Result</th></tr></thead><tbody>{data.events.map(row=><tr key={row.id}><td>{row.pin}</td><td>{row.device_time}</td><td>{row.result}</td></tr>)}</tbody></table></div>
     {!data.events.length&&<p>No cloud events received yet. Check the receiver connection file and local receiver status.</p>}
    </section>
   </>}
  </>}
 </main>;
}
