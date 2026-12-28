'use client';
import {planOptionLabel} from '../../lib/plan-option.mjs';
import {populatedPlanCategories,planCategory} from '../../lib/plans.mjs';
import {memberToday} from '../../lib/members.mjs';
import {customPlanEndDate} from '../../lib/member-plan-items.mjs';
import {planDayCount} from '../../lib/manual-plan-validity.mjs';
export default function MemberPlanRows({plans,primaryId,onPrimaryChange,discount,onDiscountChange,from,to,durationDays,onValidityChange,extraRows,onExtraChange,onAdd,busy,canSelectPrimary,onCreatePlan}){
 const rows=[{planId:primaryId,discountAmount:discount,validFrom:from,validTo:to,durationDays},...extraRows];
 const update=(index,patch)=>onExtraChange(extraRows.map((row,i)=>i===index-1?{...row,...patch}:row));
 return <><table className="member-plan-info-table" aria-label="Membership plans"><colgroup><col className="plan-info-name-column"/><col/><col/><col/><col/><col/></colgroup><thead><tr>{['Plan *','Duration (days)','Amount (INR)','Discount (INR)','Valid from','Valid to'].map(label=><th scope="col" key={label}>{label.endsWith(' *')?<>{label.slice(0,-2)}<span className="required">*</span></>:label}</th>)}</tr></thead><tbody>{rows.map((row,index)=>{
  const custom=index>0,plan=custom?null:plans.find(p=>String(p.id)===String(row.planId)),amount=custom?row.amount:plan?.amount;
  const start=row.validFrom??memberToday(),end=row.validTo??(custom?customPlanEndDate(start,row.durationMonths):''),days=planDayCount(start,end);
  const validity=(field,value)=>{const next={validFrom:start,validTo:end,[field]:value,manualValidity:true};next.durationDays=planDayCount(next.validFrom,next.validTo);if(custom)update(index,next);else onValidityChange(next);};
  return <tr key={row.key||'primary'}><td>{custom?<input required maxLength={100} aria-label={'Custom plan name '+index} placeholder="Enter plan name" value={row.name} disabled={busy} onChange={e=>update(index,{name:e.target.value})}/>:<select id="membership" name="planId" required aria-label="Primary plan" disabled={busy} value={primaryId} onChange={e=>e.target.value==='__create_plan__'?onCreatePlan?.():onPrimaryChange(e.target.value)}><option value="" disabled>{plans.length?'Select plan':'No plans created'}</option>{!plans.length&&onCreatePlan&&<option value="__create_plan__">Create plan?</option>}{populatedPlanCategories(plans).map(category=><optgroup key={category} label={category}>{plans.filter(p=>planCategory(p).toLowerCase()===category.toLowerCase()).map(p=><option key={p.id} value={p.id} disabled={p.amount==null||canSelectPrimary&&!canSelectPrimary(p)}>{planOptionLabel(p)}</option>)}</optgroup>)}</select>}{custom&&<button type="button" className="secondary plan-row-remove" disabled={busy} aria-label={'Remove custom plan '+index} onClick={()=>onExtraChange(extraRows.filter((_,i)=>i!==index-1))}>Remove</button>}</td>
   <td><output aria-label={'Duration in days for plan '+(index+1)} aria-live="polite">{days>0?days+' days':'-'}</output></td>
   <td><input readOnly={!custom} required={custom} type="number" min="0" max="9999999999.99" step="0.01" disabled={busy} aria-label={'Amount for plan '+(index+1)} value={amount??''} onChange={custom?e=>update(index,{amount:e.target.value}):undefined}/></td>
   <td><input name={custom?undefined:'discountAmount'} type="number" min="0" max={amount||0} step="0.01" disabled={busy} aria-label={'Discount for plan '+(index+1)} value={row.discountAmount} onChange={e=>custom?update(index,{discountAmount:e.target.value}):onDiscountChange(e.target.value)}/></td>
   <td><input required disabled={busy} type="date" name={custom?undefined:'validFrom'} aria-label={'Valid from for plan '+(index+1)} value={start} onChange={e=>validity('validFrom',e.target.value)}/></td>
   <td><input required disabled={busy} type="date" min={start} name={custom?undefined:'validTo'} aria-label={'Valid to for plan '+(index+1)} value={end} onChange={e=>validity('validTo',e.target.value)}/></td>
  </tr>;
 })}</tbody></table><div className="plan-row-actions"><button type="button" className="secondary" disabled={busy||rows.length>=20} onClick={onAdd}>+ Add field</button></div></>;
}
