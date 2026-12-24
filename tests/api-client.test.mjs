import {isSilentCancellation} from '../lib/silent-notices.mjs';
test('foreground writes have a timeout and always release the loading counter on failure',async()=>{
 const {pendingLoading}=await import('../lib/loading-state.mjs'),saved=globalThis.window;globalThis.window={dispatchEvent(){}};
 try{await assert.rejects(requestApi('login','POST',{userId:'fixture',password:'fixture'},{fetcher:async(url,options)=>{assert.ok(options.signal instanceof AbortSignal);throw Object.assign(new Error('timed out'),{name:'TimeoutError'});}}),error=>error.code==='REQUEST_TIMEOUT');assert.equal(pendingLoading(),0);}finally{if(saved===undefined)delete globalThis.window;else globalThis.window=saved;}
});
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestApi,clearApiReadCache,cancelScreenReads} from '../lib/api-client.mjs';
const response=(status,data)=>({status,ok:status>=200&&status<300,json:async()=>data});

test('leaving a menu aborts its read without retries, recovery warnings or stuck loading',async()=>{
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch,events=[];
 const {pendingLoading}=await import('../lib/loading-state.mjs');let calls=0;
 globalThis.window={dispatchEvent:event=>events.push(event.type)};
 globalThis.fetch=(_url,{signal})=>{calls++;return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})),{once:true}));};
 clearApiReadCache();
 try{const read=requestApi('leads');const rejected=assert.rejects(read,error=>error.code==='REQUEST_CANCELLED'&&error.silent===true&&isSilentCancellation(error)&&isSilentCancellation(error.message+' Retry'));cancelScreenReads();await rejected;assert.equal(calls,1);assert.equal(pendingLoading(),0);assert.equal(events.includes('gym-connection-issue'),false);}
 finally{cancelScreenReads();clearApiReadCache();globalThis.fetch=originalFetch;if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;}
});

test('a late cancelled read cannot overwrite the destination menu snapshot',async()=>{
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch;let finishOld,calls=0;
 globalThis.window={dispatchEvent(){}};
 globalThis.fetch=()=>++calls===1?new Promise(resolve=>{finishOld=resolve;}):Promise.resolve(response(200,[{version:'new'}]));clearApiReadCache();
 try{const old=requestApi('plans');const rejected=assert.rejects(old,error=>error.code==='REQUEST_CANCELLED');cancelScreenReads();assert.deepEqual(await requestApi('plans'),[{version:'new'}]);finishOld(response(200,[{version:'old'}]));await rejected;assert.deepEqual(await requestApi('plans'),[{version:'new'}]);assert.equal(calls,2);}
 finally{cancelScreenReads();clearApiReadCache();globalThis.fetch=originalFetch;if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;}
});

test('menu cancellation leaves shared workspace and authorization reads running',async()=>{
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch;const finish=[];
 globalThis.window={dispatchEvent(){}};globalThis.fetch=(_url,options)=>new Promise(resolve=>{finish.push(()=>{assert.equal(options.signal.aborted,false);resolve(response(200,{}));});});clearApiReadCache();
 try{const workspace=requestApi('workspace'),me=requestApi('me');cancelScreenReads();finish.forEach(resolve=>resolve());await Promise.all([workspace,me]);}
 finally{clearApiReadCache();globalThis.fetch=originalFetch;if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;}
});
test('temporary read errors recover without surfacing a stale failure',async()=>{
 let calls=0;const result=await requestApi('plans','GET',undefined,{fetcher:async()=>++calls===1?response(503,{error:'Unavailable'}):response(200,[{id:1}]),wait:async()=>{}});
 assert.deepEqual(result,[{id:1}]);assert.equal(calls,2);
});
test('writes are not retried, preventing duplicate records',async()=>{
 let calls=0;await assert.rejects(requestApi('plans','POST',{name:'Plan'},{fetcher:async()=>{calls++;return response(503,{error:'Unavailable'});},wait:async()=>{}}),/Unavailable/);assert.equal(calls,1);
});
test('persistent failure is reported after bounded retries',async()=>{
 let calls=0;await assert.rejects(requestApi('plans','GET',undefined,{fetcher:async()=>{calls++;return response(503,{error:'Please retry'});},wait:async()=>{}}),/Please retry/);assert.equal(calls,2);
});
test('authentication errors are not retried',async()=>{
 let calls=0;await assert.rejects(requestApi('me','GET',undefined,{fetcher:async()=>{calls++;return response(401,{error:'Please sign in'});},wait:async()=>{}}),e=>e.status===401);assert.equal(calls,1);
});

