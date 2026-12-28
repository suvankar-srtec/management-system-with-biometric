export const DEVICE_SYNC_EVENT='membership-device-sync';
export const SYNC_TOAST_DURATION=5000;
let sequence=0;
export function notifyDeviceSync(action,details){
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(DEVICE_SYNC_EVENT,{detail:{action,...details}}));
}
export function beginDeviceSync(details){
 const id='device-sync-'+Date.now()+'-'+(++sequence);notifyDeviceSync('begin',{id,...details});return id;
}
export function transferProgress(ids,transfers){
 const selected=new Map(transfers.map(row=>[String(row.id),row.status]));
 const statuses=ids.map(id=>selected.get(String(id))),copied=statuses.filter(status=>status==='Copied').length,cancelled=statuses.filter(status=>status==='Cancelled').length;
 const complete=ids.length>0&&copied+cancelled===ids.length;
 const message=complete?(cancelled?'Sync finished with cancellations':'Sync complete'):statuses.includes('Retrying')?'Retrying device connection':statuses.includes('Copying')?'Copying to destination':statuses.includes('Waiting for destination')?'Waiting for destination':'Reading source device';
 return {total:ids.length,copied,cancelled,complete,message};
}
