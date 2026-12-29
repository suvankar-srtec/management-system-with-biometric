import {enrollmentTokenHash,biometricEnrollmentError} from './biometric-enrollment.mjs';
import {organizationCreationError,canUseFeature} from './organization-access.mjs';
import {resolveEmployeeRole} from './employee-roles-api.js';
import {NextResponse} from 'next/server.js';
import {randomBytes} from 'node:crypto';
import {hashPassword} from './password.mjs';
import {normalizeEmail} from './email-otp.mjs';
import {normalizeWhatsAppPhone} from './whatsapp.mjs';
import {resolveGymLocation} from './gym-locations.mjs';
import {publicUser} from './user-profile.mjs';
export async function employeesApi(request,user,sql){
 const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
 const fail=(error,status)=>reply({error},status);
 if(!['admin','manager','superadmin'].includes(user.role))return fail('Access denied',403);
 const gym=user.role==='manager'?user.created_by:user.id,branch=user.role==='manager'?user.location_id:null;
 if(user.role==='manager'&&!branch)return fail('Assigned location required',403);
 if(!['POST','PATCH'].includes(request.method))return fail('Method not allowed',405);
 const body=await request.json();
 if(!canUseFeature(user,body.accountType==='manager'||body.role==='manager'?'managers':'employees'))return fail('This feature is not enabled for your organization.',403);
 if(!['manager','supervisor'].includes(body.role))return fail('Select an employee role',400);
 if(typeof body.name!=='string'||!body.name.trim()||body.name.length>100)return fail('Enter a name',400);
 const phone=normalizeWhatsAppPhone(body.phone,body.country);
 if(!phone)return fail('Invalid phone number',400);
 const email=normalizeEmail(body.email);
 if(body.password)return fail('Employees set their own password through verification',400);
 if(request.method==='POST'){
  if(user.role==='superadmin')return fail('Only organization staff can add employees',403);
  if(body.gymAdminId!==undefined&&Number(body.gymAdminId)!==gym)return fail('Use your own organization',403);
  if(branch&&(body.locationId!==undefined&&Number(body.locationId)!==branch||body.locationName!==undefined&&String(body.locationName).trim().toLowerCase()!==String(user.location_name||'').toLowerCase()))return fail('Use your assigned location',403);
  const designation=await resolveEmployeeRole(sql,gym,body);
  if(!designation)return fail('Select a role belonging to your organization',400);
  body.role=designation.role;
  const accessDenied=organizationCreationError(user,designation.role==='manager'?'manager':designation.name?.toLowerCase()==='trainer'?'trainer':'employee');if(accessDenied)return fail(accessDenied.error,403);if(!canUseFeature(user,designation.role==='manager'?'managers':'employees'))return fail('This feature is not enabled for your organization.',403);
 if(body.accountType==='employee'&&body.role!=='supervisor'||body.accountType==='manager'&&body.role!=='manager')return fail('Select the correct account type',400);
  const location=branch?{id:branch,name:user.location_name}:await resolveGymLocation(sql,gym,body);
  const password=await hashPassword(randomBytes(32).toString('hex'));
  let employee;try{[employee]=await sql`WITH created AS (INSERT INTO users(name,password,role,phone,email,created_by,location_id,employee_role_id,manager_id,public_id) VALUES(${body.name.trim()},${password},${body.role},${phone},${email},${gym},${location.id},${designation.employeeRoleId},${user.role==='manager'&&body.role==='supervisor'?user.id:null},(SELECT pin FROM biometric_enrollments WHERE token_hash=${enrollmentTokenHash(body.biometricEnrollmentToken)} AND admin_id=${gym} AND location_id=${location.id} AND requested_by=${user.id} AND account_prefix=${body.role==='manager'?'MA':designation.name?.toLowerCase()==='trainer'?'TR':'EM'} AND used_at IS NULL AND expires_at>now())) RETURNING *) SELECT created.*,bind_biometric_enrollment(${enrollmentTokenHash(body.biometricEnrollmentToken)},'staff',created.id,${gym},${location.id},${user.id}) AS biometric_enrollment FROM created`;}catch(error){const enrollment=biometricEnrollmentError(error);if(enrollment)return reply(enrollment,409);throw error;}
  return reply(publicUser({...employee,employee_role_name:designation.name,gym_name:user.gym_name,location_name:location.name}),201);
 }
 if(!Number.isInteger(body.id)||body.id<1)return fail('Select an employee',400);
 const [target]=await sql`SELECT * FROM users WHERE id=${body.id} AND role IN ('manager','supervisor') AND archived_at IS NULL AND (${user.role==='superadmin'} OR created_by=${gym}) AND (${!branch} OR location_id=${branch})`;
 if(!target)return fail('Employee not found',404);

 const designation=await resolveEmployeeRole(sql,target.created_by,body);
 if(!designation)return fail('Select a role belonging to your organization',400);
 if(!canUseFeature(user,designation.role==='manager'?'managers':'employees'))return fail('This feature is not enabled for your organization.',403);
 body.role=designation.role;
 const denied=organizationCreationError(user,designation.role==='manager'?'manager':designation.name?.toLowerCase()==='trainer'?'trainer':'employee');if(denied)return fail(denied.error,403);
 if(body.id===user.id&&(body.role!==target.role||designation.employeeRoleId!==(target.employee_role_id??null)))return fail('You cannot change your own role',403);
 if(body.gymAdminId!==undefined&&Number(body.gymAdminId)!==target.created_by)return fail('Use the employee organization',403);
 if(branch&&(body.locationId!==undefined&&Number(body.locationId)!==branch||body.locationName!==undefined&&String(body.locationName).trim().toLowerCase()!==String(user.location_name||'').toLowerCase()))return fail('Use your assigned location',403);
 const location=branch?{id:branch,name:user.location_name}:await resolveGymLocation(sql,target.created_by,body);
 const changed=body.role!==target.role||location.id!==target.location_id||designation.employeeRoleId!==(target.employee_role_id??null);
 const [updated]=await sql`WITH updated AS (
  UPDATE users SET name=${body.name.trim()},phone=${phone},email=${email},role=${body.role},employee_role_id=${designation.employeeRoleId},location_id=${location.id},manager_id=CASE WHEN ${changed} THEN NULL ELSE manager_id END WHERE id=${target.id} AND created_by=${target.created_by} AND role=${target.role} AND location_id=${target.location_id} AND archived_at IS NULL RETURNING *
 ), unlinked AS (
  UPDATE users SET manager_id=NULL WHERE manager_id=${target.id} AND ${changed} AND EXISTS(SELECT 1 FROM updated)
 ), revoked AS (
  DELETE FROM sessions WHERE user_id=${target.id} AND ${changed} AND EXISTS(SELECT 1 FROM updated)
 ) SELECT * FROM updated`;
 if(!updated)return fail('Employee changed. Refresh and try again.',409);
 return reply(publicUser({...updated,employee_role_name:designation.name,gym_name:user.role==='superadmin'?body.gymName:user.gym_name,location_name:location.name}));
}
