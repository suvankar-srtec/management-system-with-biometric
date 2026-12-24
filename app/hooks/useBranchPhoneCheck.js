'use client';
import {useEffect,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import {normalizeWhatsAppPhone} from '../../lib/whatsapp.mjs';
export default function useBranchPhoneCheck({contact,adminId,locationId,locationName,enabled=true}){
 const phone=normalizeWhatsAppPhone(contact?.phone,contact?.country||'IN'),key=JSON.stringify([phone,adminId,locationId,locationName]),[state,setState]=useState({key:null,loading:false,error:''});
 useEffect(()=>{if(!enabled||!phone)return;let current=true;const controller=new AbortController();setState({key,loading:true,error:''});
  const timer=setTimeout(()=>requestApi('branch-phone-check','POST',{phone,adminId,locationId,locationName},{signal:controller.signal,silent:true}).then(result=>{if(current)setState({key,loading:false,error:result.duplicate?'This mobile number is already used by an account in this branch. Use a different number or open the existing account.':''});}).catch(error=>{if(current&&!controller.signal.aborted)setState({key,loading:false,error:error.message});}),350);
  return()=>{current=false;controller.abort();clearTimeout(timer);};
 },[key,enabled,phone,adminId,locationId,locationName]);
 if(!enabled||!phone)return {loading:false,error:'',blocked:false,valid:!!phone};
 const current=state.key===key?state:{loading:true,error:''};return {...current,valid:true,blocked:current.loading||!!current.error};
}
