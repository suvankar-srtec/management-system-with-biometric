'use client';
import {useEffect,useMemo,useState} from 'react';
import ReportDownload from './ReportDownload';
import ResponsiveTable from './ResponsiveTable';
import {organizationRoleEnabled} from '../../lib/organization-access.mjs';
import {MessageNotice} from './MessagePopup';
import {MemberCalendarDialog} from './MemberTimeCalendar';
import {requestApi} from '../../lib/api-client.mjs';
import {memberToday} from '../../lib/members.mjs';
import {attendanceDepartment,attendancePersonKey,attendanceReportRows,summarizeWorkDuration,workDuration,workDurationReport} from '../../lib/attendance-work-report.mjs';
import styles from './GymTimeReport.module.css';
export default function GymTimeReport({user}){
 const [roles,setRoles]=useState([]),[type,setType]=useState('basic'),[department,setDepartment]=useState(''),[employee,setEmployee]=useState('');
 const [calendarMember,setCalendarMember]=useState(null);
 const [range,setRange]=useState(()=>({from:memberToday(),to:memberToday()})),[draft,setDraft]=useState(()=>({from:memberToday(),to:memberToday()})),[query,setQuery]=useState(''),[rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{setRoles(current=>current.filter(role=>organizationRoleEnabled(user,role==='supervisor'?'employee':role)));},[user?.organizationAccess,user?.organization_access]);
 useEffect(()=>{
  let active=true,pending=false,firstLoad=true;
  setLoading(true);setRows([]);setError('');
  async function refresh(){
   if(!active||pending||document.hidden)return;
   pending=true;const options={silent:!firstLoad};firstLoad=false;
   try{const data=await requestApi('gym-time-report?'+new URLSearchParams(range),'GET',undefined,options);if(active){setRows(data);setError('');}}
   catch(error){if(active)setError(error.message);}
   finally{pending=false;if(active)setLoading(false);}
  }
  refresh();const timer=setInterval(refresh,30000);
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('gym-attendance-updates'):null;
  if(channel)channel.onmessage=refresh;
  window.addEventListener('focus',refresh);window.addEventListener('gym-data-changed',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;clearInterval(timer);channel?.close();window.removeEventListener('focus',refresh);window.removeEventListener('gym-data-changed',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[range]);
 const departments=useMemo(()=>[...new Set(rows.map(attendanceDepartment))].sort(),[rows]);
 const people=useMemo(()=>[...new Map(rows.filter(row=>!department||attendanceDepartment(row)===department).map(row=>[attendancePersonKey(row),row])).values()].sort((a,b)=>a.name.localeCompare(b.name)),[rows,department]);
 const filtered=attendanceReportRows(rows,{department,employee,query,roles});
 const summary=summarizeWorkDuration(filtered),total=summary.reduce((sum,row)=>sum+(row.minutes||0),0),complete=summary.reduce((sum,row)=>sum+row.completeDays,0),incomplete=summary.reduce((sum,row)=>sum+row.incompleteDays,0);
 const report=workDurationReport(filtered,{type,filters:`From: ${range.from} | To: ${range.to} | Department: ${department||'All'} | Employee: ${people.find(row=>attendancePersonKey(row)===employee)?.name||'All'} | Roles: ${roles.join(', ')||'All'}${query?' | Search: '+query:''}`});
 const display=type==='basic'?summary:filtered;
 function apply(event){event.preventDefault();setRange({...draft});}
 return <section className={styles.report} aria-label="Attendance report">
  <form className={styles.filters} onSubmit={apply}>
   <div className={styles.heading}><div><h2>Work duration report</h2><p>Review attendance and recorded working hours.</p></div><ReportDownload report={report} disabled={loading||!!error} organization={user?.gymName}/></div>
   <div className={styles.grid}>
    <label>Report type<select value={type} onChange={e=>setType(e.target.value)}><option value="basic">Basic Work Duration</option><option value="detailed">Detailed Work Duration</option></select></label>
    <label>From<input required type="date" value={draft.from} max={draft.to||undefined} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
    <label>To<input required type="date" value={draft.to} min={draft.from||undefined} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
    <label>Department<select value={department} onChange={e=>{setDepartment(e.target.value);setEmployee('');}}><option value="">All departments</option>{departments.map(value=><option key={value}>{value}</option>)}</select></label>
    <label>Employee Name<select value={employee} onChange={e=>setEmployee(e.target.value)}><option value="">All employees / members</option>{people.map(row=><option key={attendancePersonKey(row)} value={attendancePersonKey(row)}>{row.name} ({row.memberId})</option>)}</select></label>
    <label>Search<input type="search" placeholder="Name, ID or phone" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   </div>
   <div className={styles.actions}><button type="button" className="secondary" onClick={()=>{const today={from:memberToday(),to:memberToday()};setDraft(today);setRange(today);setDepartment('');setEmployee('');setRoles([]);setQuery('');}}>Reset</button><button type="submit">Generate report</button></div>
   {user?.role==='admin'&&<fieldset className={styles.roles}><legend>User types</legend>{[['admin','Company admin'],['manager','Manager'],['supervisor','Employee'],['trainer','Trainer'],['member','Member']].filter(([role])=>organizationRoleEnabled(user,role==='supervisor'?'employee':role)).map(([role,label])=><label key={role}><input type="checkbox" checked={roles.includes(role)} onChange={event=>setRoles(previous=>event.target.checked?[...previous,role]:previous.filter(value=>value!==role))}/>{label}</label>)}</fieldset>}
  </form>
  <div className={styles.stats} aria-live="polite">{[['People',summary.length],['Days present',filtered.length],['Recorded duration',complete?workDuration(total):'—'],['Incomplete days',incomplete]].map(([label,value])=><article key={label}><span>{label}</span><strong>{loading?'…':value}</strong></article>)}</div>
  {error&&<MessageNotice>{error}</MessageNotice>}
  <div className={styles.results} aria-busy={loading}><header><h3>{report.title}</h3><span>{display.length} records</span></header><p className={styles.note}>{report.summary}</p><div className="tablewrap"><ResponsiveTable><thead><tr>{report.columns.map(column=><th key={column}>{column}</th>)}</tr></thead><tbody>{report.rows.map((cells,index)=><tr key={display[index].id}>{cells.map((cell,column)=><td key={column}>{column===(type==='basic'?1:2)&&display[index].role==='member'?<button type="button" className="member-calendar-link" onClick={()=>setCalendarMember(display[index])}>{cell}</button>:cell}</td>)}</tr>)}</tbody></ResponsiveTable></div>{!display.length&&<div className="empty" role="status">{loading?'Loading report…':'No attendance matches these filters.'}</div>}</div>
  {calendarMember&&<MemberCalendarDialog memberId={calendarMember.memberRecordId} name={calendarMember.name} onClose={()=>setCalendarMember(null)}/>}
 </section>;
}
