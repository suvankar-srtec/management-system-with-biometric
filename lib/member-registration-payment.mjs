import {enrollmentTokenHash} from './biometric-enrollment.mjs';
import {priceMemberPlans} from './member-plan-items.mjs';
import {customPlanValues} from './plan-custom-fields.mjs';
import {planDiscount} from './plan-discount.mjs';
import {addonPrice} from './membership-addons.mjs';
import {registrationPayment} from './payments.mjs';

export async function registrationCharge(sql,gymId,planId,body){
 const addonName=typeof body.addonName==='string'?body.addonName.trim():'';
 if((body.addonName!==undefined&&typeof body.addonName!=='string')||addonName.length>80)return {error:'Select a valid add-on'};
 const addonAmount=addonName?addonPrice(body.addonAmount):'0.00';
 if(addonName&&!addonAmount)return {error:'Save the add-on amount before payment'};
 const [plan]=await sql`SELECT p.amount,p.duration_days,extra.amount AS addon_amount FROM plans p LEFT JOIN gym_membership_addons extra ON extra.admin_id=p.admin_id AND lower(extra.name)=lower(${addonName}) WHERE p.id=${planId} AND p.admin_id=${gymId} AND p.archived=FALSE`;
 if(!plan||plan.amount==null)return {error:'Select an available plan'};
 if(addonName&&(plan.addon_amount==null||addonPrice(plan.addon_amount)!==addonAmount))return {error:'The add-on price changed. Select it again before payment'};
 const priced=planDiscount(plan.amount,body.discountAmount??0);if(!priced)return {error:'Discount must be between zero and the plan amount, with up to two decimal places'};
 const bundle=body.planItems===undefined?null:await priceMemberPlans(sql,gymId,body.planItems,{primaryId:planId});if(bundle?.error)return bundle;
 const total=(Number(bundle?.planNetTotal??priced.net)+Number(addonName?plan.addon_amount:0)).toFixed(2);
 if(Number(total)>9999999999.99)return {error:'Combined plan amount is too large'};
 const paymentType=body.paymentType||'Full',initialPaid=registrationPayment(paymentType,total,body.paymentAmount);
 if(initialPaid===null)return {error:'Enter a valid full or part payment'};
 const customFields=await customPlanValues(sql,gymId,body.customFields);
 return {...(bundle||{}),customFields,discountAmount:bundle?.discountTotal??priced.discount,paymentType,initialPaid,addonName,addonAmount,planAmount:plan.amount,durationDays:plan.duration_days};
}

export async function createRegisteredMember(sql,{actorId=null,gymId,m,location,picture,b,token,paymentType,initialPaid,addonName,addonAmount,planAmount,discountAmount='0.00',customFields=[],planItems=[],planNetTotal=null}){
 const [created]=await sql`WITH priced AS MATERIALIZED (SELECT p.id,CASE WHEN jsonb_array_length(${JSON.stringify(planItems)}::jsonb)>0 THEN (SELECT string_agg(item->>'name',' + ' ORDER BY ord) FROM jsonb_array_elements(${JSON.stringify(planItems)}::jsonb) WITH ORDINALITY AS entry(item,ord)) ELSE p.name END AS name,COALESCE(${planNetTotal}::numeric,p.amount-${discountAmount}::numeric)+COALESCE(extra.amount,0) AS amount,COALESCE(extra.name,'') AS addon_name,COALESCE(extra.amount,0) AS addon_amount FROM plans p LEFT JOIN gym_membership_addons extra ON extra.admin_id=p.admin_id AND lower(extra.name)=lower(${addonName}) WHERE p.id=${m.planId} AND p.admin_id=${gymId} AND p.archived=FALSE AND p.amount IS NOT NULL AND p.amount=${planAmount}::numeric AND (${planNetTotal}::numeric IS NOT NULL OR ${discountAmount}::numeric BETWEEN 0 AND p.amount) AND NOT EXISTS(SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(planItems)}::jsonb) AS item("planId" integer,amount numeric,"durationDays" integer,"catalogDurationDays" integer,custom boolean) LEFT JOIN plans checked ON checked.id=item."planId" AND checked.admin_id=${gymId} AND checked.archived=FALSE WHERE COALESCE(item.custom,FALSE)=FALSE AND (checked.id IS NULL OR checked.amount IS DISTINCT FROM item.amount OR checked.duration_days IS DISTINCT FROM COALESCE(item."catalogDurationDays",item."durationDays"))) AND (${addonName}='' OR extra.amount=${addonAmount}::numeric)), reserved AS (DELETE FROM member_registrations WHERE token_hash=${token} AND admin_id=${gymId} AND expires_at>NOW() AND EXISTS(SELECT 1 FROM priced) RETURNING member_id,public_id), added AS (INSERT INTO members(id,public_id,admin_id,location_id,trainer_id,name,phone,email,plan,plan_id,gender,age,dob,address,height_ft,weight_kg,interested_area,status,valid_from,valid_to,group_name) SELECT reserved.member_id,reserved.public_id,${gymId},${location.id},${b.trainerId?Number(b.trainerId):null},${m.name},${m.phone},${m.email},p.name,p.id,${m.gender},${m.age},${m.dob},${m.address},${m.height},${m.weight},${m.interestedArea},${m.status},${m.validFrom},${m.validTo},${m.groupName} FROM priced p CROSS JOIN reserved RETURNING id,public_id), saved_picture AS (INSERT INTO member_pictures(member_id,data) SELECT id,${picture}::text FROM added WHERE ${picture}::text IS NOT NULL), initial_membership AS (INSERT INTO membership_assignments(admin_id,member_id,plan_id,plan_name,amount,paid,valid_from,valid_to,request_key,addon_name,addon_amount,discount_amount,custom_fields,plan_items) SELECT ${gymId},a.id,p.id,p.name,p.amount,CASE WHEN ${paymentType}='Full' THEN p.amount ELSE ${initialPaid}::numeric END,${m.validFrom},${m.validTo},'registration-'||a.id,p.addon_name,p.addon_amount,${discountAmount}::numeric,${JSON.stringify(customFields)}::jsonb,${JSON.stringify(planItems)}::jsonb FROM added a CROSS JOIN priced p RETURNING id,amount,paid), initial_payment AS (INSERT INTO membership_payments(assignment_id,admin_id,amount,method,reference,paid_on,request_key) SELECT id,${gymId},paid,${b.paymentMode},'',(NOW() AT TIME ZONE 'Asia/Kolkata')::date,'registration-'||id FROM initial_membership WHERE paid>0) SELECT id,public_id,bind_biometric_enrollment(${enrollmentTokenHash(b.biometricEnrollmentToken)},'member',id,${gymId},${location.id},${actorId}) AS biometric_enrollment FROM added`;
 return created;
}
