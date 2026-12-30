'use client';
import { useEffect } from 'react';
import { requestApi } from '../../lib/api-client.mjs';

export default function useProfileRefresh(userId,setProfile) {
 useEffect(()=>{
  if(!userId)return;
  let active=true,pending=false,lastRefresh=0,revision=null,attendanceRevision=null;
  async function refresh(force=false){
   if(!active||pending||document.hidden||(force!==true&&Date.now()-lastRefresh<15000))return;
   pending=true;lastRefresh=Date.now();
   try{const result=await requestApi('company-sync'+(revision?'?since='+revision:''),'GET',undefined,{silent:true}),profile=result.profile;if(active){const changed=revision!==null&&revision!==result.revision,attendanceChanged=attendanceRevision!==null&&attendanceRevision!==result.attendanceRevision;revision=result.revision;attendanceRevision=result.attendanceRevision;if(profile)setProfile(previous=>{
    if(previous?.id!==userId||profile.id!==userId)return previous;
    return Object.keys(profile).some(key=>JSON.stringify(previous[key])!==JSON.stringify(profile[key]))?{...previous,...profile}:previous;
   });if(changed)window.dispatchEvent(new Event('gym-data-changed'));if(attendanceChanged)window.dispatchEvent(new Event('gym-attendance-changed'));}}catch(error){if(active&&(error.status===401||['MEMBERSHIP_EXPIRED','MEMBER_INACTIVE','SUBSCRIPTION_EXPIRED','ROLE_DISABLED','ACCOUNT_DISABLED'].includes(error.code)))setProfile(null);}finally{pending=false;}
  }
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('gym-user-updates'):null;
  if(channel)channel.onmessage=()=>refresh(true);
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  void refresh(true);const timer=setInterval(refresh,15000);
  return()=>{active=false;clearInterval(timer);channel?.close();window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[userId,setProfile]);
}
