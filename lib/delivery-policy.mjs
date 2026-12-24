export function deliveryPolicyError(action,body){
 if(['credentials','whatsapp-gate-pass'].includes(action))return {error:'Direct messaging is unavailable. Use email verification or download the member pass.',status:410};
 if(['otp-request','member-otp-request'].includes(action)&&body?.channel!=='email')return {error:'Use your registered email address for password recovery.',status:400};
 return null;
}
