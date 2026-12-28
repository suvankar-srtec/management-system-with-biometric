import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {attendanceSyncStatusApi} from '../../../lib/attendance-sync-status-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request){
 try{const sql=database(),session=await resolveSessionAccess(request,sql);
  if(session.error)return Response.json({error:session.error},{status:session.status});
  return await attendanceSyncStatusApi(request,session.user,sql);
 }catch{return Response.json({error:'Attendance sync status unavailable'},{status:503});}
}
