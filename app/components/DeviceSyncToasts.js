'use client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {requestApi} from '../../lib/api-client.mjs';
import {DEVICE_SYNC_EVENT,SYNC_TOAST_DURATION,transferProgress} from '../../lib/device-sync-progress.mjs';
import styles from './DeviceSyncToasts.module.css';

export default function DeviceSyncToasts(){
 const [items,setItems]=useState([]),viewport=useRef(null);
 const dismiss=id=>setItems(previous=>previous.filter(item=>item.id!==id));
 useEffect(()=>{
  let active=true,pending=false,cursor=null,lastCount=0,lastChange=0,batchId=null;
  const controller=new AbortController();
  async function pollAttendance(){
   if(pending||document.hidden)return;pending=true;
   try{
    const result=await requestApi('attendance-sync-status'+(cursor===null?'':'?after='+cursor),'GET',undefined,{silent:true,signal:controller.signal});
    if(!active||typeof result.cursor!=='string')return;
    if(cursor===null){cursor=result.cursor;return;}
    if(!result.received)return;
    if(!batchId)batchId='attendance-'+Date.now();
    if(lastCount!==result.received){lastCount=result.received;lastChange=Date.now();}
    const complete=result.processed===result.received&&Date.now()-lastChange>=4000;
    const item={id:batchId,source:'Biometric attendance',target:'This workspace',total:result.received,copied:result.processed,cancelled:0,attendance:true,phase:complete?'complete':'attendance',message:complete?'Attendance synced':result.processed+' / '+result.received+' received scans processed',...(complete?{finishedAt:Date.now()}:{})};
    setItems(previous=>[...previous.filter(row=>row.id!==item.id),item]);
    if(complete){cursor=result.cursor;batchId=null;lastCount=0;}
   }catch{}finally{pending=false;}
  }
  void pollAttendance();const timer=setInterval(pollAttendance,2000);
  document.addEventListener('visibilitychange',pollAttendance);
  return()=>{active=false;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',pollAttendance);};
 },[]);
 useEffect(()=>{
  const receive=event=>{
   const data=event.detail;if(!data?.id)return;
   if(data.action==='begin'){
    if(!Number.isSafeInteger(Number(data.adminId))||Number(data.adminId)<1)return;
    setItems(previous=>[...previous,{id:data.id,adminId:Number(data.adminId),source:data.source,target:data.target,total:data.total,copied:0,cancelled:0,phase:'queuing',message:'Queuing users...'}]);
   }else if(data.action==='queued'){
    const valid=Array.isArray(data.transferIds)&&data.transferIds.length>0&&data.transferIds.every(id=>Number.isSafeInteger(id)&&id>0);
    setItems(previous=>previous.map(item=>item.id===data.id?(valid?{...item,total:data.transferIds.length,transferIds:data.transferIds,phase:'running',message:'Reading source device'}:{...item,phase:'failed',message:'Sync queued, but progress tracking is unavailable. Check Recent copies.'}):item));
   }
   else if(data.action==='failed')setItems(previous=>previous.map(item=>item.id===data.id?{...item,phase:'failed',message:data.message||'Sync could not be started'}:item));
  };
  const clear=()=>setItems([]);
  window.addEventListener(DEVICE_SYNC_EVENT,receive);window.addEventListener('gym-session-expired',clear);
  return()=>{window.removeEventListener(DEVICE_SYNC_EVENT,receive);window.removeEventListener('gym-session-expired',clear);};
 },[]);
 const tracking=items.filter(item=>['running','reconnecting'].includes(item.phase)&&item.transferIds?.length),signature=tracking.map(item=>item.id+':'+item.transferIds.join(',')).join('|');
 useEffect(()=>{
  if(!tracking.length)return;let active=true,pending=false;const controller=new AbortController();
  async function poll(){
   if(pending||document.hidden)return;pending=true;
   try{await Promise.all(tracking.map(async item=>{
    try{
     const query=new URLSearchParams({adminId:String(item.adminId),transferIds:item.transferIds.join(',')});
     const result=await requestApi('biometric-manual-sync?'+query,'GET',undefined,{silent:true,signal:controller.signal});
     if(!active)return;const progress=transferProgress(item.transferIds,result.transfers||[]);
     setItems(previous=>previous.map(current=>current.id===item.id?{...current,...progress,phase:progress.complete?'complete':'running',...(progress.complete?{finishedAt:Date.now()}:{} )}:current));
    }catch{if(active&&!controller.signal.aborted)setItems(previous=>previous.map(current=>current.id===item.id?{...current,phase:'reconnecting',message:'Reconnecting to sync status...'}:current));}
   }));}finally{pending=false;}
  }
  void poll();const timer=setInterval(poll,2000);document.addEventListener('visibilitychange',poll);
  return()=>{active=false;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',poll);};
 },[signature]);
 useEffect(()=>{
  const timers=items.filter(item=>item.phase==='complete').map(item=>setTimeout(()=>dismiss(item.id),Math.max(0,item.finishedAt+SYNC_TOAST_DURATION-Date.now())));
  return()=>timers.forEach(clearTimeout);
 },[items]);
 useLayoutEffect(()=>{const element=viewport.current;if(!element)return;try{element.showPopover?.();}catch{}return()=>{try{element.hidePopover?.();}catch{}};},[items.length>0]);
 if(!items.length)return null;
 return createPortal(<aside ref={viewport} popover="manual" className={styles.viewport} aria-label="Device sync notifications">
  {items.map(item=><section key={item.id} className={styles.toast} data-sync-toast={item.phase}>
   <div className={styles.heading}><span className={item.phase==='complete'?styles.success:item.phase==='failed'?styles.failed:styles.spinner} aria-hidden="true">{item.phase==='complete'?(item.cancelled?'!':'✓'):item.phase==='failed'?'!':''}</span><strong>{item.phase==='complete'?(item.attendance?'Attendance synced':'Device sync finished'):item.phase==='failed'?'Device sync failed':item.attendance?'Syncing attendance':'Syncing users'}</strong><button type="button" aria-label="Dismiss sync notification" onClick={()=>dismiss(item.id)}>×</button></div>
   <p className={styles.devices}>{item.source} → {item.target}</p>
   <p role="status" aria-live="polite" className={styles.status}>{item.message}</p>
   {item.phase!=='failed'&&<><progress value={item.copied+item.cancelled} max={item.total||1} aria-label="Device sync progress"/><small>{item.copied} / {item.total} {item.attendance?'scans processed':'users synced'}{item.cancelled?' · '+item.cancelled+' cancelled':''}</small></>}
  </section>)}
 </aside>,document.body);
}
