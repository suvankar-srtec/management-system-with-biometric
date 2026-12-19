export function validatePunch(value){
 if(!value||typeof value!=='object')throw new Error('Invalid attendance event');
 const {pin,deviceTime,status,verify,workcode=''}=value;
 if(typeof pin!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(pin)||typeof deviceTime!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(deviceTime))throw new Error('Invalid attendance event');
 const parsed=new Date(deviceTime.replace(' ','T')+'Z');
 if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,19).replace('T',' ')!==deviceTime)throw new Error('Invalid device time');
 if([status,verify,workcode].some(v=>typeof v!=='string'||!/^\d{0,10}$/.test(v)))throw new Error('Invalid attendance flags');
 return {pin,deviceTime,status,verify,workcode};
}

export async function boundedJson(request,limit=128*1024){
 const reader=request.body?.getReader();if(!reader)throw new Error('Request body required');
 let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new Error('Request too large');}chunks.push(value);}}
 finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
