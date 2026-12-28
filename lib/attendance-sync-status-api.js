import {attendanceEnabled} from './organization-access.mjs';
import {readerConnectionStatus} from './biometric-connection-status.mjs';
export async function attendanceSyncStatusApi(request,user,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!['admin','superadmin'].includes(user.role)||!attendanceEnabled(user,'biometric'))return reply({error:'Administrator access required'},403);
 let cursors={};try{const raw=new URL(request.url).searchParams.get('cursors');if(raw&&raw.length>6000)throw Error();cursors=raw?JSON.parse(raw):{};if(!cursors||Array.isArray(cursors)||typeof cursors!=='object'||Object.keys(cursors).length>100||Object.entries(cursors).some(([id,value])=>!/^\d{1,10}$/.test(id)||typeof value!=='string'||!/^\d{1,19}$/.test(value)||BigInt(value)>9223372036854775807n))throw Error();}catch{return reply({error:'Invalid sync cursors'},400);}
 const rows=await sql`SELECT d.id,d.name,d.enabled,d.device_contact_at,d.last_seen_at,d.token_hash,d.receiver_registered_hash,
  COALESCE(latest.id,0)::text AS cursor,COALESCE(batch.received,0)::int AS received,COALESCE(batch.synced,0)::int AS synced
  FROM biometric_devices d
  LEFT JOIN LATERAL (SELECT max(id) AS id FROM biometric_events WHERE device_id=d.id AND admin_id=d.admin_id) latest ON TRUE
  LEFT JOIN LATERAL (SELECT count(*) AS received,count(*) FILTER(WHERE received_at<=d.last_seen_at) AS synced FROM biometric_events WHERE device_id=d.id AND admin_id=d.admin_id AND id>COALESCE((${JSON.stringify(cursors)}::jsonb->>d.id::text)::bigint,COALESCE(latest.id,0))) batch ON TRUE
  WHERE d.enabled=TRUE AND d.released_at IS NULL AND (${user.role==='superadmin'} OR d.admin_id=${user.id}) ORDER BY d.id`;
 return reply({devices:rows.map(row=>({id:row.id,name:row.name,connected:readerConnectionStatus(row)==='Connected',cursor:row.cursor,received:row.received,synced:row.synced}))});
}
