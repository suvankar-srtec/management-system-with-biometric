'use client';
import ReportDownload from './ReportDownload';
import {reportData} from '../../lib/report-data.mjs';
import downloadStyles from './ReportDownload.module.css';
import {MessageNotice} from './MessagePopup';

import {useState} from 'react';
import useAdminActivity from '../hooks/useAdminActivity';
import LocationCollections from './LocationCollections';
import CollectionChart from './CollectionChart';
import {totalPayments} from '../../lib/payment-report.mjs';
export default function CollectionWorkspace({user}){
 const {data,loading,error}=useAdminActivity(true);
 const [from,setFrom]=useState(''),[to,setTo]=useState('');
 const payments=(data.revenue||[]).filter(row=>(!from||row.date>=from)&&(!to||row.date<=to));
 const total=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(totalPayments(payments)));
 return <div className="collection-workspace"><div className={downloadStyles.toolbar}><ReportDownload report={reportData('collections',payments,{filters:[from?'From: '+from:'',to?'To: '+to:''].filter(Boolean).join(' | ')})} disabled={loading} organization={user?.gymName}/></div><div className="collection-filters"><label>From<input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label><div data-card-surface="" className="collection-total"><span>Total collection</span><strong>{loading?'…':total}</strong></div></div>{error&&<MessageNotice>{error}</MessageNotice>}{loading?<p role="status">Loading collections…</p>:user?.role==='manager'?<CollectionChart payments={payments} location={user.locationName}/>:<LocationCollections payments={payments}/>}</div>;
}
