'use client';
import {useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import LoginPanel from './LoginPanel';
import {requestApi} from '../../lib/api-client.mjs';
import {readStartup} from '../../lib/startup-client.mjs';
import {isSilentCancellation} from '../../lib/silent-notices.mjs';
const WorkspaceApp=dynamic(()=>import('../WorkspaceApp'),{loading:()=> <div className="loading">Opening your workspace...</div>});

export default function AppEntry({hasSession=false}){
 const [profile,setProfile]=useState(null),[checking,setChecking]=useState(hasSession),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const startup=useRef(null),resolvedProfile=useRef(null);
 useEffect(()=>{
  if(!hasSession)return;
  let active=true,controller;
  function restore(){
   if(resolvedProfile.current)return;
   controller?.abort();controller=new AbortController();setChecking(true);
   const request=readStartup(user=>{if(active){resolvedProfile.current=user;setProfile(user);setChecking(false);}},{signal:controller.signal});
   startup.current=request;
   request.catch(failure=>{if(active&&failure.status!==401&&!isSilentCancellation(failure))setError(failure.message);}).finally(()=>{if(active&&startup.current===request)setChecking(false);});
  }
  restore();window.addEventListener('gym-connection-retry',restore);
  return()=>{active=false;controller?.abort();window.removeEventListener('gym-connection-retry',restore);};
 },[hasSession]);
 async function signIn(data){
  setBusy(true);setError('');
  try{const user=await requestApi('login','POST',data);startup.current=null;resolvedProfile.current=user;setProfile(user);}finally{setBusy(false);}
 }
 if(profile)return <WorkspaceApp initialProfile={profile} initialStartup={startup.current}/>;
 if(checking)return <div className="loading">Opening your workspace...</div>;
 return <LoginPanel onSignIn={signIn} error={error} onClearError={()=>setError('')} busy={busy}/>;
}
