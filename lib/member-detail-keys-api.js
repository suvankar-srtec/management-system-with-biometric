import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {canUseFeature} from './organization-access.mjs';
import {normalizeDetailKey} from './member-detail-keys.mjs';
export async function memberDetailKeysApi(request,user,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!['admin','manager','superadmin'].includes(user.role)||!canUseFeature(user,'members'))return reply({error:'Member access required'},403);
 const gym=user.role==='superadmin'?Number(new URL(request.url).searchParams.get('adminId')):user.role==='manager'?user.created_by:user.id;
 if(!Number.isSafeInteger(gym)||gym<1)return reply({error:'Select a company'},400);
 if(request.method==='GET')return reply(await sql`SELECT name FROM gym_member_detail_keys WHERE admin_id=${gym} ORDER BY id`);
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 if(!sameRequestOrigin(request))return reply({error:'Invalid request origin'},403);
 const body=await boundedJson(request,4096),name=normalizeDetailKey(body.name);
 if(!name)return reply({error:'Enter a key up to 80 characters'},400);
 const [row]=await sql`INSERT INTO gym_member_detail_keys(admin_id,name) SELECT id,${name} FROM users WHERE id=${gym} AND role='admin' AND archived_at IS NULL ON CONFLICT(admin_id,lower(name)) DO UPDATE SET name=gym_member_detail_keys.name RETURNING name`;
 return row?reply(row,201):reply({error:'Company not found'},404);
}
