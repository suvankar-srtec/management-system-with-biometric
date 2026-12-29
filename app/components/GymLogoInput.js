'use client';
import {MessageNotice} from './MessagePopup';

import {useState} from 'react';

export default function GymLogoInput({id,defaultValue='',required=false,onChange}) {
 const [logo,setLogo]=useState(defaultValue),[error,setError]=useState('');
 async function choose(event){
  const file=event.target.files?.[0];setError('');
  if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){event.target.value='';setError('Choose a JPG, PNG or WebP image up to 2 MB');return;}
  const input=event.target;const pending=new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});input.fieldSaveUpload=pending;try{const data=await pending;setLogo(data);onChange?.(data);}catch{setError('Unable to read logo');}finally{input.fieldSaveUpload=null;}
 }
 return <><input type="hidden" name="gymLogo" value={logo}/><div className="gym-logo-input">{logo&&<img src={logo} alt="Organization logo preview"/>}<input id={id} type="file" required={required&&!logo} accept="image/jpeg,image/png,image/webp" onChange={choose}/>{logo&&<button type="button" className="secondary" onClick={()=>{setLogo('');onChange?.('');document.getElementById(id).value='';}}>Remove</button>}</div>{error&&<MessageNotice>{error}</MessageNotice>}</>;
}
