'use client';
import {useEffect,useState} from 'react';
import styles from './HomepageTyping.module.css';
const phrases=['member management','biometric & QR attendance','teams and branches','payments and renewals'];

export default function HomepageTyping(){
 const [frame,setFrame]=useState({index:0,count:phrases[0].length,deleting:false});
 const [paused,setPaused]=useState(false),[reduced,setReduced]=useState(true),[hidden,setHidden]=useState(false),[ready,setReady]=useState(false);
 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReduced(preference.matches),visibility=()=>setHidden(document.hidden);
  update();visibility();setReady(true);
  preference.addEventListener('change',update);document.addEventListener('visibilitychange',visibility);
  return()=>{preference.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 useEffect(()=>{
  if(reduced||paused||hidden)return;
  const full=phrases[frame.index],hold=!frame.deleting&&frame.count===full.length;
  const timer=setTimeout(()=>setFrame(current=>{
   if(!current.deleting&&current.count===phrases[current.index].length)return {...current,deleting:true};
   if(current.deleting&&current.count===0)return {index:(current.index+1)%phrases.length,count:0,deleting:false};
   return {...current,count:current.count+(current.deleting?-1:1)};
  }),hold?2000:frame.count===0?240:frame.deleting?35:80);
  return()=>clearTimeout(timer);
 },[frame,paused,reduced,hidden]);
 const text=reduced?phrases[0]:phrases[frame.index].slice(0,frame.count);
 return <div className={styles.typing}>
  <span className={styles.accessible}>Built for member management, biometric and QR attendance, teams, branches, payments and renewals.</span>
  <div className={styles.line} aria-hidden="true"><span>Built for</span><span className={styles.word}><span className={styles.measure}>biometric &amp; QR attendance</span><span className={styles.current}>{text}<span className={styles.caret} data-running={!paused&&!reduced&&!hidden}>|</span></span></span></div>
  {ready&&!reduced&&<button className={styles.control} type="button" aria-pressed={paused} onClick={()=>setPaused(value=>!value)} aria-label={paused?'Resume typing animation':'Pause typing animation'}><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{paused?<path d="M4 2v12l10-6Z"/>:<path d="M4 2h3v12H4zm5 0h3v12H9z"/>}</svg>{paused?'Resume typing':'Pause typing'}</button>}
 </div>;
}
