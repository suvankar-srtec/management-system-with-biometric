import {database} from '../../../lib/db';
import {resolveSessionAccess} from '../../../lib/session-read-api.js';
import {deviceDiscoveryApi} from '../../../lib/device-discovery-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request){
 try{
  const sql=database(),session=await resolveSessionAccess(request,sql);
  if(session.error)return Response.json({error:session.error},{status:session.status,headers:{'Cache-Control':'no-store'}});
  return await deviceDiscoveryApi(request,session.user,sql);
 }catch{return Response.json({error:'Unable to detect devices. Please retry.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
