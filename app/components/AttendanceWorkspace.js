'use client';
import ReportDownload from './ReportDownload';
import {reportData} from '../../lib/report-data.mjs';
import downloadStyles from './ReportDownload.module.css';
import ResponsiveTable from './ResponsiveTable';
import {MessageNotice} from './MessagePopup';

import {matchesUserSearch} from '../../lib/user-search.mjs';
import {useEffect,useState} from 'react';
import {requestApi as api} from '../../lib/api-client.mjs';
import {memberToday} from '../../lib/members.mjs';
export default function AttendanceWorkspace({searchQuery=''}) {
 const [page,setPage]=useState(1),[total,setTotal]=useState(0);
 const [records,setRecords]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let current=true,pending=false,revision=null,lastRefresh=0;const controller=new AbortController();
  async function refresh(quiet=false){
   if(pending||quiet&&Date.now()-lastRefresh<1500)return;pending=true;lastRefresh=Date.now();if(!quiet)setLoading(true);
   try{const date=memberToday();const rows=await api(`attendance?view=sheet&from=${date}&to=${date}&page=${page}&pageSize=50&search=${encodeURIComponent(searchQuery)}${revision?'&since='+revision:''}`,'GET',undefined,{silent:quiet,signal:controller.signal});if(current){revision=rows.revision||revision;if(!rows.unchanged){if(!Array.isArray(rows)&&!rows.records.length&&page>1){setPage(value=>Math.max(1,value-1));return;}setRecords(Array.isArray(rows)?rows:rows.records);setTotal(Array.isArray(rows)?rows.length:rows.total);}setError('');}}
   catch(error){if(current)setError(error.message);}
   finally{pending=false;if(current)setLoading(false);}
  }
  refresh();const refreshVisible=()=>{if(!document.hidden)refresh(true);};
  const timer=setInterval(refreshVisible,30000);window.addEventListener('focus',refreshVisible);window.addEventListener('gym-data-changed',refreshVisible);window.addEventListener('gym-attendance-changed',refreshVisible);document.addEventListener('visibilitychange',refreshVisible);
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('gym-attendance-updates'):null;
  if(channel)channel.onmessage=refreshVisible;
  return()=>{current=false;controller.abort();clearInterval(timer);channel?.close();window.removeEventListener('focus',refreshVisible);window.removeEventListener('gym-data-changed',refreshVisible);window.removeEventListener('gym-attendance-changed',refreshVisible);document.removeEventListener('visibilitychange',refreshVisible);};
 },[page,searchQuery]);
 useEffect(()=>setPage(1),[searchQuery]);
 const visible=records.filter(row=>matchesUserSearch(row,searchQuery));
 return <section className="attendance-workspace"><div className={downloadStyles.toolbar}><ReportDownload report={reportData('scans',visible,{filters:'Date: '+memberToday()+(searchQuery?' | Search: '+searchQuery:'')})} loadReport={async()=>{const date=memberToday(),all=await api(`attendance?view=sheet&from=${date}&to=${date}`);return reportData('scans',all.filter(row=>matchesUserSearch(row,searchQuery)),{filters:'Date: '+date+(searchQuery?' | Search: '+searchQuery:'')});}} disabled={loading||!!error}/></div>{error&&<MessageNotice>{error}</MessageNotice>}{loading&&<div className="loading">Loading...</div>}<div data-card-surface="" className="panel tablewrap"><ResponsiveTable><thead><tr><th>Date</th><th>Registration No</th><th>Name</th><th>Phone</th><th>Membership</th><th>Attendance</th></tr></thead><tbody>{visible.map(row=><tr key={row.id}><td>{row.attended_on}</td><td>{row.memberId}</td><td>{row.name}</td><td>{row.phone}</td><td>{row.plan}</td><td><span className={`attendance-pill ${row.status==='Present'?'attendance-present':'attendance-absent'}`}>{row.status}</span></td></tr>)}</tbody></ResponsiveTable></div>{!visible.length&&!loading&&<div className="empty">No matching members</div>}<div className="report-pagination" style={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:14,padding:'16px 0'}}><span role="status">{total?((page-1)*50+1)+' to '+Math.min(page*50,total)+' of '+total:'No records'}</span><button type="button" className="secondary" disabled={loading||page===1} onClick={()=>setPage(value=>value-1)}>Previous</button><button type="button" className="secondary" disabled={loading||page*50>=total} onClick={()=>setPage(value=>value+1)}>Next</button></div></section>;
}
