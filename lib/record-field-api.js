import {resolveEmployeeRole} from './employee-roles-api.js';
import {memberFormPolicy} from './member-form-policy.mjs';
import {memberBasicRequirements} from './member-basic-info.mjs';
import {normalizeEmail} from './email-otp.mjs';
import {normalizeWhatsAppPhone} from './whatsapp.mjs';
import {ageFromDateOfBirth,normalizeMemberPhone} from './members.mjs';
import {normalizeMemberAdditionalInfo} from './member-additional-info.mjs';
import {normalizeIdentityType} from './member-identity-types.mjs';
import {canUseFeature,normalizeOrganizationAccess,organizationRoleEnabled} from './organization-access.mjs';
import {resolveGymLocation} from './gym-locations.mjs';
import {normalizeSubscription} from './gym-subscription.mjs';
import {enrollmentTokenHash} from './biometric-enrollment.mjs';
import {priceMemberPlans} from './member-plan-items.mjs';
import {canUpgradePlan,updateMemberWithUpgrade} from './member-upgrade.mjs';
import {isMainSuperadmin} from './user-permissions.mjs';
import {publicUser} from './user-profile.mjs';
import {hashPassword,tokenHash} from './password.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const invalid=message=>Object.assign(new Error(message),{fieldValidation:true});
function text(value,label,max=100,required=false){if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)||required&&!value.trim())throw invalid('Enter a valid '+label);return value.trim();}
const subscriptionFields={subscriptionFrom:'valid_from',subscriptionUntil:'valid_until',memberLimit:'member_limit',managerLimit:'manager_limit',supervisorLimit:'supervisor_limit',branchLimit:'branch_limit'};
export async function recordFieldApi(body,actor,sql,{sessionToken=''}={}){
 if(!['admin','manager','superadmin'].includes(actor.role))return reply({error:'Edit access required'},403);
 if(!body||typeof body!=='object'||Array.isArray(body)||!Object.hasOwn(body,'value'))return reply({error:'Enter a field value'},400);
 const {record,id,field,value}=body;
 if(!['member','user'].includes(record)||!Number.isSafeInteger(id)||id<1||id>2147483647||typeof field!=='string')return reply({error:'Invalid record'},400);
 const root=actor.role==='superadmin',company=actor.role==='manager'?actor.created_by:actor.id,branch=actor.role==='manager'?actor.location_id:null;
 if(actor.role==='manager'&&!Number.isSafeInteger(branch))return reply({error:'Assigned location required'},403);
 if(record==='member'){
  if(!canUseFeature(actor,'members'))return reply({error:'Member management is not enabled'},403);
  const [target]=await sql`SELECT id,admin_id,location_id,name,phone,email,gender,to_char(dob,'YYYY-MM-DD') AS dob,age,address,status,plan_id,trainer_id,identity_type,identity_number,(SELECT organization_access FROM users WHERE id=members.admin_id) AS member_organization_access FROM members WHERE id=${id} AND archived_at IS NULL AND (${root} OR admin_id=${company}) AND (${!branch} OR location_id=${branch})`;
  if(!target)return reply({error:'Member not found'},404);
  const patch={},required=memberBasicRequirements(root?{organization_access:target.member_organization_access}:actor);
  const formPolicy=memberFormPolicy(root?{organization_access:target.member_organization_access}:actor),section=['identity','motherName','fatherName','profilePicture','additionalInfo'].includes(field)?'additional':field==='membership'?'plan':null;
  if(section&&!formPolicy[section].enabled)return reply({error:'This member section is disabled'},403);
  if(section==='additional'&&formPolicy.additional.required[field]&&(value===null||value===''||field==='additionalInfo'&&!value?.length))throw invalid('This field is required');
  if(['name','motherName','fatherName','address'].includes(field)){const column={motherName:'mother_name',fatherName:'father_name'}[field]||field;patch[column]=text(value,field==='address'?'address':'name',field==='address'?1000:100,required[field]===true);}
  else if(field==='email'){patch.email=normalizeEmail(value);if(required.email&&!patch.email)throw invalid('Enter an email address');}
  else if(field==='phone'){const phone=normalizeMemberPhone(value?.phone,value?.country);if(phone===null||required.phone&&!phone)throw invalid('Enter a valid phone number');patch.phone=phone;}
  else if(field==='dob'){if(target.dob&&target.dob!==value)return reply({error:'Date of birth cannot be changed once saved'},409);if(!value&&!required.dob)patch.dob=null;else{const age=ageFromDateOfBirth(value);if(age===null||age<1||age>120)throw invalid('Select a valid date of birth (age 1 to 120)');Object.assign(patch,{dob:value,age});}}
  else if(field==='age'){if(target.dob)return reply({error:'Age is calculated from date of birth'},409);const age=value===''||value==null?null:Number(value);if(age===null?required.age:!Number.isInteger(age)||age<1||age>120)throw invalid('Enter a valid age (1 to 120)');patch.age=age;}
  else if(field==='gender'){if(target.gender&&target.gender!==value)return reply({error:'Gender cannot be changed once saved'},409);if((required.gender||value)&&!['Male','Female','Other'].includes(value))throw invalid('Select a gender');patch.gender=value||null;}
  else if(field==='identity'){const type=value?.type===''?'':normalizeIdentityType(value?.type),number=text(value?.number??'','ID number',100);if(type===null||type===undefined||!type&&number)throw invalid('Select an ID type');if(type&&!number||formPolicy.additional.required.identityNumber&&!number)throw invalid('Enter the selected ID number');if(formPolicy.additional.required.identityType&&!type)throw invalid('Select an ID type');Object.assign(patch,{identity_type:type,identity_number:number});}
  else if(field==='additionalInfo'){const normalized=normalizeMemberAdditionalInfo(value);if(normalized.error)throw invalid(normalized.error);patch.additional_info=normalized.rows;}
  else if(field==='trainerId'){const trainer=value===''||value===null?null:Number(value);if(trainer!==null){if(!Number.isSafeInteger(trainer)||trainer<1)throw invalid('Select a valid trainer');const rows=await sql`SELECT u.id FROM users u JOIN employee_roles r ON r.id=u.employee_role_id WHERE u.id=${trainer} AND u.created_by=${target.admin_id} AND u.location_id=${target.location_id} AND u.role='supervisor' AND lower(r.name)='trainer' AND u.archived_at IS NULL`;if(!rows.length)throw invalid('Select a trainer in this branch');}patch.trainer_id=trainer;}
  else if(field==='profilePicture'){
   const {normalizeMemberPicture}=await import('./member-picture.mjs');const picture=await normalizeMemberPicture(value);
   const rows=picture===null?await sql`DELETE FROM member_pictures WHERE member_id IN(SELECT id FROM members WHERE id=${id} AND archived_at IS NULL AND admin_id=${target.admin_id} AND location_id=${target.location_id}) RETURNING member_id`:await sql`INSERT INTO member_pictures(member_id,data) SELECT id,${picture} FROM members WHERE id=${id} AND archived_at IS NULL AND admin_id=${target.admin_id} AND location_id=${target.location_id} ON CONFLICT(member_id) DO UPDATE SET data=excluded.data RETURNING member_id`;
   if(picture!==null&&!rows.length)return reply({error:'Member changed. Reload and retry.'},409);return reply({saved:true,field});
  }else if(field==='biometricEnrollment'){
   if(!canUseFeature(actor,'biometric'))return reply({error:'Biometric registration is not enabled'},403);
   const hash=enrollmentTokenHash(value);if(!hash)throw invalid('Verify biometric registration first');
   await sql`SELECT bind_biometric_enrollment(${hash},'member',${id},${target.admin_id},${target.location_id},${actor.id})`;
   return reply({saved:true,field});
  }else if(field==='membership'){
   if(!canUseFeature(actor,'payments'))return reply({error:'Membership changes are not enabled'},403);
   const [existing]=await sql`SELECT m.id,m.admin_id,m.location_id,m.plan_id,to_char(m.dob,'YYYY-MM-DD') AS dob,COALESCE((SELECT plan_items FROM membership_assignments WHERE member_id=m.id AND superseded_by IS NULL ORDER BY id DESC LIMIT 1),'[]'::jsonb) AS current_plan_items,COALESCE((SELECT custom_fields FROM membership_assignments WHERE member_id=m.id AND superseded_by IS NULL ORDER BY id DESC LIMIT 1),'[]'::jsonb) AS current_custom_fields,GREATEST(COALESCE((SELECT amount FROM plans WHERE id=m.plan_id),0),COALESCE((SELECT (amount-COALESCE(addon_amount,0))/COALESCE(duration_months,1) FROM membership_assignments WHERE member_id=m.id AND superseded_by IS NULL ORDER BY id DESC LIMIT 1),0)) AS current_plan_amount FROM members m WHERE m.id=${id} AND m.admin_id=${target.admin_id} AND m.location_id=${target.location_id} AND m.archived_at IS NULL`;
   if(!existing)return reply({error:'Member changed. Reload and retry.'},409);
   const [plan]=await sql`SELECT id,name,amount,duration_days,archived FROM plans WHERE id=${Number(value?.planId)||0} AND admin_id=${target.admin_id}`;
   if(!canUpgradePlan(existing.plan_id,existing.current_plan_items?.[0]?.amount??existing.current_plan_amount,plan))return reply({error:'Select the current plan or a higher-priced plan'},409);
   const priced=await priceMemberPlans(sql,target.admin_id,value?.planItems,{primaryId:Number(value?.planId),existing:existing.current_plan_items});if(priced.error)throw invalid(priced.error);
   const rows=await updateMemberWithUpgrade(sql,{user:actor,gymId:company,branch,existing,member:{...priced,planId:Number(value.planId),discountAmount:priced.discountTotal,dob:existing.dob,name:'',phone:'',gender:'Male',age:null,address:'',height:null,weight:null,interestedArea:'',status:'Active'},location:{id:target.location_id},picture:null,photoChanged:false,preserveProfile:true});
   return rows.length?reply({saved:true,field}):reply({error:'Membership changed or the amount would be lower than payments already received. Reload and retry.'},409);
  }else return reply({error:'This member field cannot be edited'},400);
  const encoded=JSON.stringify(patch);
  const rows=await sql`WITH updated AS (UPDATE members m SET (name,email,phone,gender,dob,age,address,mother_name,father_name,identity_type,identity_number,additional_info,trainer_id)=(SELECT p.name,p.email,p.phone,p.gender,p.dob,p.age,p.address,p.mother_name,p.father_name,p.identity_type,p.identity_number,p.additional_info,p.trainer_id FROM jsonb_populate_record(m,${encoded}::jsonb) p) WHERE id=${id} AND admin_id=${target.admin_id} AND location_id=${target.location_id} AND archived_at IS NULL RETURNING id),saved_keys AS (INSERT INTO gym_member_detail_keys(admin_id,name) SELECT ${target.admin_id},item->>'key' FROM updated CROSS JOIN LATERAL jsonb_array_elements(${JSON.stringify(patch.additional_info||[])}::jsonb) item WHERE TRUE ON CONFLICT(admin_id,lower(name)) DO NOTHING) SELECT id FROM updated`;
  return rows.length?reply({saved:true,field}):reply({error:'Member changed. Reload and retry.'},409);
 }
 const [target]=await sql`SELECT id,public_id,role,created_by,location_id,employee_role_id,name,phone,email,gym_gst_number,gym_gst_rate FROM users WHERE id=${id} AND archived_at IS NULL AND (${root} OR role IN('manager','supervisor') AND created_by=${company}) AND (${!branch} OR location_id=${branch})`;
 if(!target)return reply({error:'User not found'},404);
 if(target.role==='superadmin'&&!isMainSuperadmin(publicUser(actor))&&target.id!==actor.id)return reply({error:'Only sp00 can manage this account'},403);
 if(!root&&!canUseFeature(actor,target.role==='manager'?'managers':'employees'))return reply({error:'This management feature is not enabled'},403);
 const admin=target.role==='admin',patch={};let changedScope=false,passwordChanged=false;
 if(field==='name')patch.name=text(value,'name',100,true);
 else if(field==='email')patch.email=normalizeEmail(value);
 else if(field==='phone'||field==='gymPhone'){
  if(field==='gymPhone'&&!admin)return reply({error:'Organization field unavailable'},400);
  const phone=target.role==='superadmin'&&value?.phone===''?'':normalizeWhatsAppPhone(value?.phone,value?.country);if(phone===null)throw invalid('Enter a valid phone number');patch.phone=phone;if(admin)patch.gym_phone=phone;
 }else if(field==='password'){
  if(target.role!=='superadmin')return reply({error:'Use the dedicated password reset action'},403);
  if(typeof value!=='string'||!value)throw invalid('Enter a password');patch.password=await hashPassword(value);passwordChanged=true;
 }else if(field==='employeeRole'){
  if(!['manager','supervisor'].includes(target.role))throw invalid('Select a staff department');
  const designation=typeof value==='string'&&value.startsWith('department:')?await resolveEmployeeRole(sql,target.created_by,{employeeRoleId:value.slice(11)}):['manager','supervisor','trainer'].includes(value)?await resolveEmployeeRole(sql,target.created_by,{role:value==='manager'?'manager':'supervisor',employeeRoleName:value==='trainer'?'Trainer':null}):null;
  if(!designation)throw invalid('Select a department belonging to this organization');
  const selected=designation.role==='manager'?'manager':designation.name?.toLowerCase()==='trainer'?'trainer':'employee';
  if(!organizationRoleEnabled(actor,selected)||!canUseFeature(actor,designation.role==='manager'?'managers':'employees'))return reply({error:'This department access is not enabled'},403);
  changedScope=designation.role!==target.role||designation.employeeRoleId!==(target.employee_role_id??null);if(id===actor.id&&changedScope)return reply({error:'You cannot change your own role'},403);patch.role=designation.role;patch.employee_role_id=designation.employeeRoleId;
 }else if(field==='locationName'){
  if(!['manager','supervisor'].includes(target.role))throw invalid('This location cannot be edited');
  if(branch)return reply({error:'Use your assigned location'},403);
  const location=await resolveGymLocation(sql,target.created_by,{locationName:value});if(branch&&location.id!==branch)return reply({error:'Use your assigned location'},403);patch.location_id=location.id;changedScope=location.id!==target.location_id;
 }else if(admin&&root&&Object.hasOwn(subscriptionFields,field)){
  const [stored]=await sql`SELECT to_char(valid_from,'YYYY-MM-DD') AS "subscriptionFrom",to_char(valid_until,'YYYY-MM-DD') AS "subscriptionUntil",member_limit AS "memberLimit",manager_limit AS "managerLimit",supervisor_limit AS "supervisorLimit",branch_limit AS "branchLimit" FROM gym_subscriptions WHERE admin_id=${id}`;
  const normalized=normalizeSubscription({...stored,[field]:value});
  await sql`INSERT INTO gym_subscriptions(admin_id,valid_from,valid_until,member_limit,manager_limit,supervisor_limit,branch_limit) VALUES(${id},${normalized.validFrom}::date,${normalized.validUntil}::date,${normalized.memberLimit},${normalized.managerLimit},${normalized.supervisorLimit},${normalized.branchLimit}) ON CONFLICT(admin_id) DO UPDATE SET valid_from=CASE WHEN ${field==='subscriptionFrom'} THEN excluded.valid_from ELSE gym_subscriptions.valid_from END,valid_until=CASE WHEN ${field==='subscriptionUntil'} THEN excluded.valid_until ELSE gym_subscriptions.valid_until END,member_limit=CASE WHEN ${field==='memberLimit'} THEN excluded.member_limit ELSE gym_subscriptions.member_limit END,manager_limit=CASE WHEN ${field==='managerLimit'} THEN excluded.manager_limit ELSE gym_subscriptions.manager_limit END,supervisor_limit=CASE WHEN ${field==='supervisorLimit'} THEN excluded.supervisor_limit ELSE gym_subscriptions.supervisor_limit END,branch_limit=CASE WHEN ${field==='branchLimit'} THEN excluded.branch_limit ELSE gym_subscriptions.branch_limit END`;
  return reply({saved:true,field});
 }else if(admin&&root){
  if(field==='organizationAccess')patch.organization_access=normalizeOrganizationAccess(value);
  else if(field==='gymName')patch.gym_name=text(value,'organization name',100,true);
  else if(field==='gymAddress')patch.gym_address=text(value,'organization address',400,true);
  else if(field==='gymLogo'){const {normalizeMemberPicture}=await import('./member-picture.mjs');const picture=await normalizeMemberPicture(value);if(!picture)throw invalid('Upload an organization logo');patch.gym_logo='data:image/jpeg;base64,'+picture;}
  else if(field==='gymWebsite'){let url=text(value,'website',250);if(url){if(!/^https?:\/\//i.test(url))url='https://'+url;let parsed;try{parsed=new URL(url);}catch{throw invalid('Enter a valid website');}if(!['http:','https:'].includes(parsed.protocol)||!parsed.hostname.includes('.')||parsed.username||parsed.password||url.length>250)throw invalid('Enter a valid website');url=parsed.href;}patch.gym_website=url;}
  else if(field==='gymGstNumber'){const number=text(value,'GST number',15).toUpperCase();if(number&&!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(number))throw invalid('Enter a valid 15-character GST number');if(!number&&Number(target.gym_gst_rate)>0)throw invalid('Set GST percentage to zero before clearing the GST number');patch.gym_gst_number=number;}
  else if(field==='gymGstRate'){const rate=Number(value);if(!Number.isFinite(rate)||rate<0||rate>100)throw invalid('Enter a GST percentage between 0 and 100');if(rate&&!target.gym_gst_number)throw invalid('Enter a GST number before setting its percentage');patch.gym_gst_rate=rate;}
  else return reply({error:'This organization field cannot be edited'},400);
 }else return reply({error:'This user field cannot be edited'},400);
 if(changedScope)patch.manager_id=null;
 const encoded=JSON.stringify(patch),currentHash=tokenHash(sessionToken);
 const rows=await sql`WITH updated AS (UPDATE users u SET (role,name,email,phone,gym_phone,gym_name,gym_address,gym_website,gym_logo,gym_gst_number,gym_gst_rate,organization_access,password,employee_role_id,location_id,manager_id)=(SELECT p.role,p.name,p.email,p.phone,p.gym_phone,p.gym_name,p.gym_address,p.gym_website,p.gym_logo,p.gym_gst_number,p.gym_gst_rate,p.organization_access,p.password,p.employee_role_id,p.location_id,p.manager_id FROM jsonb_populate_record(u,${encoded}::jsonb) p) WHERE id=${id} AND role=${target.role} AND created_by IS NOT DISTINCT FROM ${target.created_by} AND location_id IS NOT DISTINCT FROM ${target.location_id} AND archived_at IS NULL RETURNING id),unlinked AS (UPDATE users SET manager_id=NULL WHERE manager_id=${id} AND ${changedScope} AND EXISTS(SELECT 1 FROM updated)),revoked AS (DELETE FROM sessions WHERE user_id=${id} AND ${changedScope||passwordChanged} AND (${changedScope} OR token_hash<>${currentHash}) AND EXISTS(SELECT 1 FROM updated)) SELECT id FROM updated`;
 return rows.length?reply({saved:true,field}):reply({error:'User changed. Reload and retry.'},409);
}
