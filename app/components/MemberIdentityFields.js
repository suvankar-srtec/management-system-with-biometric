'use client';
import {useEffect,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import {identityTypeChoices,normalizeIdentityType} from '../../lib/member-identity-types.mjs';

export default function MemberIdentityFields({member,gymAdminId,disabled=false}){
 const [type,setType]=useState(member?.identity_type||''),[number,setNumber]=useState(member?.identity_number||'');
 const [choices,setChoices]=useState(()=>identityTypeChoices([],member?.identity_type));
 const [adding,setAdding]=useState(false),[newType,setNewType]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const endpoint='member-identity-types'+(gymAdminId?'?adminId='+gymAdminId:'');
 useEffect(()=>{
  const controller=new AbortController();
  requestApi(endpoint,'GET',undefined,{silent:true,signal:controller.signal}).then(rows=>setChoices(current=>identityTypeChoices([...current.map(name=>({name})),...rows],member?.identity_type))).catch(()=>{if(!controller.signal.aborted)setError('Could not load saved ID types.');});
  return()=>controller.abort();
 },[endpoint,member?.identity_type]);
 async function createType(){
  const name=normalizeIdentityType(newType);if(!name||saving)return;
  setSaving(true);setError('');
  try{
   const result=await requestApi(endpoint,'POST',{name},{silent:true});
   setChoices(rows=>identityTypeChoices([...rows.map(value=>({name:value})),result]));
   setType(result.name);setNumber('');setAdding(false);setNewType('');
  }catch(error){setError(error.message);}finally{setSaving(false);}
 }
 return <section className="member-field member-identity-documents" aria-label="Identity document">
  <div className="member-identity-pair"><div className="member-id-dropdown-row"><div><label htmlFor="memberIdentityType">ID type</label><select id="memberIdentityType" name="identityType" value={type} disabled={disabled||saving} onChange={event=>{setType(event.target.value);setNumber('');setAdding(false);setError('');}}><option value="">Select ID type</option>{choices.map(name=><option key={name} value={name}>{name}</option>)}</select></div><button type="button" className="member-identity-add" aria-label="Add ID type" disabled={disabled||saving} onClick={()=>{setAdding(value=>!value);setError('');}}>+</button></div>
  {type?<div className="member-identity-number"><label htmlFor="memberIdentity">{type} number</label><input id="memberIdentity" aria-label="ID number" name="identityNumber" value={number} maxLength={100} autoComplete="off" disabled={disabled} onChange={event=>setNumber(event.target.value)}/></div>:<input type="hidden" name="identityNumber" value=""/>}</div>
  {adding&&<div className="member-identity-create"><input aria-label="New ID type" placeholder="ID type name" value={newType} maxLength={60} disabled={saving} onChange={event=>setNewType(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();void createType();}}}/><button type="button" disabled={saving||!normalizeIdentityType(newType)} onClick={createType}>{saving?'Saving...':'Add'}</button></div>}
  {error&&<small className="member-identity-error" role="alert">{error}</small>}
 </section>;
}
