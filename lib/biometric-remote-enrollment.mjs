export function validateRemoteJob(row){
 if(!row||!Number.isInteger(row.id)||row.id<1000000000||row.id>1899999999||typeof row.pin!=='string'||!/^(?:[78]\d{5}|(?:ME|MA|EM)-[A-Z0-9]{4}-\d{2,})$/.test(row.pin)||row.pin.length>24||typeof row.expiresAt!=='string'||!Number.isFinite(Date.parse(row.expiresAt)))throw Error('Invalid remote enrollment command');
 return {id:row.id,pin:row.pin,expiresAt:row.expiresAt};
}
export function validateEnrollmentResults(rows=[]){
 if(!Array.isArray(rows)||rows.length>20)throw Error('Invalid enrollment results');
 return rows.map(row=>{if(!row||!Number.isInteger(row.id)||row.id<1000000000||row.id>1899999999||!Number.isInteger(row.returnCode)||Math.abs(row.returnCode)>1000000000)throw Error('Invalid enrollment result');return {id:row.id,returnCode:row.returnCode};});
}
export async function claimRemoteEnrollment(sql,device,id){
 if(!Number.isInteger(id)||id<1000000000||id>1899999999)throw Error('Invalid enrollment claim');
 const [row]=await sql`UPDATE biometric_remote_jobs j SET dispatched_at=now(),expires_at=now()+interval '2 minutes' FROM biometric_enrollments t,biometric_devices d WHERE j.id=${id} AND j.device_id=${device.id} AND j.token_hash=t.token_hash AND d.id=j.device_id AND d.enabled AND d.remote_enrollment_enabled AND t.admin_id=d.admin_id AND t.location_id=d.location_id AND t.used_at IS NULL AND t.verified_at IS NULL AND t.expires_at>now() AND j.expires_at>now() AND j.dispatched_at IS NULL AND j.return_code IS NULL AND NOT EXISTS(SELECT 1 FROM biometric_vault_jobs v WHERE v.device_id=j.device_id AND v.state='leased' AND v.lease_until>now()) RETURNING j.id,j.pin,j.expires_at AS "expiresAt"`;
 return row?validateRemoteJob({...row,expiresAt:new Date(row.expiresAt).toISOString()}):null;
}
export async function remoteEnrollmentPending(sql,device,id){
 if(!Number.isInteger(id)||id<1000000000||id>1899999999)throw Error('Invalid enrollment claim');
 const [row]=await sql`SELECT EXISTS(SELECT 1 FROM biometric_remote_jobs j JOIN biometric_enrollments t ON t.token_hash=j.token_hash JOIN biometric_devices d ON d.id=j.device_id
  WHERE j.id=${id} AND j.device_id=${device.id} AND d.enabled AND d.remote_enrollment_enabled AND d.released_at IS NULL
  AND t.admin_id=d.admin_id AND t.location_id=d.location_id AND t.used_at IS NULL AND t.verified_at IS NULL AND t.expires_at>now()
  AND j.expires_at>now() AND j.dispatched_at IS NULL AND j.return_code IS NULL) AS pending`;
 return row?.pending===true;
}
export async function syncRemoteEnrollments(sql,device,results){
 if(results.length)await sql`WITH finished AS (UPDATE biometric_remote_jobs j SET return_code=r.code,completed_at=now() FROM jsonb_to_recordset(${JSON.stringify(results.map(row=>({id:row.id,code:row.returnCode})))}::jsonb) r(id INTEGER,code INTEGER),biometric_enrollments t WHERE j.id=r.id AND j.device_id=${device.id} AND j.token_hash=t.token_hash AND j.dispatched_at IS NOT NULL AND j.return_code IS NULL AND j.expires_at>now() AND t.used_at IS NULL AND t.expires_at>now() RETURNING j.token_hash,j.pin,j.return_code) UPDATE biometric_enrollments t SET verified_at=now() FROM finished f WHERE t.token_hash=f.token_hash AND t.pin=f.pin AND f.return_code=0 AND t.used_at IS NULL AND t.expires_at>now()`;
 const rows=await sql`SELECT j.id,j.pin,j.expires_at AS "expiresAt" FROM biometric_remote_jobs j JOIN biometric_enrollments t ON t.token_hash=j.token_hash JOIN biometric_devices d ON d.id=j.device_id WHERE j.device_id=${device.id} AND d.remote_enrollment_enabled AND d.enabled AND t.admin_id=d.admin_id AND t.location_id=d.location_id AND j.dispatched_at IS NULL AND j.return_code IS NULL AND j.expires_at>now() AND t.used_at IS NULL AND t.verified_at IS NULL AND t.expires_at>now() ORDER BY j.id LIMIT 20`;
 return rows.map(row=>validateRemoteJob({...row,expiresAt:new Date(row.expiresAt).toISOString()}));
}
export function remoteEnrollmentError(code){return ({2:'This device User ID is already enrolled. Retry to assign a fresh ID.',4:'The fingerprint could not be captured. Retry and follow the device prompts.',5:'This fingerprint is already enrolled on the device. Use a different finger.',6:'Enrollment was cancelled on the device. Press Retry to start again.',[-999]:'The device did not confirm enrollment in time. Check the device and retry.',[-1002]:'Remote enrollment is not supported by this device.'})[code]||'The device could not complete fingerprint enrollment. Retry or contact superadmin.';}
