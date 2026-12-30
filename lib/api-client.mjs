import {beginLoading} from './loading-state.mjs';
import {notifyWorkspaceChange} from './workspace-updates.mjs';
const cancelledRead=()=>Object.assign(new Error('Screen changed'),{code:'REQUEST_CANCELLED',silent:true});
async function performRequestRaw(path,method='GET',data,{fetcher=fetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),silent=false,signal}={}) {
 const action=path.split('?')[0];
 const reservation=['member-registration','manager-registration'].includes(action);
 const dashboardRead=method==='GET'&&['workspace','manager-dashboard','admin-recent-activity'].includes(action);
 // Automatic dashboard refreshes must not occupy the network for multiple retry cycles.
 const tries=reservation?3:method==='GET'?(silent||dashboardRead?1:2):1;
 for(let attempt=0;attempt<tries;attempt++){
  let response;
  try{if(signal?.aborted)throw cancelledRead();const timeout=AbortSignal.timeout(method==='GET'?(dashboardRead?(silent?12000:18000):10000):reservation?12000:30000);const requestSignal=signal&&timeout?AbortSignal.any([signal,timeout]):signal||timeout;response=await fetcher('/api/'+path,{method,cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:data!==undefined?JSON.stringify(data):reservation?'{}':undefined,...(requestSignal?{signal:requestSignal}:{})});}
  catch(error){if(signal?.aborted||error.code==='REQUEST_CANCELLED')throw cancelledRead();if(attempt+1<tries){await wait(500*(attempt+1));continue;}const timeout=error?.name==='TimeoutError'||error?.name==='AbortError';const failure=new Error(method==='GET'?(timeout?'The request took too long. Please retry.':'Unable to connect to the server. Check your internet connection and retry.'):(timeout?'The action timed out. Check whether it completed before trying again.':'Unable to confirm this action. Check whether it completed before trying again.'));failure.code=timeout?'REQUEST_TIMEOUT':'NETWORK_ERROR';throw failure;}
  if([502,503,504].includes(response.status)&&attempt+1<tries){await wait(500*(attempt+1));continue;}
  let result;
  try{
   result=await response.json();
   if(signal?.aborted)throw cancelledRead();
   if(result===null||typeof result!=='object')throw new Error('Invalid response');
  }catch{
   if(signal?.aborted)throw cancelledRead();
   if(response.status!==401&&attempt+1<tries){await wait(500*(attempt+1));continue;}
   if(response.status===401&&typeof window!=='undefined')window.dispatchEvent(new Event('gym-session-expired'));
   const error=new Error(method==='GET'?'Unable to read the server response. Please refresh and try again.':'The server response was interrupted. Refresh the list to check whether the record was saved before trying again.');
   error.status=response.status;error.code='INVALID_RESPONSE';throw error;
  }
  if(!response.ok){if(['MEMBERSHIP_EXPIRED','MEMBER_INACTIVE','SUBSCRIPTION_EXPIRED'].includes(result.code)&&!['login','member-login'].includes(path.split('?')[0])&&typeof window!=='undefined'){if(result.code==='SUBSCRIPTION_EXPIRED')window.dispatchEvent(new CustomEvent('gym-message',{detail:{message:result.error,code:result.code,organizationName:result.organizationName}}));else window.alert(result.error);window.dispatchEvent(new Event('gym-session-expired'));}if(response.status===401&&!['login','member-login'].includes(path.split('?')[0])&&typeof window!=='undefined')window.dispatchEvent(new Event('gym-session-expired'));const error=new Error(result.error||'Request failed. Please retry.');error.status=response.status;error.code=result.code;error.organizationName=result.organizationName;throw error;}
  return result;
 }
}

