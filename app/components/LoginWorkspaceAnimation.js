'use client';
import {useEffect,useState} from 'react';
import styles from './LoginWorkspaceAnimation.module.css';

function Icon({name,...props}){
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
  {name==='fingerprint'?<><path d="M7 8a6 6 0 0 1 11 3c0 5-1 8-3 11M4 13v-2a8 8 0 0 1 14-5M7 12c0-7 10-7 10 0 0 4-1 7-2 9M10 19c1-3 1-5 1-7a1 1 0 0 1 2 0c0 5-1 8-2 10M7 15c0 3-1 5-2 6M4 16l-1 3"/></>:name==='users'?<><circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/></>:name==='check'?<path d="m5 12 4 4L19 6"/>:name==='card'?<><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></>:name==='calendar'?<><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 11h16m-12 5 2 2 5-4"/></>:name==='chart'?<><path d="M4 3v17h17M8 15v-4m5 4V7m5 8V4"/></>:<><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h3v3h3v3h-6m6-6v1"/></>}
 </svg>;
}
function QrArtwork(){return <svg viewBox="0 0 84 84" aria-hidden="true"><g fill="currentColor">{[[4,4],[54,4],[4,54]].map(([x,y])=><g key={x+':'+y}><rect x={x} y={y} width="26" height="26" rx="3"/><rect x={x+5} y={y+5} width="16" height="16" rx="1" fill="#fff"/><rect x={x+9} y={y+9} width="8" height="8"/></g>)}{[[36,4],[42,10],[36,22],[36,34],[48,34],[60,34],[72,34],[4,36],[16,42],[28,36],[36,46],[48,46],[60,46],[72,52],[36,58],[48,58],[60,64],[72,70],[36,76],[48,70],[54,76],[72,76]].map(([x,y])=><rect key={x+':'+y} x={x} y={y} width="7" height="7"/>)}</g></svg>;}

export default function LoginWorkspaceAnimation(){
 const [motion,setMotion]=useState('auto'),[reduced,setReduced]=useState(false);
 useEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: reduce)'),update=()=>setReduced(media.matches);
  update();media.addEventListener('change',update);
  try{const saved=localStorage.getItem('login-illustration-motion');if(saved==='play'||saved==='pause')setMotion(saved);}catch{}
  return()=>media.removeEventListener('change',update);
 },[]);
 const running=motion==='play'||motion==='auto'&&!reduced;
 function toggleMotion(){const next=running?'pause':'play';setMotion(next);try{localStorage.setItem('login-illustration-motion',next);}catch{}}
 return <aside className={'login-showcase '+styles.showcase} data-motion={motion} aria-label="Animated illustration of member management, QR and fingerprint attendance, memberships and payments">
  <div className={styles.scene} aria-hidden="true">
   <div className={styles.halo}/><div className={styles.dots}/>
   <svg className={styles.connections} viewBox="0 0 600 500" fill="none"><path d="M95 300H140Q165 300 165 275V230H245M480 365H430Q405 365 405 340V290H350"/><path className={styles.flow} d="M95 300H140Q165 300 165 275V230H245M480 365H430Q405 365 405 340V290H350"/></svg>
   <div className={styles.workspace}>
    <header><span className={styles.appIcon}><Icon name="grid"/></span><div><strong className={styles.workspaceTitle}>Membership workspace</strong><small>Members · Attendance · Payments</small></div><span className={styles.statusDot}/></header>
    <div className={styles.workspaceBody}>
     <nav><Icon name="grid"/><Icon name="users"/><Icon name="calendar"/><Icon name="card"/><Icon name="chart"/></nav>
     <div className={styles.content}>
      <div className={styles.overview}><span>Overview</span><span className={styles.live}><i/> Attendance</span></div>
      <div className={styles.stats}><div><Icon name="users"/><span>Members</span><strong>128<span className={styles.counterDot}/></strong></div><div><Icon name="calendar"/><span>Active plans</span><strong>96</strong></div></div>
      <div className={styles.chart}><div><strong>Attendance activity</strong><span>This week</span></div><div className={styles.bars}>{[38,62,47,80,59,92,74].map((height,index)=><i key={index} style={{'--bar-height':height+'%','--bar-delay':index*.13+'s'}}/>)}</div><div className={styles.days}>{['M','T','W','T','F','S','S'].map((day,index)=><span key={index}>{day}</span>)}</div></div>
      <div className={styles.entries}><div><span className={styles.entryIcon}><Icon name="fingerprint"/></span><span>Fingerprint check-in</span><span className={styles.accepted}><Icon name="check"/>Present</span></div><div><span className={styles.entryIcon}><Icon name="grid"/></span><span>QR check-in</span><span className={styles.accepted}><Icon name="check"/>Present</span></div></div>
     </div>
    </div>
   </div>
   <div className={styles.member}><span className={styles.avatar}><Icon name="users"/></span><div><strong>Member profile</strong><small><i/>Membership active</small></div><span className={styles.memberCheck}><Icon name="check"/></span></div>
   <div className={styles.scanner}><div className={styles.scannerTop}><i/><span>Biometric</span></div><div className={styles.fingerprint}><Icon name="fingerprint"/><span className={styles.scanBeam}/><span className={styles.scanCorners}/></div><div className={styles.scannerStatus}><i/><span>Verifying identity</span></div></div>
   <div className={styles.qrCard}><span className={styles.qrTitle}>Member QR</span><div className={styles.qrImage}><QrArtwork/><span className={styles.qrBeam}/></div><span className={styles.qrCaption}><Icon name="check"/>Secure check-in</span></div>
   <div className={styles.payment}><span><Icon name="card"/></span><div><strong>Payment received</strong><small>Membership renewed</small></div><Icon name="check"/></div>
   <span className={styles.sparkOne}/><span className={styles.sparkTwo}/><span className={styles.sparkThree}/>
  </div>
  <div className={styles.caption}><span className={styles.captionLine}/><span>Every member. Every check-in. Connected.</span></div>
  <button type="button" className={'secondary '+styles.motionToggle} onClick={toggleMotion} aria-pressed={running}><span aria-hidden="true">{running?'Ⅱ':'▶'}</span>{running?'Pause animation':'Play animation'}</button>
 </aside>;
}
