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
  const name=normalizeIdentityType(newType);if(!name||saving||type)return;
  setSaving(true);setError('');
  try{
   const result=await requestApi(endpoint,'POST',{name},{silent:true});
   setChoices(rows=>identityTypeChoices([...rows.map(value=>({name:value})),result]));
   setType(result.name);setAdding(false);setNewType('');
  }catch(error){setError(error.message);}finally{setSaving(false);}
 }
 return <section className="member-field member-identity-documents" aria-label="Identity document">
  {!type&&<><input type="hidden" name="identityType" value=""/><input type="hidden" name="identityNumber" value=""/></>}
  <div className="member-identity-heading"><span className="member-identity-title">ID type</span>
   <div className="member-identity-types" role="radiogroup" aria-label="ID type">
    {choices.map(name=><div className="member-identity-choice" key={name}>
     <label><input type="radio" name="identityType" value={name} checked={type===name} disabled={disabled||saving||!!type&&type!==name} onChange={()=>{setType(name);setAdding(false);setError('');}}/>{name}</label>
     {type===name&&<div className="member-identity-number"><label htmlFor="memberIdentity">{name} number</label><input id="memberIdentity" aria-label="ID number" name="identityNumber" value={number} maxLength={100} autoComplete="off" disabled={disabled} onChange={event=>setNumber(event.target.value)}/></div>}
    </div>)}
    <button type="button" className="member-identity-add" aria-label="Add ID type" disabled={disabled||saving||!!type} onClick={()=>{setAdding(value=>!value);setError('');}}>+</button>
    {type&&<button type="button" className="secondary member-identity-change" disabled={disabled||saving} onClick={()=>{setType('');setNumber('');setError('');}}>Change</button>}
   </div>
  </div>
  {adding&&!type&&<div className="member-identity-create"><input aria-label="New ID type" placeholder="ID type name" value={newType} maxLength={60} disabled={saving} onChange={event=>setNewType(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();void createType();}}}/><button type="button" disabled={saving||!normalizeIdentityType(newType)} onClick={createType}>{saving?'Saving...':'Add'}</button></div>}
  {error&&<small className="member-identity-error" role="alert">{error}</small>}
 </section>;
}