test('expired scan session notifies the UI once, includes cookies and never retries the write',async()=>{
 const original=globalThis.window,events=[];globalThis.window={dispatchEvent:event=>event.type!=='membership-loading'&&events.push(event.type)};
 try{let calls=0;await assert.rejects(requestApi('gate-pass-scan','POST',{qr:'sample'},{fetcher:async(_url,options)=>{calls++;assert.equal(options.credentials,'same-origin');return response(401,{error:'Please sign in'});}}),e=>e.status===401);assert.equal(calls,1);assert.deepEqual(events,['gym-session-expired']);
 events.length=0;await assert.rejects(requestApi('login','POST',{}, {fetcher:async()=>response(401,{error:'Invalid credentials'})}));assert.deepEqual(events,[]);
 }finally{if(original===undefined)delete globalThis.window;else globalThis.window=original;}
});

test('concurrent authorization reads share one request but completed checks always refresh',async()=>{
 const previousWindow=globalThis.window,previousFetch=globalThis.fetch;globalThis.window={};let count=0,release;
 globalThis.fetch=()=>{count++;return new Promise(resolve=>{release=()=>resolve(response(200,[]));});};
 try{const a=requestApi('me'),b=requestApi('me');assert.equal(count,1);release();await Promise.all([a,b]);const c=requestApi('me');assert.equal(count,2);release();await c;}finally{globalThis.fetch=previousFetch;if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
});

test('recent menu results are reused but a confirmed edit fetches updated data',async()=>{
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch;let calls=0;
 globalThis.window={dispatchEvent(){}};globalThis.fetch=async(_url,options)=>options.method==='GET'?response(200,[{version:++calls}]):response(200,{ok:true});clearApiReadCache();
 try{assert.equal((await requestApi('plans'))[0].version,1);assert.equal((await requestApi('plans'))[0].version,1);await requestApi('plans','PATCH',{id:1});assert.equal((await requestApi('plans'))[0].version,2);}
 finally{clearApiReadCache();globalThis.fetch=originalFetch;if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;}
});

test('ID reservations recover from temporary failures with a bounded timeout',async()=>{
 for(const action of ['member-registration','manager-registration']){let calls=0;const result=await requestApi(action,'POST',{}, {fetcher:async(_url,options)=>{assert.ok(options.signal instanceof AbortSignal);calls++;if(calls===1)throw new Error('Network interruption');return response(201,{registrationNo:'mem99'});},wait:async()=>{}});assert.equal(calls,2);assert.equal(result.registrationNo,'mem99');}
});


test('bodyless ID reservation calls send valid JSON through request validation',async()=>{
 for(const action of ['member-registration','manager-registration']){
  const result=await requestApi(action,'POST',undefined,{fetcher:async(url,options)=>{
   const request=new Request('https://gym.test'+url,options);
   assert.deepEqual(await request.clone().json(),{});
   return response(201,{registrationNo:'mem99'});
  }});
  assert.equal(result.registrationNo,'mem99');
 }
});

test('data reads have a timeout signal so an unresponsive server cannot hang forever',async()=>{
 await requestApi('gym-time-report','GET',undefined,{fetcher:async(_url,options)=>{
  assert.ok(options.signal instanceof AbortSignal);
  return response(200,[]);
 }});
});

test('successful writes notify open dashboards, while reads and sign-in do not',async()=>{
 const savedWindow=globalThis.window,savedChannel=globalThis.BroadcastChannel,events=[],messages=[];
 globalThis.window={dispatchEvent:event=>event.type!=='membership-loading'&&events.push(event.type)};
 globalThis.BroadcastChannel=class{constructor(name){this.name=name;}postMessage(value){messages.push([this.name,value]);}close(){}};
 const options={fetcher:async()=>response(200,{ok:true})};
 try{
  await requestApi('members','PATCH',{id:1},options);
  assert.deepEqual(events,['gym-data-changed']);assert.equal(messages[0][0],'gym-data-updates');
  await requestApi('members','GET',undefined,options);
  await requestApi('login','POST',{},options);
  assert.equal(events.length,1);assert.equal(messages.length,1);
 }finally{globalThis.BroadcastChannel=savedChannel;if(savedWindow===undefined)delete globalThis.window;else globalThis.window=savedWindow;}
});

test('empty write responses give an actionable message without retrying the write',async()=>{
 let calls=0;
 await assert.rejects(requestApi('employees','POST',{}, {fetcher:async()=>{calls++;return new Response(null,{status:500});}}),error=>error.code==='INVALID_RESPONSE'&&error.status===500&&/check whether the record was saved/.test(error.message));
 assert.equal(calls,1);
});
test('interrupted read responses recover on a later attempt',async()=>{
 let calls=0;
 const result=await requestApi('employees','GET',undefined,{fetcher:async()=>++calls===1?new Response('',{status:200}):response(200,[]),wait:async()=>{}});
 assert.deepEqual(result,[]);assert.equal(calls,2);
});
test('persistent non-JSON reads produce a readable error after bounded retries',async()=>{
 let calls=0;
 await assert.rejects(requestApi('employees','GET',undefined,{fetcher:async()=>{calls++;return new Response('<html>Error</html>',{status:500});},wait:async()=>{}}),error=>error.code==='INVALID_RESPONSE'&&/refresh/.test(error.message));
 assert.equal(calls,2);
});

test('writes start a fresh workspace read without older completions discarding it',async()=>{
 const previousWindow=globalThis.window,previousFetch=globalThis.fetch;globalThis.window={dispatchEvent(){}};const releases=[];let reads=0;
 globalThis.fetch=(_url,options)=>options.method==='GET'?new Promise(resolve=>{reads++;releases.push(resolve);}):Promise.resolve(response(200,{ok:true}));
 try{
  const old=requestApi('workspace');await requestApi('employees','PATCH',{id:1});
  const fresh=requestApi('workspace');assert.equal(reads,2);
  releases[0](response(200,{version:'old'}));await old;
  const shared=requestApi('workspace');assert.equal(reads,2);
  releases[1](response(200,{version:'fresh'}));assert.deepEqual(await fresh,{version:'fresh'});assert.deepEqual(await shared,{version:'fresh'});
 }finally{globalThis.fetch=previousFetch;if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
});

test('silent refreshes do not show loading, including when they fail',async()=>{
 const {pendingLoading}=await import('../lib/loading-state.mjs');const saved=globalThis.window,events=[];globalThis.window={dispatchEvent:event=>events.push(event.type)};
 try{let release;const pending=requestApi('silent-test','GET',undefined,{silent:true,fetcher:()=>new Promise(resolve=>{release=resolve;})});assert.equal(pendingLoading(),0);release(response(200,{}));await pending;await assert.rejects(requestApi('silent-test','GET',undefined,{silent:true,fetcher:async()=>response(403,{error:'Denied'})}),/Denied/);assert.equal(pendingLoading(),0);assert.deepEqual(events,[]);}finally{if(saved===undefined)delete globalThis.window;else globalThis.window=saved;}
});
test('foreground callers joining a silent read show loading without duplicating the request',async()=>{
 const {pendingLoading}=await import('../lib/loading-state.mjs');const saved=globalThis.window,savedFetch=globalThis.fetch;globalThis.window={dispatchEvent(){}};let release,calls=0;globalThis.fetch=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
 try{const background=requestApi('shared-silent-read','GET',undefined,{silent:true});assert.equal(pendingLoading(),0);const foreground=requestApi('shared-silent-read');assert.equal(pendingLoading(),1);assert.equal(calls,1);release(response(200,[{id:1}]));assert.deepEqual(await foreground,[{id:1}]);await background;assert.equal(pendingLoading(),0);}finally{globalThis.fetch=savedFetch;if(saved===undefined)delete globalThis.window;else globalThis.window=saved;}
});
test('silent authentication checks still expire invalid sessions',async()=>{
 const saved=globalThis.window,events=[];globalThis.window={dispatchEvent:event=>events.push(event.type)};
 try{await assert.rejects(requestApi('me','GET',undefined,{silent:true,fetcher:async()=>response(401,{error:'Please sign in'})}),e=>e.status===401);assert.deepEqual(events,['gym-session-expired']);}finally{if(saved===undefined)delete globalThis.window;else globalThis.window=saved;}
});

test('silent dashboard refreshes fail fast without repeated retries',async()=>{
 let calls=0;
 await assert.rejects(requestApi('workspace','GET',undefined,{silent:true,fetcher:async()=>{calls++;return response(503,{error:'Temporarily unavailable'});},wait:async()=>{}}),/Temporarily unavailable/);
 assert.equal(calls,1);
});

test('foreground data reads use a bounded 10-second per-attempt timeout',async()=>{
 let calls=0;
 await assert.rejects(requestApi('reports','GET',undefined,{fetcher:async(_url,options)=>{calls++;assert.ok(options.signal instanceof AbortSignal);assert.equal(options.signal.reason,undefined);return response(503,{error:'Temporarily unavailable'});},wait:async()=>{}}),/Temporarily unavailable/);
 assert.equal(calls,2);
});
test('background reads still get a timeout and do not retry',async()=>{
 let calls=0;
 await assert.rejects(requestApi('workspace','GET',undefined,{silent:true,fetcher:async(_url,options)=>{calls++;assert.ok(options.signal instanceof AbortSignal);return response(503,{error:'Try again'});}}),/Try again/);
 assert.equal(calls,1);
});

test('dashboard reads get an 18-second timeout and do not retry on errors',async()=>{
 for(const path of ['workspace','manager-dashboard','admin-recent-activity']){
  let calls=0;
  await assert.rejects(requestApi(path,'GET',undefined,{fetcher:async(_url,options)=>{calls++;assert.ok(options.signal instanceof AbortSignal);return response(503,{error:'Temporarily unavailable'});},wait:async()=>{}}),/Temporarily unavailable/);
  assert.equal(calls,1);
 }
});
test('background dashboard reads have a single bounded attempt',async()=>{
 let count=0;
 await assert.rejects(requestApi('workspace','GET',undefined,{silent:true,fetcher:async(_url,options)=>{count++;assert.ok(options.signal instanceof AbortSignal);return response(503,{error:'Unavailable'});}}),/Unavailable/);
 assert.equal(count,1);
});
test('network and timeout failures have distinct error codes',async()=>{
 const makeError=name=>Object.assign(new Error(name),{name});
 await assert.rejects(requestApi('workspace','GET',undefined,{fetcher:async()=>{throw makeError('TimeoutError');}}),error=>error.code==='REQUEST_TIMEOUT'&&/too long/i.test(error.message));
 await assert.rejects(requestApi('workspace','GET',undefined,{fetcher:async()=>{throw makeError('TypeError');}}),error=>error.code==='NETWORK_ERROR'&&/connect/i.test(error.message));
});


test('failed dashboard GET dispatches a non-blocking connection issue',async()=>{
 const prior=globalThis.window,events=[];
 globalThis.window={dispatchEvent:event=>{if(event.type==='gym-connection-issue')events.push(event.detail?.reason);}};
 try{
  await assert.rejects(requestApi('workspace','GET',undefined,{silent:true,fetcher:async()=>{throw Object.assign(new Error('offline'),{name:'TypeError'});}}),error=>error.code==='NETWORK_ERROR');
  assert.deepEqual(events,['NETWORK_ERROR']);
 }finally{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;}
});
test('failed write never triggers connection retry notification or an automatic resubmission',async()=>{
 const prior=globalThis.window,events=[];
 globalThis.window={dispatchEvent:event=>{if(event.type==='gym-connection-issue')events.push(event.type);}};
 let calls=0;
 try{
  await assert.rejects(requestApi('members','POST',{name:'Test'},{fetcher:async()=>{calls++;throw new Error('offline');}}),error=>error.code==='NETWORK_ERROR');
  assert.equal(calls,1);assert.deepEqual(events,[]);
 }finally{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;}
});

test('recent workspace results are reused briefly without another API call',async()=>{
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch;
 let calls=0;
 globalThis.window={dispatchEvent(){}};
 globalThis.fetch=async()=>response(200,{members:[],plans:[],request:++calls});
 clearApiReadCache();
 try{
  const first=await requestApi('workspace');
  const second=await requestApi('workspace');
  assert.equal(calls,1);
  assert.deepEqual(second,first);
 }finally{
  clearApiReadCache();globalThis.fetch=originalFetch;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
 }
});

test('successful mutations invalidate cached workspaces and avoid cross-account reuse',async()=>{
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch;
 let reads=0;
 globalThis.window={dispatchEvent(){}};
 globalThis.fetch=async(_url,options)=>options.method==='GET'?response(200,{version:++reads}):response(200,{ok:true});
 clearApiReadCache();
 try{
  assert.equal((await requestApi('workspace')).version,1);
  await requestApi('members','PATCH',{id:2});
  assert.equal((await requestApi('workspace')).version,2);
  await requestApi('logout','POST',{});
  assert.equal((await requestApi('workspace')).version,3);
 }finally{
  clearApiReadCache();globalThis.fetch=originalFetch;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
 }
});

test('background refresh bypasses cached data and updates the next screen read',async()=>{
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch;
 let calls=0;
 globalThis.window={dispatchEvent(){}};
 globalThis.fetch=async()=>response(200,{version:++calls});
 clearApiReadCache();
 try{
  await requestApi('manager-dashboard');
  const background=await requestApi('manager-dashboard','GET',undefined,{silent:true});
  const screen=await requestApi('manager-dashboard');
  assert.equal(background.version,2);
  assert.equal(screen.version,2);
  assert.equal(calls,2);
 }finally{
  clearApiReadCache();globalThis.fetch=originalFetch;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
 }
});


test('startup snapshots avoid duplicate workspace and plan reads but cannot survive identity changes',async()=>{
 const {createReadCacheSeed}=await import('../lib/api-client.mjs');
 const originalWindow=globalThis.window,originalFetch=globalThis.fetch;let calls=0;
 globalThis.window={dispatchEvent(){}};globalThis.fetch=async()=>{calls++;return response(200,{fresh:true});};clearApiReadCache();
 try{
  const seed=createReadCacheSeed(),workspace={members:[{id:1}],plans:[{id:2}]};
  seed('workspace',workspace);seed('plans',workspace.plans);
  assert.deepEqual(await requestApi('workspace'),workspace);assert.deepEqual(await requestApi('plans'),workspace.plans);assert.equal(calls,0);
  clearApiReadCache();seed('workspace',workspace);
  assert.deepEqual(await requestApi('workspace'),{fresh:true});assert.equal(calls,1);
  seed('me',{id:999});assert.deepEqual(await requestApi('me'),{fresh:true});assert.equal(calls,2);
 }finally{clearApiReadCache();globalThis.fetch=originalFetch;if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;}
});


test('expired subscriptions show the support dialog and retain access denial without a browser alert',async()=>{
 const old=globalThis.window,events=[];globalThis.window={alert(){throw Error('Unexpected browser alert');},dispatchEvent:event=>events.push({type:event.type,detail:event.detail})};
 try{await assert.rejects(requestApi('workspace','GET',undefined,{fetcher:async()=>response(403,{error:'Subscription has expired.',code:'SUBSCRIPTION_EXPIRED',organizationName:'Fit Fusion'})}),error=>error.status===403&&error.code==='SUBSCRIPTION_EXPIRED');const notices=events.filter(e=>e.type==='gym-message');assert.equal(notices.length,1);assert.equal(notices[0].detail.code,'SUBSCRIPTION_EXPIRED');assert.equal(notices[0].detail.organizationName,'Fit Fusion');assert.equal(events.filter(e=>e.type==='gym-session-expired').length,1);}finally{if(old===undefined)delete globalThis.window;else globalThis.window=old;}
});

test('timed-out writes stay visible and are never retried like background reads',async()=>{const {isTransientConnectionMessage}=await import('../lib/recovery-utils.mjs');for(const method of ['POST','PATCH','DELETE']){let calls=0;await assert.rejects(requestApi('members',method,{name:'Example'},{fetcher:async()=>{calls++;throw Object.assign(new Error('timeout'),{name:'TimeoutError'});}}),error=>error.code==='REQUEST_TIMEOUT'&&!isTransientConnectionMessage(error.message)&&/Check whether it completed/.test(error.message));assert.equal(calls,1);}});
