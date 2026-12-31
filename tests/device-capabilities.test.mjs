import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCapabilityOptions,normalizeDeviceCapabilities,mergeDeviceCapabilities} from '../lib/device-capabilities.mjs';
test('device-reported local IP is validated separately from receiver connection addresses',()=>{
 for(const ip of ['192.168.1.50','2001:db8::1'])assert.equal(parseCapabilityOptions('IPAddress='+ip).deviceIp,ip);
 assert.equal(parseCapabilityOptions('IPAddress=not-an-ip').deviceIp,undefined);
 const base=parseCapabilityOptions('FingerFunOn=1');assert.throws(()=>normalizeDeviceCapabilities({...base,deviceIp:'https://example.test'}),/INVALID_DEVICE/);
});
test('reported capabilities distinguish hardware families without hardcoded models or serials',()=>{
 const basic=parseCapabilityOptions('DeviceName=Changed model\nFirmVer=Changed firmware\nFingerFunOn=1\nFaceFunOn=0\nCardFunOn=1\nPasswordFunOn=1');
 assert.deepEqual(basic.methods,{fingerprint:true,face:false,card:true,pin:true});assert.equal(basic.model,'Changed model');
 const face=parseCapabilityOptions('DeviceName=Another model&FWVersion=ZMM510-NF28VA-Ver2.1.5&MaxFaceCount=500&MaxFingerCount=1000');
 assert.equal(face.methods.face,true);assert.equal(face.methods.fingerprint,true);assert.equal(face.methods.card,null);
});
test('firmware and serial alone never imply face, PIN or card support',()=>{
 const result=parseCapabilityOptions('FirmVer=ZMM510-NF28VA-Ver2.1.5\nSN=UDP3261000455');assert.deepEqual(result.methods,{fingerprint:null,face:null,card:null,pin:null});
});
test('only whitelisted metadata is retained; credential payloads and user data are discarded',()=>{
 const result=parseCapabilityOptions('FirmVer=test\nPasswd=secret\nTMP=secret-template\nToken=secret\nName=private-person');
 assert.equal(JSON.stringify(result).includes('secret'),false);assert.equal(JSON.stringify(result).includes('private-person'),false);
 assert.equal(parseCapabilityOptions('Passwd=secret\nTMP=template'),null);
 assert.throws(()=>parseCapabilityOptions('x'.repeat(65537)),/INVALID_DEVICE/);
});
test('receiver reports are normalized rather than persisted as arbitrary JSON',()=>{
 const source=parseCapabilityOptions('FirmVer=test');assert.deepEqual(normalizeDeviceCapabilities({...source,token:'discard'}),source);
 assert.throws(()=>normalizeDeviceCapabilities({...source,model:'bad\nvalue'}));assert.throws(()=>normalizeDeviceCapabilities({...source,methods:{...source.methods,face:'true'}}));
});
test('partial capability reports keep known support and explicit false overrides true',()=>{
 const capable=parseCapabilityOptions('FaceFunOn=1\nFingerFunOn=0\nDeviceName=Face reader');
 const partial=mergeDeviceCapabilities(capable,parseCapabilityOptions('IPAddress=192.168.1.50'));
 assert.deepEqual(partial.methods,capable.methods);assert.equal(partial.model,'Face reader');assert.equal(partial.deviceIp,'192.168.1.50');
 const unsupported=mergeDeviceCapabilities(partial,parseCapabilityOptions('FaceFunOn=0\nFingerFunOn=1'));
 assert.equal(unsupported.methods.face,false);assert.equal(unsupported.methods.fingerprint,true);
 assert.equal(mergeDeviceCapabilities(null,parseCapabilityOptions('FirmVer=firmware only')).methods.face,null);
});

test('comma-separated PUSH options retain each capability independently',()=>{
 const result=parseCapabilityOptions('FingerFunOn=1,FaceFunOn=1,FaceVersion=3.5,FirmVer=test');
 assert.equal(result.methods.face,true);assert.equal(result.methods.fingerprint,true);assert.equal(result.faceVersion,'3.5');
 assert.equal(parseCapabilityOptions('FingerFunOn=1,FaceFunOn=0').methods.face,false);
});

test('heartbeat INFO uses explicit function flags rather than counts or firmware',async()=>{
 const {parseCapabilityInfo}=await import('../lib/device-capabilities.mjs');
 const result=parseCapabilityInfo('Firmware test,0,0,0,192.168.1.20,10,3.5,15,0,111');
 assert.equal(result.methods.face,true);assert.equal(result.methods.fingerprint,true);assert.equal(result.faceVersion,'3.5');assert.equal(result.deviceIp,'192.168.1.20');
 assert.equal(parseCapabilityInfo('Firmware test,3,2,10,192.168.1.20,10,3.5,15,7,101').methods.face,false);
 assert.equal(parseCapabilityInfo('Firmware test,3,2,10,192.168.1.20,10,3.5,15,7,unknown').methods.face,null);
 assert.equal(parseCapabilityInfo('short,report'),null);assert.equal(parseCapabilityInfo(null),null);
 assert.equal(parseCapabilityInfo('x'.repeat(2049)),null);
});
