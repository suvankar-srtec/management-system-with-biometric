import {isIP} from 'node:net';
// Device-reported metadata only. These flags do not authorize a remote command
// or prove that a template can be copied to a different hardware family.
export const capabilityOptionNames=['DeviceName','~DeviceName','FirmVer','FWVersion','PushVersion','FPVersion','FaceVersion','FingerFunOn','FaceFunOn','CardFunOn','~CardFun','PasswordFunOn','MaxFingerCount','MaxFaceCount','IPAddress','~IPAddress','DeviceIP'];
const clean=value=>typeof value==='string'&&value.length<=100&&!/[\u0000-\u001f\u007f]/.test(value)?value.trim():null;
const flag=(value,count)=>/^(1|true|yes)$/i.test(value||'')?true:/^(0|false|no)$/i.test(value||'')?false:/^\d{1,8}$/.test(count||'')?Number(count)>0:null;
export function parseCapabilityOptions(input){
 if(typeof input!=='string'||Buffer.byteLength(input)>65536)throw Error('INVALID_DEVICE_CAPABILITIES');
 const fields={};
 for(const part of input.split(/[\r\n\t&,]+/)){
  const index=part.indexOf('=');if(index<1)continue;
  const key=part.slice(0,index).trim();if(!capabilityOptionNames.includes(key))continue;
  const value=clean(part.slice(index+1));if(value!==null)fields[key]=value;
 }
 if(!Object.keys(fields).length)return null;
 const deviceIp=fields.IPAddress||fields['~IPAddress']||fields.DeviceIP;
 return normalizeDeviceCapabilities({version:1,...(deviceIp&&isIP(deviceIp)?{deviceIp}:{}),model:fields.DeviceName||fields['~DeviceName']||null,firmware:fields.FirmVer||fields.FWVersion||null,pushVersion:fields.PushVersion||null,fingerprintVersion:fields.FPVersion||null,faceVersion:fields.FaceVersion||null,methods:{fingerprint:flag(fields.FingerFunOn,fields.MaxFingerCount),face:flag(fields.FaceFunOn,fields.MaxFaceCount),card:flag(fields.CardFunOn||fields['~CardFun']),pin:flag(fields.PasswordFunOn)}});
}
// Attendance PUSH heartbeat INFO has ten comma-separated fields. Only the
// explicit function flags establish support; enrollment counts do not.
export function parseCapabilityInfo(input){
 if(typeof input!=='string'||Buffer.byteLength(input)>2048)return null;
 const fields=input.split(',');
 if(fields.length!==10)return null;
 const flags=/^[01]{3}(?:[01]{2})?$/.test(fields[9])?fields[9]:null;
 const firmware=clean(fields[0]),fingerprintVersion=clean(fields[5]),faceVersion=clean(fields[6]);
 const ip=fields[4];
 return normalizeDeviceCapabilities({version:1,...(isIP(ip)?{deviceIp:ip}:{}),model:null,firmware:firmware||null,pushVersion:null,fingerprintVersion:fingerprintVersion||null,faceVersion:faceVersion||null,methods:{fingerprint:flags?flags[0]==='1':null,face:flags?flags[1]==='1':null,card:null,pin:null}});
}
export function normalizeDeviceCapabilities(value){
 if(!value||value.version!==1||!value.methods||typeof value.methods!=='object')throw Error('INVALID_DEVICE_CAPABILITIES');
 const result={version:1};
 if(value.deviceIp!==undefined){if(typeof value.deviceIp!=='string'||!isIP(value.deviceIp))throw Error('INVALID_DEVICE_CAPABILITIES');result.deviceIp=value.deviceIp;}
 for(const key of ['model','firmware','pushVersion','fingerprintVersion','faceVersion']){
  if(value[key]!==null&&clean(value[key])===null)throw Error('INVALID_DEVICE_CAPABILITIES');
  result[key]=value[key]===null?null:clean(value[key]);
 }
 result.methods={};for(const key of ['fingerprint','face','card','pin']){
  if(![true,false,null].includes(value.methods[key]))throw Error('INVALID_DEVICE_CAPABILITIES');
  result.methods[key]=value.methods[key];
 }
 return result;
}

// Firmware may send IP/model updates separately from enrollment flags.
// Preserve previously reported support when a partial update omits a flag;
// an explicit false always overrides an earlier true.
export function mergeDeviceCapabilities(previous, report){
 const next=normalizeDeviceCapabilities(report);
 if(!previous)return next;
 const prior=normalizeDeviceCapabilities(previous);
 return normalizeDeviceCapabilities({
  ...prior,...Object.fromEntries(Object.entries(next).filter(([,value])=>value!==null)),
  methods:{...prior.methods,...Object.fromEntries(Object.entries(next.methods).filter(([,value])=>value!==null))}
 });
}
