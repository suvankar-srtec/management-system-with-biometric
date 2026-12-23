import {database} from '../../../lib/db';
import {receiverRegistryApi} from '../../../lib/biometric-receiver-registry-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request){try{return await receiverRegistryApi(request,database());}catch{return Response.json({error:'Receiver registration unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}}
export const GET=handle;
export const POST=handle;
