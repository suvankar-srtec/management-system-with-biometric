import {tokenHash} from './password.mjs';
export function enrollmentTokenHash(value){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('BIOMETRIC_ENROLLMENT_EXPIRED');
 return tokenHash(value);
}
export function biometricEnrollmentError(error){
 const messages={BIOMETRIC_ENROLLMENT_REQUIRED:'Verify a fingerprint scan on the assigned device before saving this account.',BIOMETRIC_ENROLLMENT_UNVERIFIED:'The fingerprint scan has not been verified yet.',BIOMETRIC_ENROLLMENT_EXPIRED:'Fingerprint verification expired or was already used. Verify another scan.',BIOMETRIC_DEVICE_UNAVAILABLE:'The assigned biometric device is no longer enabled. Contact superadmin.',BIOMETRIC_ENROLLMENT_SCOPE:'The fingerprint scan belongs to another account type or branch.',BIOMETRIC_ALREADY_LINKED:'This device User ID is already linked to another account. Use a unique User ID.'};
 return messages[error.message]?{error:messages[error.message],code:error.message}:null;
}
