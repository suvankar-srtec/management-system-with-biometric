export function deviceDisplayName(value){
 if(typeof value!=='string')throw Error('Invalid device name');
 const cleaned=value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().replace(/\s+/g,' ');
 let result='';for(const char of cleaned){if(Buffer.byteLength(result+char,'utf8')>24)break;result+=char;}
 if(!result)throw Error('Invalid device name');return result;
}
export function validateNameUpdate(value){
 if(!value||!Number.isInteger(value.id)||value.id<1||value.id>2147483647||typeof value.pin!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(value.pin))throw Error('Invalid name update');
 if(value.enabled!==undefined&&typeof value.enabled!=='boolean')throw Error('Invalid member access state');
 return {id:value.id,pin:value.pin,name:deviceDisplayName(value.name),...(value.enabled!==undefined?{enabled:value.enabled}:{})};
}
export function validateNameResults(value=[]){
 if(!Array.isArray(value)||value.length>20)throw Error('Send at most 20 command results');
 return value.map(row=>{if(!row||!Number.isInteger(row.id)||row.id<1||row.id>2147483647||!Number.isInteger(row.returnCode)||Math.abs(row.returnCode)>1000000000)throw Error('Invalid command result');return {id:row.id,returnCode:row.returnCode};});
}
export async function syncDeviceNames(sql,device,results){
 // Reconcile on every sync, including midnight expiry with no profile edit.
 // A new generation prevents an old acknowledgement from confirming new access.
 await sql`INSERT INTO biometric_name_updates(device_id,pin,access_enabled)
  SELECT m.device_id,m.pin,biometric_restore_eligible('member',p.id) FROM biometric_mappings m JOIN members p ON p.id=m.member_id
  WHERE m.device_id=${device.id} AND m.admin_id=${device.admin_id} AND m.location_id=${device.location_id} AND p.admin_id=m.admin_id AND p.location_id=m.location_id AND p.archived_at IS NULL
  ON CONFLICT(device_id,pin) DO UPDATE SET id=DEFAULT,access_enabled=excluded.access_enabled,queued_at=now(),acknowledged_at=NULL,return_code=NULL
  WHERE biometric_name_updates.access_enabled IS DISTINCT FROM excluded.access_enabled`;
 if(results.length)await sql`UPDATE biometric_name_updates q SET acknowledged_at=now(),return_code=r.code FROM jsonb_to_recordset(${JSON.stringify(results.map(row=>({id:row.id,code:row.returnCode})))}::jsonb) AS r(id INTEGER,code INTEGER) WHERE q.id=r.id AND q.device_id=${device.id} AND q.acknowledged_at IS NULL`;
 const rows=await sql`SELECT q.id,q.pin,COALESCE(p.name,u.name) AS name,q.access_enabled FROM biometric_name_updates q JOIN biometric_mappings m ON m.device_id=q.device_id AND m.pin=q.pin LEFT JOIN members p ON p.id=m.member_id LEFT JOIN users u ON u.id=m.user_id WHERE q.device_id=${device.id} AND m.admin_id=${device.admin_id} AND m.location_id=${device.location_id} AND q.acknowledged_at IS NULL AND (${device.member_expiry_guard!==true} OR p.id IS NULL OR biometric_restore_eligible('member',p.id)) AND (p.id IS NOT NULL AND p.archived_at IS NULL OR u.id IS NOT NULL AND u.archived_at IS NULL) ORDER BY q.id LIMIT 20`;
 return rows.map(row=>validateNameUpdate({...row,...(typeof row.access_enabled==='boolean'?{enabled:row.access_enabled}:{})}));
}