// Concurrent GETs share a request. Keep only small, short-lived, in-memory
// dashboard snapshots so returning to a screen does not trigger a full reload.
// No localStorage, service-worker or shared/CDN caching of private account data.
const pendingReads=new Map();
const screenReads=new Map();
const recentReads=new Map();
const readTtlMs=12000;
const cachedActions=new Set(['workspace','manager-dashboard','admin-recent-activity','plans','leads','announcements','attendance','memberships','membership-payments','payment-info','supplements','supplement-orders','videos','trainer-workspace','supervisor-summary','gym-time-report','member-time-calendar','audit']);
let readGeneration=0;
let listenersInstalled=false;
function invalidateReadCache(){
 readGeneration++;
 recentReads.clear();
 pendingReads.clear();
}
function installInvalidationListeners(){
 if(listenersInstalled||typeof window==='undefined'||typeof window.addEventListener!=='function')return;
 listenersInstalled=true;
 for(const type of ['gym-data-changed','gym-members-changed','gym-session-expired'])window.addEventListener(type,invalidateReadCache);
}
// Call after a confirmed change of identity. Never reuse one account's data
// after login/logout, including when an old request finishes late.
export function clearApiReadCache(){invalidateReadCache();}
// A startup stream may finish after logout or a write. Its seed lease must
// never restore data belonging to the previous identity or cache generation.
export function createReadCacheSeed(){
 installInvalidationListeners();
 const generation=readGeneration;
 return (path,value)=>{
  if(typeof window==='undefined'||generation!==readGeneration||!cachedActions.has(path.split('?')[0]))return;
  if(recentReads.size>=12)recentReads.delete(recentReads.keys().next().value);
  recentReads.set(path,{value,expires:Date.now()+readTtlMs});
 };
}
// Keep shared workspace/profile refreshes alive; discard only reads belonging
// to screens the user has left. Writes are never cancelled or retried here.
export function cancelScreenReads(){
 for(const [path,controller] of screenReads){controller.abort();pendingReads.delete(path);}
 screenReads.clear();
}
export function requestApi(path,method='GET',data,options){
 installInvalidationListeners();
 const action=path.split('?')[0];
 const customOptions=options&&Object.keys(options).some(key=>key!=='silent');
 const cacheable=method==='GET'&&!customOptions&&typeof window!=='undefined'&&cachedActions.has(action);
 const cached=cacheable&&!options?.silent?recentReads.get(path):null;
 if(cached&&cached.expires>Date.now())return Promise.resolve(cached.value);
 const done=options?.silent?()=>{}:beginLoading();
 let request;
 if(method!=='GET'||customOptions||typeof window==='undefined'){
  request=performRequestRaw(path,method,data,options).then(result=>{
   if(method!=='GET'){
    invalidateReadCache();
    if(['login','logout','member-login'].includes(action))return result;
    if(options?.notifyChanges!==false&&!['member-registration','manager-registration'].includes(action)&&!path.includes('otp-'))notifyWorkspaceChange();
   }
   return result;
  });
 }else{
  request=pendingReads.get(path);
  if(!request){
   const generation=readGeneration;
   const scoped=cachedActions.has(action)&&!['workspace','trainer-workspace'].includes(action),controller=scoped?new AbortController():null;
   if(controller)screenReads.set(path,controller);
   request=performRequestRaw(path,method,data,controller?{...options,signal:controller.signal}:options).then(result=>{
    if(cacheable&&generation===readGeneration){
     if(recentReads.size>=12)recentReads.delete(recentReads.keys().next().value);
     recentReads.set(path,{value:result,expires:Date.now()+readTtlMs});
    }
    return result;
   }).finally(()=>{if(pendingReads.get(path)===request)pendingReads.delete(path);if(controller&&screenReads.get(path)===controller)screenReads.delete(path);});
   pendingReads.set(path,request);
  }
 }
 // Network recovery is handled by a non-modal global banner. Never retry writes here.
 const monitored=request.catch(error=>{
  if(method==='GET'&&typeof window!=='undefined'&&typeof window.dispatchEvent==='function'&&
    (['REQUEST_TIMEOUT','NETWORK_ERROR','INVALID_RESPONSE'].includes(error?.code)||[502,503,504].includes(error?.status))){
   window.dispatchEvent(new CustomEvent('gym-connection-issue',{detail:{reason:error?.code||'SERVICE_UNAVAILABLE'}}));
  }
  throw error;
 });
 return monitored.finally(done);
}
