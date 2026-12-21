'use client';
import {MessageNotice} from './MessagePopup';

import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {requestApi} from '../../lib/api-client.mjs';
import {planOptionLabel} from '../../lib/plan-option.mjs';
import {memberToday} from '../../lib/members.mjs';
import {renewalPlanOptions} from '../../lib/advance-renewal.mjs';
import styles from './MemberRenewal.module.css';
import {planDayCount,validatePlanValidity} from '../../lib/manual-plan-validity.mjs';
import MembershipAddons from './MembershipAddons';
const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(value||0));
const date=value=>value?.split('-').reverse().join('-');
export default function MemberRenewal({member,plans,onCancel,onSaved}){
 const [paymentType,setPaymentType]=useState('Full'),[amount,setAmount]=useState(''),[planId,setPlanId]=useState(String(member.plan_id||'')),[addon,setAddon]=useState(null),[method,setMethod]=useState('Cash'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [validity,setValidity]=useState({durationDays:'',validFrom:'',validTo:''});
 const durationDays=planDayCount(validity.validFrom,validity.validTo);
 const checkedValidity=validatePlanValidity({...validity,durationDays}),term=checkedValidity.error?null:{from:validity.validFrom,to:validity.validTo};
 const kind=member.valid_to&&member.valid_to>=memberToday()?'Advance':'Renew';
 const requestKey=useRef(null),pending=useRef(false);
 const available=renewalPlanOptions(plans);
 const addonAmount=Number(addon?.amount||0);
 const plan=available.find(p=>String(p.id)===planId),total=Number(plan?.amount||0)+addonAmount;
 useEffect(()=>{requestKey.current=null;},[kind,planId,validity.durationDays,validity.validFrom,validity.validTo,addon?.name,addon?.amount,method,paymentType,amount]);
 useEffect(()=>{const close=e=>{if(e.key==='Escape'&&!pending.current)onCancel();};document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close);},[onCancel]);
 async function save(e){e.preventDefault();if(pending.current)return;if(checkedValidity.error){setError(checkedValidity.error);return;}pending.current=true;setBusy(true);setError('');try{
  requestKey.current??=crypto.randomUUID();
  await requestApi('membership-renew','POST',{memberId:member.id,restoreMember:member.restoreAfterPayment===true,planId:Number(planId),manualValidity:true,durationDays:durationDays,validFrom:validity.validFrom,validTo:validity.validTo,planAmount:String(plan.amount),kind,addonName:addon?.name||'',addonAmount:addon?.amount??0,method,paymentType,amount,requestKey:requestKey.current});
  window.dispatchEvent(new Event('gym-members-changed'));await onSaved();
 }catch(e){setError(e.message);}finally{pending.current=false;setBusy(false);}}
 return createPortal(<div className="modal-overlay"><section data-company-form="renewal" className={'modal-card '+styles.dialog} role="dialog" aria-modal="true" aria-labelledby="renewMemberTitle"><header className={styles.header}><div><h2 id="renewMemberTitle">Renew membership</h2><span>{member.name} / {member.memberId||member.public_id}</span></div><button type="button" className="secondary" aria-label="Close renewal" disabled={busy} onClick={onCancel}>×</button></header><form onSubmit={save}>{member.renewalRequired&&<p className={styles.renewalNotice} role="status">Membership expired. Select new validity dates and record payment to reactivate this member. Closing this form makes no changes.</p>}<div className={styles.fields}><label className={styles.plan}>Membership plan<select value={planId} onChange={e=>setPlanId(e.target.value)} disabled={busy} required><option value="" disabled>Select plan</option>{available.map(p=><option value={p.id} key={p.id}>{planOptionLabel(p)}</option>)}</select></label><label>Valid from<input aria-label="Renewal valid from" type="date" required disabled={busy} value={validity.validFrom} onChange={e=>setValidity(row=>({...row,validFrom:e.target.value}))}/></label><label>Valid to<input aria-label="Renewal valid to" type="date" required min={validity.validFrom} disabled={busy} value={validity.validTo} onChange={e=>setValidity(row=>({...row,validTo:e.target.value}))}/></label><label>Payment<select value={paymentType} disabled={busy} onChange={e=>setPaymentType(e.target.value)}><option value="Full">Full Payment</option><option value="Part">Part Payment</option></select></label>{paymentType==='Part'&&<label>Amount (INR)<input type="number" min="0.01" step="0.01" max={total-0.01} value={amount} onChange={e=>setAmount(e.target.value)} required disabled={busy}/></label>}<label>Payment mode<select value={method} onChange={e=>setMethod(e.target.value)} disabled={busy}><option>Cash</option><option>Online</option></select></label><MembershipAddons disabled={busy} onChange={setAddon}/></div><div data-form-summary="" className={styles.total}><div>{term&&<div className={styles.duration} role="status">Duration <strong>{durationDays} {durationDays===1?'day':'days'}</strong></div>}<span>{term?date(term.from)+' / '+date(term.to):''}</span>{plan&&<small>Plan amount: {money(plan.amount)}</small>}{addonAmount>0&&<small>{addon.name}: {money(addonAmount)}</small>}</div><div><span className={styles.totalLabel}>Total payable</span><strong>{money(total)}</strong>{paymentType==='Part'&&<small>Due: {money(Math.max(0,total-Number(amount||0)))}</small>}</div></div>{error&&<MessageNotice>{error}</MessageNotice>}<footer className={styles.actions}><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button><button disabled={busy||!plan||!term||!!addon&&(!addon.name||!addon.amount)}>{busy?'Saving…':'Pay now'}</button></footer></form></section></div>,document.body);
}
