import {NextResponse} from 'next/server';
import {database} from '../../../lib/db';
import {loginRoute} from '../../../lib/login-route.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request){
 const started=performance.now();let status=500;
 try{
  const result=await loginRoute(request,database);status=result.status;return result;
 }catch(error){status=503;console.error('login request failed',{name:error.name,code:error.code,reason:/exceeded.*quota|HTTP status 402/i.test(error.message||'')?'DATABASE_QUOTA_EXCEEDED':'SERVICE_UNAVAILABLE'});return NextResponse.json({error:'Sign-in is temporarily unavailable. Please try again later or contact your administrator.',code:'LOGIN_SERVICE_UNAVAILABLE'},{status,headers:{'Cache-Control':'no-store'}});}
 finally{console.info('FITNESS_API_LATENCY '+JSON.stringify({action:'login',method:request.method,status,durationMs:Math.round(performance.now()-started)}));}
}
