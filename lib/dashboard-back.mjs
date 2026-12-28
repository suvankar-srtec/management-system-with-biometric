// Give state-based workspace screens a real history entry for browser/Android Back.
const pendingCleanup=new WeakMap();
export function bindDashboardBack(target,onDashboard){
 const key='membershipDashboardBack',previous=pendingCleanup.get(target);
 const reuse=previous&&target.history.state?.[key]===previous.marker;
 // React can disconnect and immediately reconnect effects while revealing a
 // lazy screen. Reuse its entry instead of dispatching Back into the new view.
 if(previous)pendingCleanup.delete(target);
 const marker=reuse?previous.marker:Date.now().toString(36)+Math.random().toString(36).slice(2);
 let handled=false;
 if(!reuse)target.history.pushState({...target.history.state,[key]:marker},'',target.location.href);
 const pop=()=>{handled=true;onDashboard();};
 target.addEventListener('popstate',pop);
 return()=>{
  target.removeEventListener('popstate',pop);
  // Menu navigation back to Dashboard must also consume the temporary entry.
  if(!handled&&target.history.state?.[key]===marker){
   const cleanup={marker};pendingCleanup.set(target,cleanup);
   queueMicrotask(()=>{
    if(pendingCleanup.get(target)!==cleanup)return;
    pendingCleanup.delete(target);
    if(target.history.state?.[key]===marker)target.history.back();
   });
  }
 };
}
