'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {pendingLoading} from '../../lib/loading-state.mjs';
export default function LoadingOverlay(){
 const [visible,setVisible]=useState(false),overlay=useRef(null);
 useEffect(()=>{
  let showTimer,active=false;
  const update=()=>{
   if(pendingLoading()===0){
    active=false;clearTimeout(showTimer);setVisible(false);
   }else if(!active){
    active=true;
    showTimer=setTimeout(()=>setVisible(true),200);
   }
  };
  window.addEventListener('membership-loading',update);
  update();
  return()=>{clearTimeout(showTimer);window.removeEventListener('membership-loading',update);};
 },[]);
 useEffect(()=>{
  if(!visible)return;
  const previous=document.activeElement,states=new Map(),oldScrollLock=document.body.getAttribute('data-fullscreen-loading');
  const element=overlay.current;try{element?.showPopover?.();}catch{}
  const block=()=>{for(const element of document.body.children){if(element===overlay.current||['SCRIPT','STYLE','LINK'].includes(element.tagName)||states.has(element))continue;states.set(element,element.inert);element.inert=true;}};
  block();const observer=new MutationObserver(block);observer.observe(document.body,{childList:true});document.body.setAttribute('data-fullscreen-loading','true');overlay.current?.focus({preventScroll:true});
  return()=>{observer.disconnect();for(const [element,inert]of states)element.inert=inert;if(oldScrollLock===null)document.body.removeAttribute('data-fullscreen-loading');else document.body.setAttribute('data-fullscreen-loading',oldScrollLock);try{element?.hidePopover?.();}catch{}if(previous?.isConnected)previous.focus?.({preventScroll:true});};
 },[visible]);
 return visible?createPortal(<div ref={overlay} popover="manual" data-loading-overlay="" className="global-loading-overlay" role="status" aria-live="polite" aria-atomic="true" aria-label="Loading, please wait" tabIndex={-1}><div className="global-loading-card"><span className="global-loading-spinner" aria-hidden="true"/><span>Loading<span className="global-loading-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></span></div></div>,document.body):null;
}
