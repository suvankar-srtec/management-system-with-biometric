'use client';
import {useEffect,useRef} from 'react';
export default function HomepageMotion({children,className}){
 const root=useRef(null);
 useEffect(()=>{
  const page=root.current,preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  let observer;
  function setup(){
   observer?.disconnect();
   const items=page.querySelectorAll('[data-home-reveal]');
   for(const item of items)delete item.dataset.revealState;
   if(preference.matches||!('IntersectionObserver' in window))return;
   observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){entry.target.dataset.revealState='visible';observer.unobserve(entry.target);}
   },{threshold:0,rootMargin:'0px 0px -24px 0px'});
   for(const item of items){
    if(item.getBoundingClientRect().top<window.innerHeight-24)item.dataset.revealState='visible';
    else{item.dataset.revealState='waiting';observer.observe(item);}
   }
  }
  setup();preference.addEventListener('change',setup);
  return()=>{observer?.disconnect();preference.removeEventListener('change',setup);};
 },[]);
 return <div ref={root} className={className} id="top">{children}</div>;
}
