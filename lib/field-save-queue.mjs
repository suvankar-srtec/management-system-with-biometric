export function createFieldSaveQueue({save,onStatus=()=>{}}){
 const baseline=new Map(),latest=new Map(),pending=new Map(),errors=new Map();let work=null,current=null,disposed=false,savedAny=false;
 const encode=value=>JSON.stringify(value);
 function status(field,state,message=''){onStatus(field,{state,message});}
 async function pump(){
  if(work)return work;
  work=(async()=>{while(pending.size&&!disposed){const [field,item]=pending.entries().next().value;pending.delete(field);current={field,...item};status(field,'saving');
   try{await save(field,item.value);baseline.set(field,item.snapshot);savedAny=true;errors.delete(field);status(field,latest.get(field)?.snapshot===item.snapshot?'saved':'dirty');}
   catch(error){errors.set(field,error.message||'Unable to save');status(field,latest.get(field)?.snapshot===item.snapshot?'error':'dirty',error.message||'Unable to save');}
   finally{current=null;}
  }})().finally(()=>{work=null;});
  return work;
 }
 return {
  prime(field,value){if(value===undefined||baseline.has(field))return;const item={value,snapshot:encode(value)};baseline.set(field,item.snapshot);latest.set(field,item);},
  stage(field,value){if(value===undefined||disposed)return false;const snapshot=encode(value);if(!baseline.has(field)){this.prime(field,value);return false;}if(latest.get(field)?.snapshot===snapshot)return baseline.get(field)!==snapshot;latest.set(field,{value,snapshot});errors.delete(field);if(pending.has(field))pending.set(field,{value,snapshot});status(field,baseline.get(field)===snapshot&&current?.field!==field?'clean':'dirty');return baseline.get(field)!==snapshot||current?.field===field&&current.snapshot!==snapshot;},
  commit(field){const item=latest.get(field);if(!item||disposed)return Promise.resolve();if(baseline.get(field)===item.snapshot&&!(current?.field===field&&current.snapshot!==item.snapshot)){pending.delete(field);return work||Promise.resolve();}if(current?.field===field&&current.snapshot===item.snapshot)return work;pending.set(field,item);return pump();},
  fail(field,message){errors.set(field,message);status(field,'error',message);},
  dirty(field){return latest.has(field)&&latest.get(field).snapshot!==baseline.get(field)||current?.field===field;},
  async flush(){await (work||pump());return errors.size===0&&[...latest].every(([field,item])=>baseline.get(field)===item.snapshot);},
  get saving(){return !!work;},get savedAny(){return savedAny;},
  dispose(){disposed=true;pending.clear();}
 };
}
