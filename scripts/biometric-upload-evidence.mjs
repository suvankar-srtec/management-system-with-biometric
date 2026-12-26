// Inspect only the metadata needed to correlate a fresh upload with an active
// enrollment. Never return template bytes, names, passwords or card numbers.
export function biometricUploadEvidence(payload){
 if(!Buffer.isBuffer(payload)||payload.length>1024*1024)return [];
 const evidence=[],seen=new Set();
 for(const line of payload.toString('utf8').split(/\r?\n/)){
  const fields={};for(const match of line.matchAll(/(?:^|[\t ])([A-Za-z][A-Za-z0-9]*)=([^\t ]*)/g)){
   const key=match[1].toLowerCase();if(['pin','type','valid','tmp'].includes(key))fields[key]=match[2];
  }
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(fields.pin||'')||fields.valid!=='1'||!['1','2','9'].includes(fields.type)||!/^[A-Za-z0-9+/]+={0,2}$/.test(fields.tmp||''))continue;
  const type=Number(fields.type),key=fields.pin+':'+type;if(seen.has(key))continue;seen.add(key);evidence.push({pin:fields.pin,type});
 }
 return evidence;
}
