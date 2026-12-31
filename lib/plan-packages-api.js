import {PLAN_CATEGORIES,normalizePlanCategory} from './plans.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function planPackagesApi(request,user,sql){
 const params=new URL(request.url).searchParams,root=user.role==='superadmin',company=root?Number(params.get('adminId')):user.role==='manager'?user.created_by:user.id;
 if(!['admin','manager','superadmin'].includes(user.role))return reply({error:'Plan access required'},403);
 if(!Number.isSafeInteger(company)||company<1)return reply({error:'Select an organization'},400);
 if(request.method==='GET'){
  const rows=await sql`SELECT name,archived FROM gym_plan_packages WHERE admin_id=${company} UNION ALL SELECT DISTINCT p.category AS name,FALSE AS archived FROM plans p WHERE p.admin_id=${company} AND p.archived=FALSE AND NOT EXISTS(SELECT 1 FROM gym_plan_packages saved WHERE saved.admin_id=p.admin_id AND lower(saved.name)=lower(p.category))`;
  const names=new Map(PLAN_CATEGORIES.map(name=>[name.toLowerCase(),name]));for(const row of rows){if(row.archived)names.delete(row.name.toLowerCase());else names.set(row.name.toLowerCase(),row.name);}return reply([...names.values()].map(name=>({name})));
 }
 if(!['POST','DELETE'].includes(request.method))return reply({error:'Method not allowed'},405);
 if(!root&&user.role!=='admin')return reply({error:'Admin access required'},403);
 const body=await request.json(),name=normalizePlanCategory(body.name);if(!name)return reply({error:'Enter a package name of 1 to 60 characters'},400);
 if(request.method==='POST'){const [row]=await sql`INSERT INTO gym_plan_packages(admin_id,name) SELECT id,${name} FROM users WHERE id=${company} AND role='admin' AND archived_at IS NULL ON CONFLICT(admin_id,lower(name)) DO UPDATE SET archived=FALSE,updated_at=now() RETURNING name`;return row?reply(row,201):reply({error:'Organization not found'},404);}
 const [result]=await sql`WITH removed AS (INSERT INTO gym_plan_packages(admin_id,name,archived) SELECT id,${name},TRUE FROM users WHERE id=${company} AND role='admin' AND archived_at IS NULL ON CONFLICT(admin_id,lower(name)) DO UPDATE SET archived=TRUE,updated_at=now() RETURNING admin_id,name), removed_plans AS (UPDATE plans p SET archived=TRUE FROM removed r WHERE p.admin_id=r.admin_id AND lower(p.category)=lower(r.name) AND p.archived=FALSE RETURNING p.id) SELECT name,(SELECT count(*)::integer FROM removed_plans) AS removed_plans FROM removed`;
 return result?reply({removed:true,...result}):reply({error:'Organization not found'},404);
}
