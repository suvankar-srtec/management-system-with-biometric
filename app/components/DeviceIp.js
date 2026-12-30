export default function DeviceIp({device}){
 const local=device.ip_address||device.deviceIp||device.address,publicIp=device.detectedIp;
 return <span style={{display:'grid',gap:4}}><code>{local||publicIp||'Not reported'}</code>{!local&&publicIp&&<small style={{fontSize:11,color:'#64748b'}}>Public connection IP</small>}</span>;
}
