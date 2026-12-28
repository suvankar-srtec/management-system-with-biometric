import {DEFAULT_IDENTITY_TYPES,normalizeIdentityType,identityTypeChoices} from './member-identity-types.mjs';
import {sameRequestOrigin} from './request-origin.mjs';
import {boundedJson} from './biometric-events.mjs';
import {canUseFeature} from './organization-access.mjs';
export async function memberIdentityTypesApi(request,user,sql){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(!['admin','manager','superadmin'].includes(user.role)||!canUseFeature(user,'members'))return reply({error:'Member access required'},403);
 const gym=user.role==='superadmin'?Number(new URL(request.url).searchParams.get('adminId')):user.role==='manager'?user.created_by:user.id;
 if(!Number.isSafeInteger(gym)||gym<1)return reply({error:'Select a company'},400);
 if(request.method==='GET'){
  const rows=await sql`SELECT name FROM gym_identity_types WHERE admin_id=${gym} ORDER BY lower(name)`;
  return reply(identityTypeChoices(rows).map(name=>({name})));
 }
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 if(!sameRequestOrigin(request))return reply({error:'Invalid request origin'},403);
 const body=await boundedJson(request,4096),name=normalizeIdentityType(body.name);
 if(!name)return reply({error:'Enter an ID type up to 60 characters'},400);
 const standard=DEFAULT_IDENTITY_TYPES.find(value=>value.toLowerCase()===name.toLowerCase());
 if(standard)return reply({name:standard});
 const [row]=await sql`INSERT INTO gym_identity_types(admin_id,name) SELECT id,${name} FROM users WHERE id=${gym} AND role='admin' AND archived_at IS NULL ON CONFLICT(admin_id,lower(name)) DO UPDATE SET name=gym_identity_types.name RETURNING name`;
 return row?reply(row,201):reply({error:'Company not found'},404);
}
