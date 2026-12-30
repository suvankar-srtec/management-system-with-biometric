'use client';
import {useEffect,useState} from 'react';
import {isSilentCancellation} from '../../lib/silent-notices.mjs';
import {requestApi} from '../../lib/api-client.mjs';
export default function useAdminActivity(enabled){
 const [data,setData]=useState({scans:[],summary:null}),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{
  if(!enabled)return;
  let active=true,pending=false,loaded=false,lastRefresh=0,needsFull=false,revision=null;
  async function refresh(event){
   const forced=['gym-data-changed','gym-members-changed','gym-connection-retry','message'].includes(event?.type);
   if(!active||document.hidden)return;
   if(pending){if(forced)needsFull=true;return;}
   if(!forced&&event?.type!=='gym-attendance-changed'&&Date.now()-lastRefresh<30000)return;
   const full=!loaded||forced||needsFull;needsFull=false;pending=true;lastRefresh=Date.now();
   const options={silent:loaded};
   try{
    const result=await requestApi(full?'admin-recent-activity':'admin-recent-activity?section=live'+(revision?'&since='+revision:''),'GET',undefined,options);
    if(active){revision=result.revision||revision;if(!result.unchanged)setData(previous=>({...previous,...result}));setError('');if(full)loaded=true;}
   }catch(error){if(active&&!options.silent&&!isSilentCancellation(error))setError(error.message);}
   finally{pending=false;if(active){setLoading(false);if(needsFull)queueMicrotask(()=>refresh({type:'gym-data-changed'}));}}
  }
  void refresh();
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('gym-data-updates'):null;
  if(channel)channel.onmessage=refresh;
  const events=['gym-data-changed','gym-members-changed','gym-connection-retry','gym-attendance-changed','focus'];
  for(const name of events)window.addEventListener(name,refresh);
  const timer=setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;clearInterval(timer);channel?.close();for(const name of events)window.removeEventListener(name,refresh);document.removeEventListener('visibilitychange',refresh);};
 },[enabled]);
 return {data,loading,error};
}
