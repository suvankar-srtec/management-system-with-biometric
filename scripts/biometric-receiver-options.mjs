import {capabilityOptionNames} from '../lib/device-capabilities.mjs';

// Attendance PUSH 2.4.1 negotiation. Face payloads are accepted by the encrypted
// BIODATA inbox; other readers retain the existing attendance-only handshake.
export function receiverOptions(serial,{capabilities=null,devicePollDelay=30}={}){
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(serial||''))throw Error('INVALID_DEVICE_SERIAL');
 const face=capabilities?.methods?.face===true;
 const delay=Number.isInteger(devicePollDelay)&&devicePollDelay>=3&&devicePollDelay<=60?devicePollDelay:30;
 return [
  `GET OPTION FROM: ${serial}`,'ATTLOGStamp=0','OPERLOGStamp=0','ATTPHOTOStamp=0',
  'ErrorDelay=60',`Delay=${delay}`,'TransTimes=00:00;14:05','TransInterval=1',
  `TransTables=${face?'ATTLOG,BIODATA':'ATTLOG'}`,
  'PushOptionsFlag=1',`PushOptions=${capabilityOptionNames.join(',')}`,
  ...(face?['ServerVer=2.4.1','PushProtVer=2.4.1','TransFlag=TransData AttLog\tOpLog','BioDataFun=1','VisilightFun=1','MultiBioDataSupport=0:0:0:0:0:0:0:0:0:1']:[]),
  'Realtime=1','Encrypt=0',''
 ].join('\n');
}
