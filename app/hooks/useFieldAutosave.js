'use client';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {requestApi} from '../../lib/api-client.mjs';
import {createFieldSaveQueue} from '../../lib/field-save-queue.mjs';
export default function useFieldAutosave({enabled,record,id,resolveField,readValue,observe=[],validate=()=>null}){
 const formRef=useRef(null),config=useRef(null),marks=useRef(new Map()),epochs=useRef(new WeakMap()),mounted=useRef(true);
 const [fields,setFields]=useState({}),[closing,setClosing]=useState(false);config.current={resolveField,readValue,validate};
 const queue=useMemo(()=>createFieldSaveQueue({save:(field,value)=>requestApi('record-field','PATCH',{record,id,field,value},{silent:true}),onStatus:(field,status)=>{
  if(!mounted.current)return;setFields(previous=>({...previous,[field]:status}));
  for(const element of marks.current.get(field)||[]){if(!element.isConnected)continue;element.dataset.fieldSaveState=status.state;element.setAttribute('aria-description',status.state==='saved'?'Saved':status.message||status.state);if(status.state==='error')element.setAttribute('aria-invalid','true');else element.removeAttribute('aria-invalid');}
 }}),[record,id]);
 function mark(field,element){if(!element)return;let target=element;if(element.type==='checkbox'||element.type==='radio')target=element.closest('label')||element;if(element.type==='file'||element.type==='hidden')target=element.closest('[data-autosave-box],.member-photo-field,.user-editor-field,.staff-create-field')||element;const set=marks.current.get(field)||new Set();set.add(target);marks.current.set(field,set);}
 function controls(){return formRef.current?[...formRef.current.querySelectorAll('input,select,textarea')].filter(element=>!element.disabled&&!element.readOnly):[];}
 function stageElement(element,commit=false){if(!enabled||!element)return;const field=config.current.resolveField(element);if(!field)return;mark(field,element);queue.stage(field,config.current.readValue(field,formRef.current));if(!commit||!queue.dirty(field))return;const error=config.current.validate(field,formRef.current)||(!['hidden','file','checkbox','radio'].includes(element.type)&&!element.checkValidity()?element.validationMessage:null);if(error){queue.fail(field,error);return;}void queue.commit(field);}
 useLayoutEffect(()=>{
  if(!enabled||!formRef.current)return;
  for(const element of controls()){const field=config.current.resolveField(element);if(field)queue.prime(field,config.current.readValue(field,formRef.current));}
  for(const field of observe){const value=config.current.readValue(field,formRef.current);queue.prime(field,value);if(queue.stage(field,value)){
   const element=controls().find(node=>config.current.resolveField(node)===field);mark(field,element);
   if(!config.current.validate(field,formRef.current))void queue.commit(field);
  }}
 });
 useEffect(()=>{mounted.current=true;const epoch=(epochs.current.get(queue)||0)+1;epochs.current.set(queue,epoch);return()=>{mounted.current=false;queueMicrotask(()=>{if(epochs.current.get(queue)===epoch)queue.dispose();});};},[queue]);
 const handlers=enabled?{
  onClickCapture:event=>{const choice=event.target.closest?.('.country-menu button');if(choice){const input=choice.closest('.phone-input')?.querySelector('input[type=tel]');setTimeout(()=>stageElement(input,true),0);}},
  onInputCapture:event=>{const field=config.current.resolveField(event.target);if(field){mark(field,event.target);for(const element of marks.current.get(field)||[])element.dataset.fieldSaveState='dirty';}stageElement(event.target);},
  onChangeCapture:event=>{const element=event.target;setTimeout(()=>stageElement(element,element.tagName==='SELECT'||['checkbox','radio'].includes(element.type)),0);},
  onBlurCapture:event=>{const element=event.target;setTimeout(()=>stageElement(element,true),0);}
 }:{};
 async function flush(){
  if(!enabled)return true;
  const uploads=controls().map(element=>element.fieldSaveUpload).filter(Boolean);if(uploads.length){const results=await Promise.allSettled(uploads);if(results.some(result=>result.status==='rejected'))return false;await new Promise(resolve=>setTimeout(resolve,0));}
  const seen=new Set();for(const element of controls()){const field=config.current.resolveField(element);if(!field)continue;queue.stage(field,config.current.readValue(field,formRef.current));if(queue.dirty(field)){mark(field,element);const error=config.current.validate(field,formRef.current)||(!['hidden','file','checkbox','radio'].includes(element.type)&&!element.checkValidity()?element.validationMessage:null);if(error)queue.fail(field,error);else if(!seen.has(field)){seen.add(field);void queue.commit(field);}}}
  return queue.flush();
 }
 async function close(onClose){if(closing)return;setClosing(true);try{if(await flush())await onClose(queue.savedAny);}finally{if(mounted.current)setClosing(false);}}
 return {formRef,handlers,fields,closing,saving:Object.values(fields).some(value=>value.state==='saving'),savedAny:queue.savedAny,flush,close,stage(field){setTimeout(()=>{const element=controls().find(node=>config.current.resolveField(node)===field);if(element)stageElement(element,true);},0);}};
}
