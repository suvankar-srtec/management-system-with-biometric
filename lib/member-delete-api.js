import {NextResponse} from 'next/server.js';
import {gymWorkspaceScope} from './gym-workspace-scope.mjs';

export async function deleteMemberApi(request,user,sql){
 const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
 const scope=gymWorkspaceScope(user);
 if(!scope)return reply({error:'Organization admin or assigned manager access required'},403);
 if(request.method!=='DELETE')return reply({error:'Method not allowed'},405);
 let body;try{body=await request.json();}catch{return reply({error:'Invalid record'},400);}
 if(!Number.isSafeInteger(body?.id)||body.id<=0)return reply({error:'Invalid record'},400);
 // Archiving retains financial/attendance history. The existing member-change
 // trigger revokes sessions, and member/attendance access checks reject archives.
 const rows=await sql`UPDATE members SET archived_at=now(),status='Inactive'
  WHERE id=${body.id} AND admin_id=${scope.gymId} AND archived_at IS NULL
  AND (${scope.locationId===null} OR location_id=${scope.locationId}) RETURNING id,EXISTS(SELECT 1 FROM biometric_mappings mapping WHERE mapping.member_id=members.id) AS fingerprint_pending`;
 return rows.length?reply({ok:true,...(rows[0].fingerprint_pending?{fingerprintRemovalPending:true}:{})}):reply({error:'Member not found'},404);
}
