'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {requestApi} from '../../lib/api-client.mjs';
import {isSilentCancellation} from '../../lib/silent-notices.mjs';

const columns=['Name','Phone','Location','In time (IST)','Out time (IST)'];
const time=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true,timeZone:'Asia/Kolkata'}).format(new Date(value)):'—';

export default function TodayAttendanceDialog({status,onClose}){
 const dialog=useRef(null),sheet=status,[data,setData]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{const element=dialog.current,previous=document.activeElement;element.showModal();return()=>{element.close();previous?.focus?.();};},[]);
 useEffect(()=>{
  let active=true;const controller=new AbortController();setData(null);setError('');
  let pending=false;const refresh=()=>{if(pending||document.hidden)return;pending=true;return requestApi('today-attendance?status='+sheet,'GET',undefined,{signal:controller.signal,silent:true})
   .then(value=>{if(active){setData(value);setError('');}})
   .catch(e=>{if(active&&!isSilentCancellation(e))setError(e.message);}).finally(()=>{pending=false;});};
  void refresh();const timer=setInterval(refresh,3000);document.addEventListener('visibilitychange',refresh);window.addEventListener('gym-data-changed',refresh);window.addEventListener('gym-attendance-changed',refresh);window.addEventListener('focus',refresh);
  return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('gym-data-changed',refresh);window.removeEventListener('gym-attendance-changed',refresh);window.removeEventListener('focus',refresh);controller.abort();};
 },[sheet,retry]);
 const current=data?.status===sheet?data:null;
 return createPortal(
  <dialog ref={dialog} className="today-attendance-dialog" aria-labelledby="today-attendance-title" onCancel={e=>{e.preventDefault();onClose();}}>
   <header><div><h2 id="today-attendance-title">Attendance today</h2><p>{current?.date||'Today'} · {sheet} members{current?' · '+current.count+' records':''}</p></div><button type="button" className="attendance-sheet-close" aria-label="Close attendance list" onClick={onClose}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
   {error&&<p role="alert">{error} <button type="button" className="secondary" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}
   <div className="attendance-sheet-scroll" tabIndex={0} role="region" aria-label={sheet+' attendance sheet'} aria-busy={!current&&!error}>
    <table className="attendance-sheet"><caption className="attendance-sheet-caption">{sheet} members today</caption><thead>
     <tr>{columns.map(column=><th scope="col" key={column}>{column}</th>)}</tr>
    </thead><tbody>
     {current?.members.map(member=><tr key={member.id}><td>{member.name}</td><td>{member.phone||'-'}</td><td>{member.location||'Unassigned'}</td><td>{time(member.firstIn)}</td><td>{time(member.lastOut)}</td></tr>)}
     {!current&&!error&&<tr><td colSpan={columns.length} className="attendance-sheet-message" role="status">Loading members...</td></tr>}
     {current&&!current.members.length&&<tr><td colSpan={columns.length} className="attendance-sheet-message">No {sheet.toLowerCase()} members today.</td></tr>}
    </tbody></table>
   </div>
<footer className="attendance-sheet-footer"><span>{current?current.count+' records':'Attendance register'}</span></footer>
  </dialog>,document.body);
}
