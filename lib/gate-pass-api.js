import {staffTokenFromQr} from './staff-pass.mjs';
import {canUseFeature,attendanceEnabled} from './organization-access.mjs';
import {memberWebsiteUrl,sendMemberWelcomeEmail} from './member-welcome-email.mjs';
import {scanStaffPass} from './staff-pass-api.js';
import {recordGymScan} from './admin-recent-activity.js';
import {randomBytes} from 'node:crypto';
import {NextResponse} from 'next/server.js';
import {memberToday} from './members.mjs';
import {gatePassTokenFromQr,gatePassStatus,renewalMessage} from './gate-pass.mjs';
import {renderGatePass} from './gate-pass-image.mjs';
import {whatsappConfiguration,sendGatePassToWhatsApp} from './whatsapp-cloud.mjs';

const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>reply({error},status);
export async function gatePassApi(action,request,user,sql,options={}) {
 if(!attendanceEnabled(user,'qr'))return fail('QR attendance is not enabled for your organization.',403);
 if(action==='whatsapp-gate-pass'&&!options.emailOnly&&!canUseFeature(user,'whatsapp'))return fail('Messaging messages are not enabled for this role. Contact superadmin.',403);
 if(action==='gate-pass-scan') {
  if(request.method!=='POST')return fail('Method not allowed',405);
  if(!['admin','manager','supervisor'].includes(user.role))return fail('Admin, manager or supervisor access required',403);
  const body=await request.json();let adminToken=null;
  if(user.role==='admin'){
   const memberToken=gatePassTokenFromQr(body.qr),staffToken=staffTokenFromQr(body.qr);if(!memberToken&&!staffToken)return fail('Scan a valid organization QR pass',400);
   const matches=await sql`SELECT m.location_id,g.token FROM member_gate_passes g JOIN members m ON m.id=g.member_id WHERE m.admin_id=${user.id} AND m.archived_at IS NULL AND (g.token=${memberToken} OR length(${memberToken}::text)=10 AND left(g.token,10)=${memberToken}) UNION ALL SELECT u.location_id,p.token FROM staff_gate_passes p JOIN users u ON u.id=p.user_id WHERE u.created_by=${user.id} AND u.archived_at IS NULL AND gym_account_enabled(u.id) AND p.token=${staffToken} LIMIT 2`;
   if(matches.length!==1||!matches[0].location_id)return fail('QR pass not found in your organization or location is not assigned',404);
   adminToken=matches[0].token;user={...user,created_by:user.id,location_id:matches[0].location_id};
  }
  if(!user.location_id)return fail('Ask your organization admin to assign your location',403);
  const scanReply=async(data,status=200,memberId=null)=>{await recordGymScan(sql,user,{memberId,result:data.markedPresent?'Accepted':'Rejected',reason:data.error||(data.markedPresent?(data.timingUpdated?(data.lastOut?'Last out recorded':'First in recorded'):'Duplicate scan ignored'):data.membershipStatus==='Expired'?'Membership expired':'Membership inactive')});return reply(data,status);};
  const staffResult=await scanStaffPass(body.qr,user,sql);if(staffResult)return staffResult;let token=adminToken||gatePassTokenFromQr(body.qr);
  if(!token)return scanReply({error:'Scan a valid organization gate-pass QR code'},400);
  if(token.length===10){const matches=await sql`SELECT token FROM member_gate_passes WHERE left(token,10)=${token} LIMIT 2`;if(matches.length!==1)return scanReply({error:'Gate pass code is invalid or ambiguous. Contact your organization.'},400);token=matches[0].token;}
  const [member]=await sql`SELECT m.id,m.public_id,m.name,m.plan,m.status,(SELECT COALESCE(NULLIF(gym_phone,''),phone) FROM users WHERE id=m.admin_id) AS gym_phone,to_char(m.valid_from,'YYYY-MM-DD') AS valid_from,to_char(m.valid_to,'YYYY-MM-DD') AS valid_to,EXISTS(SELECT 1 FROM member_pictures p WHERE p.member_id=m.id) AS has_photo FROM member_gate_passes g JOIN members m ON g.member_id=m.id WHERE m.archived_at IS NULL AND g.token=${token} AND m.admin_id=${user.created_by} AND m.location_id=${user.location_id}`;
  if(!member)return scanReply({error:'Gate pass not found in your assigned location'},404);
  const date=memberToday(),membershipStatus=gatePassStatus(member,date);
  const result={gymPhone:member.gym_phone||'',member:{id:member.id,memberId:member.public_id,name:member.name,plan:member.plan,validFrom:member.valid_from,validTo:member.valid_to,profilePictureUrl:member.has_photo?'/api/member-photo?id='+member.id:null},date,membershipStatus,renewalMessage:renewalMessage(member,date)};
  if(membershipStatus!=='Active')return scanReply({...result,markedPresent:false},200,member.id);
  const marked=await sql`INSERT INTO attendance(member_id,attended_on,status,marked_by,source,first_in_at) SELECT m.id,${date}::date,'Present',${user.id},'qr',NOW() FROM members m JOIN member_gate_passes g ON g.member_id=m.id WHERE m.archived_at IS NULL AND g.token=${token} AND m.id=${member.id} AND m.admin_id=${user.created_by} AND m.location_id=${user.location_id} AND m.status='Active' AND m.valid_from<=${date}::date AND m.valid_to>=${date}::date ON CONFLICT(member_id,attended_on) DO UPDATE SET status='Present',source='qr',marked_by=EXCLUDED.marked_by,updated_at=NOW(),first_in_at=COALESCE(attendance.first_in_at,NOW()),last_out_at=CASE WHEN attendance.first_in_at IS NOT NULL THEN NOW() ELSE NULL END WHERE attendance.status<>'Present' OR attendance.source<>'qr' OR attendance.first_in_at IS NULL OR COALESCE(attendance.last_out_at,attendance.first_in_at)<=NOW()-INTERVAL '60 seconds' RETURNING id`;
  const [attendance]=await sql`SELECT a.id,a.first_in_at,a.last_out_at FROM attendance a JOIN members m ON m.id=a.member_id JOIN member_gate_passes g ON g.member_id=m.id WHERE m.archived_at IS NULL AND g.token=${token} AND m.id=${member.id} AND m.admin_id=${user.created_by} AND m.location_id=${user.location_id} AND m.status='Active' AND m.valid_from<=${date}::date AND m.valid_to>=${date}::date AND a.attended_on=${date}::date AND a.status='Present' AND a.source='qr'`;
  if(!attendance)return scanReply({error:'Membership changed. Scan the gate pass again.'},409,member.id);
  return scanReply({...result,markedPresent:true,alreadyPresent:marked.length===0,timingUpdated:marked.length>0,firstIn:attendance.first_in_at,lastOut:attendance.last_out_at},200,member.id);
 }
 if(!['superadmin','admin','manager'].includes(user.role))return fail('Admin access required',403);
 if(action==='gate-pass'&&request.method!=='GET'||action==='whatsapp-gate-pass'&&request.method!=='POST')return fail('Method not allowed',405);
 const body=action==='whatsapp-gate-pass'?await request.json():{};
 const id=action==='gate-pass'?Number(new URL(request.url).searchParams.get('id')):body.id;
 if(!Number.isInteger(id)||id<1||id>2147483647)return fail('Invalid member',400);
 const [member]=await sql`SELECT m.id,m.public_id,m.name,m.phone,m.email,m.plan,m.status,to_char(m.valid_from,'YYYY-MM-DD') AS valid_from,to_char(m.valid_to,'YYYY-MM-DD') AS valid_to,COALESCE(NULLIF(owner.gym_name,''),owner.name) AS gym_name,owner.gym_logo,owner.gym_address,COALESCE(NULLIF(owner.gym_phone,''),owner.phone) AS gym_phone,owner.gym_website,owner.email AS gym_email,p.data AS photo,NOT EXISTS(SELECT 1 FROM whatsapp_gate_pass_messages previous WHERE previous.member_id=m.id AND previous.status IN ('sending','accepted','unknown')) AS first_delivery FROM members m JOIN users owner ON owner.id=m.admin_id LEFT JOIN member_pictures p ON p.member_id=m.id WHERE m.archived_at IS NULL AND gym_account_enabled(owner.id) AND m.id=${id} AND (${user.role}='superadmin' OR m.admin_id=${user.role==='manager'?user.created_by:user.id}) AND (${user.role!=='manager'} OR m.location_id=${user.location_id||null})`;
 if(!member)return fail('Member not found',404);
 const configuration=action==='whatsapp-gate-pass'?(options.configuration??whatsappConfiguration()):null;
 const welcome=action==='whatsapp-gate-pass'&&(body.welcome===true||member.first_delivery===true);
 if(action==='whatsapp-gate-pass'){member.website_url=memberWebsiteUrl(configuration?.publicUrl||process.env.APP_URL);if(welcome&&!member.website_url)return fail('Configure APP_URL with the public member website',503);}
 if(action==='whatsapp-gate-pass'&&!configuration&&!welcome)return fail('Messaging is not configured. Add WAPMONKEY_API_KEY, WAPMONKEY_DEVICE_TOKEN and APP_URL on the server.',503);
 const [pass]=await sql`INSERT INTO member_gate_passes(member_id,token) VALUES(${id},${randomBytes(32).toString('hex')}) ON CONFLICT(member_id) DO UPDATE SET member_id=EXCLUDED.member_id RETURNING token`;
 if(action==='gate-pass')return new Response(await renderGatePass(member,pass.token),{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','Content-Disposition':`inline; filename="${member.public_id}-gate-pass.png"`}});
 // Internal registration delivery keeps welcome email independent of WhatsApp access.
 if(options.emailOnly){const image=await (options.render||renderGatePass)(member,pass.token);return reply({email:await (options.sendEmail||sendMemberWelcomeEmail)(sql,member,image)});}
 if(typeof body.requestKey!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(body.requestKey))return fail('Invalid send request',400);
 let [message]=await sql`INSERT INTO whatsapp_gate_pass_messages(member_id,requested_by,request_key,status) VALUES(${id},${user.id},${body.requestKey},'sending') ON CONFLICT(requested_by,request_key) DO NOTHING RETURNING id`;
 if(!message){
  const [existing]=await sql`SELECT member_id,status,message_id FROM whatsapp_gate_pass_messages WHERE requested_by=${user.id} AND request_key=${body.requestKey}`;
  if(existing?.member_id===id&&existing.status==='accepted')return reply({accepted:true,messageId:existing.message_id});
  return fail('This send request is already recorded. Check your Messaging provider dashboard before sending again.',409);
 }
 try{
  const image=await (options.render||renderGatePass)(member,pass.token);
  const [whatsapp,email]=await Promise.allSettled([
   (options.sendWhatsApp||sendGatePassToWhatsApp)(member,image,{configuration}),
   welcome?(options.sendEmail||sendMemberWelcomeEmail)(sql,member,image):Promise.resolve(undefined)
  ]);
  if(email.status==='rejected')console.error('Initial QR email delivery failed:',email.reason.code||'DELIVERY_UNKNOWN');
  if(whatsapp.status==='rejected')throw whatsapp.reason;
  const sent=whatsapp.value;
  await sql`UPDATE whatsapp_gate_pass_messages SET status='accepted',message_id=${sent.messageId} WHERE id=${message.id}`;
  return reply({accepted:true,messageId:sent.messageId,...(welcome?{email:email.status==='fulfilled'?email.value:{accepted:false,status:'failed'}}:{})});
 }catch(error){
  const unknown=error.code==='DELIVERY_UNKNOWN'||!['UPLOAD_REJECTED','MESSAGE_REJECTED','INVALID_PHONE','NOT_CONFIGURED','CONFIGURATION'].includes(error.code);
  await sql`UPDATE whatsapp_gate_pass_messages SET status=${unknown?'unknown':'failed'} WHERE id=${message.id}`;
  return fail(unknown?'Delivery status is unknown. Check your Messaging provider dashboard before sending again.':error.message,502);
 }
}
