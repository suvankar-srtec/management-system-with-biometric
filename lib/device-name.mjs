export function normalizeDeviceName(value){
 if(typeof value!=='string'||!value.trim()||value.length>100||/[\u0000-\u001f\u007f]/.test(value))return null;
 return value.trim();
}
