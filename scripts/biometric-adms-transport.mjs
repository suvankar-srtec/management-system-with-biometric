import {randomInt,randomBytes} from 'node:crypto';
import {templateSnapshot,snapshotDigest} from '../lib/biometric-template-vault.mjs';

export function createAdmsTransport({serial,timeout=90000,quiet=2000,onStatus=()=>{},now=Date.now}){
 let operation=null,closed=false,preparedRemoval=null;
 const commands=new Map();
 const status=phase=>onStatus({phase,pin:operation?.pin});
 function finish(error){if(!operation)return;const current=operation;operation=null;clearTimeout(current.timer);clearTimeout(current.quietTimer);commands.clear();if(error)current.reject(error);else current.resolve(current.records);}
 function settled(){if(!operation||[...commands.values()].some(command=>command.code===null))return;clearTimeout(operation.quietTimer);operation.quietTimer=setTimeout(()=>{if(!operation)return;const failed=[...commands.values()].some(command=>command.code!==0);const absent=operation.allowMissingFinger&&operation.records.length===0&&[...commands.values()].some(command=>command.text===`DATA QUERY USERINFO PIN=${operation.pin}`&&command.code===0);finish(failed&&!absent?Error('ADMS_COMMAND_REJECTED'):undefined);},[...commands.values()].every(command=>!command.text.startsWith('DATA QUERY '))?0:quiet);}
 function run(pin,texts,{allowMissingFinger=false}={}){
  if(closed||operation)return Promise.reject(Error('ADMS_TRANSPORT_BUSY'));
  return new Promise((resolve,reject)=>{
   operation={pin,allowMissingFinger,records:[],resolve,reject,timer:setTimeout(()=>finish(Error('ADMS_DEVICE_TIMEOUT')),timeout)};
   for(const text of texts){let id;do{id=randomInt(2000000000,2100000000);}while(commands.has(id));commands.set(id,{text,sent:false,code:null});}
  });
 }
 const safe=value=>{if(typeof value!=='string'||/[\x00-\x1f\x7f]/.test(value))throw Error('INVALID_ADMS_FIELD');return value;};
 const fields=line=>Object.fromEntries([...line.matchAll(/(?:^|\s)([A-Za-z][A-Za-z0-9]*)=([^\t\r\n]*)/g)].map(match=>[match[1].toLowerCase(),match[2]]));
 async function exported(pin,allowInactiveMember=false){
  status('querying-device');
  const records=await run(pin,[`DATA QUERY USERINFO PIN=${pin}`,`DATA QUERY FINGERTMP PIN=${pin}`],{allowMissingFinger:true});
  const users=records.filter(row=>row.type==='user');
  if(users.length===0){if(records.some(row=>row.type==='finger'))throw Error('ADMS_USER_QUERY_INCONSISTENT');return {ok:true,exists:false,snapshot:null};}
  if(users.length!==1)throw Error('ADMS_USER_QUERY_INCONSISTENT');
  const fingers=new Map();
  for(const {fields:f} of records.filter(row=>row.type==='finger')){
   const finger={index:Number(f.fid??f.fingerid),flag:Number(f.valid??1),length:(f.tmp||'').length,template:f.tmp||''};
   if(!Number.isInteger(finger.index)||finger.index<0||finger.index>9)throw Error('ADMS_FINGERPRINT_INDEX_INVALID');
   if(![0,1,3].includes(finger.flag))throw Error('ADMS_FINGERPRINT_FLAG_INVALID');
   if(!finger.template)throw Error('ADMS_FINGERPRINT_DATA_MISSING');
   if(finger.length>32768||!/^[A-Za-z0-9+/=]+$/.test(finger.template))throw Error('ADMS_FINGERPRINT_ENCODING_INVALID');
   if(fingers.has(finger.index)&&JSON.stringify(fingers.get(finger.index))!==JSON.stringify(finger))throw Error('ADMS_FINGERPRINT_QUERY_CONFLICT');
   fingers.set(finger.index,finger);
  }
  const u=users[0].fields,privilege=Number(u.pri??u.privilege);
  if(privilege!==0&&!(allowInactiveMember&&pin.startsWith('ME-')&&privilege===1))throw Error('PRIVILEGED_DEVICE_USER');
  const card=u.card||u.cardno||'0';if(!/^\d{1,32}$/.test(card))throw Error('UNSUPPORTED_DEVICE_CARD');
  const snapshot=templateSnapshot({format:'zk-finger-vx10',serial,pin,profile:{name:u.name||'',password:u.passwd||u.password||'',card:BigInt(card).toString(),privilege:0,enabled:true},fingers:[...fingers.values()]},{serial,pin});
  return {ok:true,exists:true,snapshot};
 }
 return {
  next(){const pending=[...commands].filter(([,command])=>!command.sent);if(!pending.length)return null;for(const [,command]of pending)command.sent=true;return pending.map(([id,command])=>`C:${id}:${command.text}\n`).join('');},
  acknowledge(id,code,command){const item=commands.get(id);if(!item||!item.sent||item.code!==null||!['DATA',item.text.split(' ').slice(0,2).join(' ')].includes(command))return false;item.code=code;if(code!==0&&!(code===-10&&operation.allowMissingFinger&&item.text===`DATA QUERY FINGERTMP PIN=${operation.pin}`))finish(Error('ADMS_COMMAND_REJECTED'));else settled();return true;},
  observing(){return !!operation||!!preparedRemoval&&now()<preparedRemoval.expires;},
  observe(line,table){if(!operation){preparedRemoval=null;return;}if(line.length>70000)return;if(!/^(USER|USERINFO|FP|FINGERTMP)\s/.test(line)&&['USERINFO','USER','FINGERTMP','FP'].includes(table))line=table+' '+line;const match=/^(USER|USERINFO|FP|FINGERTMP)\s+(.*)$/.exec(line);if(!match)return;const row=fields(match[2]),rawPin=/\bPIN=([A-Za-z0-9_-]+)(?=\s|$)/i.exec(match[2])?.[1];if(rawPin===operation.pin&&row.pin!==operation.pin)return finish(Error('ADMS_QUERY_UNSUPPORTED'));if(row.pin!==operation.pin)return;const type=/^(USER|USERINFO)$/.test(match[1])?'user':'finger';if(operation.records.length>=11)return finish(Error('ADMS_QUERY_TOO_LARGE'));operation.records.push({type,fields:row});settled();},
  stop(){preparedRemoval=null;closed=true;finish(Error('ADMS_TRANSPORT_STOPPED'));},
  cancel(){preparedRemoval=null;finish(Error('ADMS_OPERATION_CANCELLED'));},
  async invoke(input){
   if(input.serial!==serial||!/^[A-Za-z0-9_-]{1,64}$/.test(input.pin||''))throw Error('INVALID_ADMS_TARGET');
   const {pin}=input;
   if(['inspect-access','set-member-validity'].includes(input.action)){
    if(input.action==='set-member-validity'){
     const date=value=>typeof value==='string'&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
     if(!pin.startsWith('ME-')||!date(input.from)||!date(input.to)||input.from>input.to)throw Error('INVALID_MEMBER_VALIDITY');
     const existing=await run(pin,[`DATA QUERY USERINFO PIN=${pin}`]),users=existing.filter(row=>row.type==='user');if(users.length!==1)throw Error('DEVICE_MEMBER_NOT_FOUND');if(!['0','1'].includes(users[0].fields.pri??users[0].fields.privilege))throw Error('PRIVILEGED_DEVICE_USER');
     await run(pin,[`DATA UPDATE USERINFO PIN=${pin}\tPri=0\tValid=1\tStartDatetime=${input.from} 00:00:00\tEndDatetime=${input.to} 23:59:59`]);
    }
    const records=await run(pin,[`DATA QUERY USERINFO PIN=${pin}`]);
    const users=records.filter(row=>row.type==='user');if(users.length>1)throw Error('ADMS_USER_QUERY_INCONSISTENT');
    const fields=users[0]?.fields||{},allowed=['valid','validcount','vaildcount','pri','privilege','enable','enabled','disable','disabled','grp','group','tz','verifymode','startdatetime','enddatetime','startdate','enddate','expiredtime','userextfmt'];
    return {exists:users.length===1,settings:Object.fromEntries(allowed.filter(key=>Object.hasOwn(fields,key)).map(key=>[key,String(fields[key]).slice(0,100)]))};
   }

   const prepared=preparedRemoval;preparedRemoval=null;
   if(input.action==='export'){
    const result=await exported(pin,input.allowInactiveMember===true);
    if(result.exists){const receipt=randomBytes(32).toString('hex');preparedRemoval={pin,digest:snapshotDigest(result.snapshot),receipt,expires:now()+5000};return {...result,removalReceipt:receipt};}
    return result;
   }
   const saved=templateSnapshot(input.snapshot,{serial,pin});
   if(!saved.profile.enabled)throw Error('DISABLED_DEVICE_USER');
   // Reuse only this transport's immediately preceding, confirmed export. A slow
   // backup, another operation, cancellation or unsolicited update forces a query.
   const current=input.action==='remove'&&prepared?.pin===pin&&prepared.receipt===input.removalReceipt&&now()<prepared.expires&&prepared.digest===snapshotDigest(saved)
    ?{exists:true,snapshot:saved}:await exported(pin,input.allowInactiveMember===true);
   if(input.action==='restore'){
    if(current.exists&&snapshotDigest(current.snapshot)===snapshotDigest(saved)&&input.allowInactiveMember!==true){status('restoration-confirmed');return {ok:true,restored:true};}
    if(current.exists){
     const existing=current.snapshot;
     if(existing.profile.privilege!==0||existing.fingers.some(finger=>!saved.fingers.some(old=>old.index===finger.index&&old.flag===finger.flag&&old.template===finger.template)))throw Error('DEVICE_USER_CONFLICT');
    }
    status('restoring-user');
    await run(pin,[`DATA UPDATE USERINFO PIN=${pin}\tName=${safe(saved.profile.name)}\tPri=0\tPasswd=${safe(saved.profile.password)}\tCard=${safe(saved.profile.card)}\tValid=0\tStartDatetime=0\tEndDatetime=0`]);
    status('restoring-fingerprint');
    if(saved.fingers.length)await run(pin,saved.fingers.map(f=>`DATA UPDATE FINGERTMP PIN=${pin}\tFID=${f.index}\tSize=${f.template.length}\tValid=${f.flag}\tTMP=${f.template}`));
    status('verifying-restoration');
    const verified=await exported(pin,input.allowInactiveMember===true);
    if(!verified.exists||snapshotDigest(verified.snapshot)!==snapshotDigest(saved))throw Error('DEVICE_RESTORE_NOT_CONFIRMED');
    status('restoration-confirmed');return {ok:true,restored:true};
   }
   if(input.action==='remove'){
    if(current.exists){if(snapshotDigest(current.snapshot)!==snapshotDigest(saved))throw Error('DEVICE_USER_CHANGED');await run(pin,[`DATA DELETE USERINFO PIN=${pin}`]);}
    if((await exported(pin)).exists)throw Error('DEVICE_DELETE_NOT_CONFIRMED');
    return {ok:true,removed:true};
   }
   throw Error('INVALID_ADMS_OPERATION');
  }
 };
}
