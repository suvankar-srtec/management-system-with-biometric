'use client';
import ReportDownload from './ReportDownload';
import {reportData} from '../../lib/report-data.mjs';
import downloadStyles from './ReportDownload.module.css';
import {MessageNotice} from './MessagePopup';

import {useState} from 'react';
import {filterPayments,paymentReportCsv,totalPayments} from '../../lib/payment-report.mjs';
import {validDate} from '../../lib/members.mjs';
import {matchesUserSearch} from '../../lib/user-search.mjs';
import {requestApi} from '../../lib/api-client.mjs';
import {printPaymentBill} from '../../lib/payment-bill.mjs';
import styles from './PaymentTransactionsReport.module.css';
import LocationCollections from './LocationCollections';
const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(value||0));
const date=value=>value?.split('-').reverse().join('-');
function PrintIcon(){return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 8V3h12v5M6 17H3V9h18v8h-3M6 14h12v7H6Z"/></svg>;}
export default function PaymentTransactionsReport({payments,loading}){
 const [filters,setFilters]=useState({from:'',to:'',method:'All'}),[location,setLocation]=useState('All'),[query,setQuery]=useState(''),[error,setError]=useState(''),[printing,setPrinting]=useState(null);
 const valid=(!filters.from||validDate(filters.from))&&(!filters.to||validDate(filters.to))&&(!filters.from||!filters.to||filters.from<=filters.to);
 const records=valid?filterPayments(payments,filters).filter(row=>(location==='All'||(row.location||'Unassigned')===location)&&matchesUserSearch(row,query)):[],total=totalPayments(records);
 function exportCsv(){const url=URL.createObjectURL(new Blob([paymentReportCsv(records)],{type:'text/csv;charset=utf-8;'})),link=document.createElement('a');link.href=url;link.download='payment-transactions.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function printBill(payment){setPrinting(payment.id);setError('');try{const data=await requestApi('payment-info?memberId='+payment.member_id);printPaymentBill(data,'membership-'+payment.id);}catch(e){setError(e.message);}finally{setPrinting(null);}}
 return <section className={styles.report} aria-label="Payment transactions"><section data-card-surface="" className={styles.panel}><header className={styles.heading}><div><h2>Transactions</h2><span>{records.length} payments</span></div><div className={styles.actions}><ReportDownload report={reportData('transactions',records,{filters:[filters.from?'From: '+filters.from:'',filters.to?'To: '+filters.to:'','Mode: '+filters.method,'Location: '+location,query?'Search: '+query:''].filter(Boolean).join(' | ')})} disabled={loading||!valid}/><button type="button" disabled={loading||!records.length} onClick={exportCsv}>Export CSV</button><button type="button" disabled={loading} onClick={()=>window.print()}><PrintIcon/>Print report</button></div></header><div className={styles.filters}><label>From<input type="date" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/></label><label>To<input type="date" min={filters.from} value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/></label><label>Mode<select value={filters.method} onChange={e=>setFilters({...filters,method:e.target.value})}><option>All</option><option>Cash</option><option>Online</option></select></label><label>Location<select value={location} onChange={e=>setLocation(e.target.value)}><option>All</option>{[...new Set(payments.map(p=>p.location||'Unassigned'))].sort().map(name=><option key={name}>{name}</option>)}</select></label><input type="search" aria-label="Search transactions" placeholder="Search name, ID or phone" value={query} onChange={e=>setQuery(e.target.value)}/></div><div className={styles.summary}>{[['Received',total],['Cash',totalPayments(records.filter(p=>p.method==='Cash'))],['Online',totalPayments(records.filter(p=>p.method==='Online'))]].map(([label,value])=><article data-card-surface="" key={label}><span>{label}</span><strong>{money(value)}</strong></article>)}</div><LocationCollections payments={records}/>{(!valid||error)&&<MessageNotice>{error||'Select a valid date range'}</MessageNotice>}<div className={styles.cards}>{records.map(p=><article data-card-surface="" className={styles.card} key={p.id}><header><div><strong>{p.name}</strong><small>{p.memberId}  /  {p.location||'Unassigned'}</small></div><button type="button" aria-label={'Print bill for '+p.name} disabled={printing!==null} onClick={()=>printBill(p)}><PrintIcon/></button></header><strong className={styles.cardAmount}>{money(p.amount)}</strong><div className={styles.cardMeta}><span>{date(p.paid_on)}</span><span className={styles.mode}>{p.method}</span></div><footer><span>{p.plan_name}</span></footer></article>)}</div>{(loading||!records.length)&&<p className={styles.empty} role="status">{loading?'Loading transactions…':'No transactions'}</p>}</section></section>;
}
