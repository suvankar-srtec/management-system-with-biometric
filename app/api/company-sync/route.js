import {database} from '../../../lib/db';
import {companySyncApi} from '../../../lib/company-sync-api.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request){try{return await companySyncApi(request,database());}catch{return Response.json({error:'Company updates temporarily unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}}
