export const DEFAULT_IDENTITY_TYPES=['Aadhar','Pan Number','Voter Card'];
export function normalizeIdentityType(value){
 if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value))return null;
 const name=value.trim().replace(/\s+/g,' ');
 return name&&name.length<=60?name:null;
}
export function identityTypeChoices(rows,selected=''){
 const names=[...DEFAULT_IDENTITY_TYPES,...rows.map(row=>row.name),selected].filter(Boolean),seen=new Set();
 return names.filter(name=>{const key=name.toLowerCase();if(seen.has(key))return false;seen.add(key);return true;});
}
