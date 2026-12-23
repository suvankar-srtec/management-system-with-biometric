import {randomBytes,createHash} from 'node:crypto';
import {normalizeLocationName,DEFAULT_BRANCH_NAME} from './gym-locations.mjs';
import {sealReceiverConfig} from './biometric-receiver-config.mjs';

const invalid=message=>Object.assign(new Error(message),{code:'BIOMETRIC_SETUP_INVALID'});
export function parseAdminBiometric(value,{creating=false}={}){
 if(value===undefined||value===null||value==='')return null;
 let draft=value;if(typeof draft==='string'){try{draft=JSON.parse(draft);}catch{throw invalid('Invalid biometric device settings');}}
 if(!draft||typeof draft!=='object'||Array.isArray(draft))throw invalid('Invalid biometric device settings');
 if(!['new','existing'].includes(draft.mode)||creating&&draft.mode!=='new')throw invalid('Select a biometric device setup option');
 const name=typeof draft.name==='string'?draft.name.trim():'';
 if(!name||name.length>100||/[\u0000-\u001f\u007f]/.test(name))throw invalid('Enter a device name of at most 100 characters');
 if(typeof draft.enabled!=='boolean')throw invalid('Choose whether device attendance is enabled');
 if(draft.mode==='existing'){
  const deviceId=Number(draft.deviceId);if(!Number.isInteger(deviceId)||deviceId<1||deviceId>2147483647)throw invalid('Select a registered biometric device');
  return {mode:'existing',deviceId,name,enabled:draft.enabled};
 }
 const serial=typeof draft.serial==='string'?draft.serial.trim():'';
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial))throw invalid('Enter the serial number shown on the biometric device');
 const hasLocation=draft.locationId!==undefined&&draft.locationId!==null&&draft.locationId!=='';
 const locationId=hasLocation?Number(draft.locationId):null;
 if(hasLocation&&(!Number.isInteger(locationId)||locationId<1||locationId>2147483647)||creating&&hasLocation)throw invalid('Select a branch belonging to this company');
 const locationName=locationId?null:normalizeLocationName(draft.locationName||(creating?DEFAULT_BRANCH_NAME:null));
 if(!locationId&&!locationName)throw invalid('Enter a branch name for the biometric device');
 return {mode:'new',name,serial,enabled:draft.enabled,locationId,locationName,...(draft.resetConfirmed===true?{resetConfirmed:true}:{})};
}

export async function prepareAdminBiometricWrite(sql,adminId,draft){
 if(!draft)return null;
 if(draft.mode==='existing'){
  const [device]=await sql`SELECT id FROM biometric_devices WHERE id=${draft.deviceId} AND admin_id=${adminId} AND released_at IS NULL`;
  if(!device)throw invalid('This biometric device does not belong to this company');
  return {query:sql`UPDATE biometric_devices SET name=${draft.name},enabled=${draft.enabled} WHERE id=${draft.deviceId} AND admin_id=${adminId} AND released_at IS NULL RETURNING id`,config:null};
 }
 if(draft.locationId){const [branch]=await sql`SELECT id FROM gym_locations WHERE id=${draft.locationId} AND admin_id=${adminId}`;if(!branch)throw invalid('Select a branch belonging to this company');}
 const token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
 const sealed=sealReceiverConfig(draft.serial,token);
 const query=draft.locationId?
  sql`INSERT INTO biometric_devices(serial,name,admin_id,location_id,token_hash,enabled,reset_confirmed,receiver_config_ciphertext,remote_enrollment_enabled) SELECT ${draft.serial},${draft.name},${adminId},id,${hash},${draft.enabled},${draft.resetConfirmed===true},${sealed},TRUE FROM gym_locations WHERE id=${draft.locationId} AND admin_id=${adminId} RETURNING id`:
  sql`WITH branch AS (INSERT INTO gym_locations(admin_id,name) VALUES(${adminId},${draft.locationName}) ON CONFLICT(admin_id,lower(name)) DO UPDATE SET name=gym_locations.name RETURNING id)
   INSERT INTO biometric_devices(serial,name,admin_id,location_id,token_hash,enabled,reset_confirmed,receiver_config_ciphertext,remote_enrollment_enabled) SELECT ${draft.serial},${draft.name},${adminId},id,${hash},${draft.enabled},${draft.resetConfirmed===true},${sealed},TRUE FROM branch RETURNING id`;
 return {query,config:{serial:draft.serial,token}};
}

export async function createAdminWithBiometric(sql,{body,phone,password,gymLogo,branding,organizationAccess,limits,creatorId},draft){
 // Reserve an internal key so the account, subscription, branch and device can
 // share one transaction. Failed creations may leave a sequence gap, not records.
 const [{id}]=await sql`SELECT nextval(pg_get_serial_sequence('users','id'))::integer AS id`;
 const write=await prepareAdminBiometricWrite(sql,id,draft);
 const [admins]=await sql.transaction([
  sql`INSERT INTO users(id,name,password,role,phone,email,created_by,gym_name,gym_logo,gym_address,gym_phone,gym_website,gym_gst_number,gym_gst_rate,organization_access)
   VALUES(${id},${body.name.trim()},${password},'admin',${phone},${body.email},${creatorId},${body.gymName.trim()},${gymLogo},${branding.address},${branding.phone},${branding.website},${branding.gstNumber},${branding.gstRate},${JSON.stringify(organizationAccess)}::jsonb) RETURNING *`,
  sql`INSERT INTO gym_subscriptions(admin_id,valid_from,valid_until,member_limit,manager_limit,supervisor_limit,branch_limit) VALUES(${id},${limits.validFrom}::date,${limits.validUntil}::date,${limits.memberLimit},${limits.managerLimit},${limits.supervisorLimit},${limits.branchLimit})`,
  write.query
 ]);
 return {admin:admins[0],config:write.config};
}

export function receiverConfig(request,config){return config?{...config,url:new URL('/api/biometric-sync',request.url).href}:undefined;}
