import {validatePlanValidity} from './manual-plan-validity.mjs';
import {addonPrice} from './membership-addons.mjs';
import {NextResponse} from 'next/server.js';
import {registrationPayment} from './payments.mjs';
import {memberToday} from './members.mjs';
export async function advanceRenewal(req,u,sql){
 const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(!['admin','manager'].includes(u.role))return reply({error:'Admin or manager access required'},403);
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const gym=u.role==='manager'?u.created_by:u.id,branch=u.role==='manager'?u.location_id:null;
 if(u.role==='manager'&&!branch)return reply({error:'Assigned location required'},403);
 const b=await req.json(),id=Number(b.memberId),planId=Number(b.planId),durationDays=Number(b.durationDays),today=memberToday();
 if(!Number.isInteger(planId)||planId<1||!Number.isInteger(durationDays)||durationDays<1||durationDays>36500||!['Advance','Renew'].includes(b.kind)||(b.trainer!==undefined&&typeof b.trainer!=='boolean'))return reply({error:'Select a plan, duration and renewal type'},400);
 if(!Number.isInteger(id)||id<1||!['Cash','Online'].includes(b.method)||typeof b.requestKey!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(b.requestKey))return reply({error:'Select a member and payment mode'},400);
 const manual=b.manualValidity===true;
 if(manual){const checked=validatePlanValidity(b);if(checked.error)return reply({error:checked.error},400);}
 if(b.restoreMember===true&&manual&&b.validTo<today)return reply({error:'Select renewal dates that have not expired.'},400);
 const quotedAmount=b.planAmount==null?null:/^\d{1,10}(\.\d{1,2})?$/.test(String(b.planAmount))&&Number(b.planAmount)>0?Number(b.planAmount).toFixed(2):null;
 if(b.planAmount!=null&&!quotedAmount)return reply({error:'Select a valid plan amount'},400);
 const addonName=typeof b.addonName==='string'?b.addonName.trim():'';
 if((b.addonName!==undefined&&typeof b.addonName!=='string')||addonName.length>80)return reply({error:'Select a valid add-on'},400);
 const expectedAddonAmount=addonName?addonPrice(b.addonAmount):'0';
 if(addonName&&!expectedAddonAmount)return reply({error:'Save the add-on amount before payment'},400);
 const paymentType=b.paymentType||'Full';
 if(b.restoreMember!==undefined&&typeof b.restoreMember!=='boolean')return reply({error:'Invalid member restoration request'},400);
 if(!['Full','Part'].includes(paymentType)||paymentType==='Part'&&!registrationPayment('Part','9999999999.99',b.amount))return reply({error:'Enter a valid part payment'},400);
 const [,rows]=await sql.transaction([
 sql`SELECT pg_advisory_xact_lock(7482,${id})`,
 sql`WITH selected AS MATERIALIZED (
 SELECT m.id,p.id AS plan_id,m.valid_from,m.valid_to,p.name,p.duration_days AS catalog_duration_days,CASE WHEN ${manual} THEN ${durationDays}::integer ELSE p.duration_days END AS duration_days,p.amount AS plan_amount,p.amount+COALESCE(extra.amount,0) AS amount,COALESCE(extra.name,'') AS addon_name,COALESCE(extra.amount,0) AS addon_amount,
 CASE WHEN ${manual} THEN ${manual?b.validFrom:null}::date WHEN m.valid_to>=${today}::date THEN m.valid_to+1 ELSE ${today}::date END AS starts
 FROM members m JOIN plans p ON p.id=${planId} AND p.admin_id=m.admin_id LEFT JOIN gym_membership_addons extra ON extra.admin_id=m.admin_id AND lower(extra.name)=lower(${addonName})
 WHERE m.id=${id} AND m.admin_id=${gym} AND (${!branch} OR m.location_id=${branch}) AND (m.archived_at IS NULL AND m.status='Active' OR ${b.restoreMember===true} AND m.archived_at IS NOT NULL) AND p.archived=FALSE AND p.amount>0 AND (${addonName}='' OR extra.amount=${expectedAddonAmount}::numeric) AND (${manual} OR p.duration_days=${durationDays}) AND (${quotedAmount}::numeric IS NULL OR p.amount=${quotedAmount}::numeric)
 AND NOT EXISTS(SELECT 1 FROM membership_assignments WHERE member_id=m.id AND request_key=${b.requestKey}) FOR UPDATE OF m
 ), priced AS (SELECT *,CASE WHEN ${paymentType}='Full' THEN amount ELSE ${paymentType==='Part'?String(b.amount):'0'}::numeric END AS initial_paid FROM selected), added AS (
 INSERT INTO membership_assignments(admin_id,member_id,plan_id,plan_name,amount,paid,valid_from,valid_to,request_key,duration_months,trainer_included,renewal_kind,addon_name,addon_amount,plan_items)
 SELECT ${gym},id,plan_id,name,amount,initial_paid,starts,starts+duration_days-1,${b.requestKey},NULL,${false},${b.kind},addon_name,addon_amount,jsonb_build_array(jsonb_build_object('planId',plan_id,'name',name,'amount',plan_amount,'discountAmount',0,'durationDays',duration_days,'catalogDurationDays',catalog_duration_days,'manualValidity',${manual}::boolean,'validFrom',to_char(starts,'YYYY-MM-DD'),'validTo',to_char(starts+duration_days-1,'YYYY-MM-DD'))) FROM priced WHERE initial_paid>0 AND initial_paid<=amount AND (${paymentType}='Full' OR initial_paid<amount) ON CONFLICT DO NOTHING RETURNING *
 ), updated AS (
 UPDATE members m SET archived_at=NULL,status='Active',plan_id=a.plan_id,plan=a.plan_name,valid_to=a.valid_to,valid_from=CASE WHEN m.archived_at IS NULL AND m.valid_to>=${today}::date THEN LEAST(m.valid_from,a.valid_from) ELSE a.valid_from END FROM added a WHERE m.id=a.member_id RETURNING m.id
 ), closed_lead AS (
 UPDATE gym_leads lead SET activated_at=now() FROM updated m WHERE lead.member_id=m.id AND lead.admin_id=${gym} AND lead.activated_at IS NULL RETURNING lead.id
 ), payment AS (
 INSERT INTO membership_payments(assignment_id,admin_id,amount,method,reference,paid_on,request_key) SELECT a.id,${gym},a.paid,${b.method},'',${today}::date,${b.requestKey} FROM added a JOIN updated m ON m.id=a.member_id RETURNING id
 ) SELECT id FROM payment UNION ALL SELECT p.id FROM membership_payments p JOIN membership_assignments a ON a.id=p.assignment_id JOIN members m ON m.id=a.member_id WHERE a.member_id=${id} AND a.admin_id=${gym} AND (${!branch} OR m.location_id=${branch}) AND p.request_key=${b.requestKey}`
 ]);
 return rows.length?reply({id:rows[0].id},201):reply({error:'Member, plan or add-on unavailable. Reopen payment to load the latest plan duration and price.'},409);
}
