'use client';
import {useEffect,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import {mergeMemberDetails,normalizeDetailKey} from '../../lib/member-detail-keys.mjs';
export default function MemberAdditionalFields({rows,onChange,gymAdminId,active,disabled=false}){
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const endpoint='member-detail-keys'+(gymAdminId?'?adminId='+gymAdminId:'');
 useEffect(()=>{
  if(!active)return;const controller=new AbortController();setLoading(true);setError('');
  requestApi(endpoint,'GET',undefined,{silent:true,signal:controller.signal}).then(keys=>onChange(previous=>mergeMemberDetails(previous,keys))).catch(()=>{if(!controller.signal.aborted)setError('Could not load saved keys.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[endpoint,active,retry,onChange]);
 async function add(index){
  const row=rows[index],key=normalizeDetailKey(row.key);setError('');
  if(!key){setError('Enter a key.');return;}
  if(rows.some((value,i)=>i!==index&&normalizeDetailKey(value.key)?.toLowerCase()===key.toLowerCase())){setError('Key already exists.');return;}
  if(rows.length>=25){setError('Use up to 25 details.');return;}
  if(row.fixed){onChange(previous=>[...previous,{key:'',value:''}]);return;}
  setSaving(true);
  try{const saved=await requestApi(endpoint,'POST',{name:key},{silent:true});onChange(previous=>[...previous.map((value,i)=>i===index?{...value,key:saved.name,fixed:true}:value),{key:'',value:''}]);}
  catch(error){if(error.status===409){try{const keys=await requestApi(endpoint,'GET',undefined,{silent:true});const saved=keys.find(row=>row.name.toLowerCase()===key.toLowerCase());if(!saved)throw error;onChange(previous=>[...previous.map((value,i)=>i===index?{...value,key:saved.name,fixed:true}:value),{key:'',value:''}]);}catch(failure){setError(failure.message);}}else setError(error.message);}finally{setSaving(false);}
 }
 return <section className="member-custom-details" aria-label="Additional details">
  {loading&&<small role="status">Loading saved keys...</small>}
  {rows.map((row,index)=><div className="member-detail-row" key={index}>
   <div><label htmlFor={'memberDetailKey'+index}>Key</label><input id={'memberDetailKey'+index} value={row.key} readOnly={row.fixed===true} disabled={disabled||saving} maxLength={80} onChange={event=>onChange(previous=>previous.map((value,i)=>i===index?{...value,key:event.target.value}:value))}/></div>
   <div><label htmlFor={'memberDetailValue'+index}>Value</label><input id={'memberDetailValue'+index} value={row.value} disabled={disabled||saving} maxLength={1000} onChange={event=>onChange(previous=>previous.map((value,i)=>i===index?{...value,value:event.target.value}:value))}/></div>
   <button type="button" className="member-detail-add" aria-label="Add detail" disabled={disabled||loading||saving||rows.length>=25} onClick={()=>add(index)}>+</button>
   {!row.fixed&&rows.length>1&&<button type="button" className="secondary member-detail-remove" aria-label={'Remove detail '+(index+1)} disabled={disabled||saving} onClick={()=>onChange(previous=>previous.filter((_,i)=>i!==index))}>&minus;</button>}
  </div>)}
  {error&&<small className="member-phone-error" role="alert">{error} {error==='Could not load saved keys.'&&<button type="button" className="secondary" onClick={()=>setRetry(value=>value+1)}>Retry</button>}</small>}
 </section>;
}
