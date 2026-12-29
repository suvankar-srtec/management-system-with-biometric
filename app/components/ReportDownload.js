'use client';
import {useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import styles from './ReportDownload.module.css';
export default function ReportDownload({report,disabled=false,loadReport,organization}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function download(){if(busy)return;setBusy(true);setError('');try{
  const [module,profile,data]=await Promise.all([import('../../lib/report-pdf.mjs'),organization?Promise.resolve({gymName:organization}):requestApi('me','GET',undefined,{silent:true}),loadReport?loadReport():Promise.resolve(report)]);
  await module.downloadReportPdf({...data,organization:profile.gymName||'Membership Management System'});
 }catch(error){setError(error.message||'Could not download the report. Please retry.');}finally{setBusy(false);}}
 return <div className={styles.control}><button type="button" className="secondary" aria-label={'Download '+report.title+' PDF'} disabled={disabled||busy} onClick={download}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>{busy?'Preparing PDF...':'Download PDF'}</button>{error&&<small role="alert">{error}</small>}</div>;
}
