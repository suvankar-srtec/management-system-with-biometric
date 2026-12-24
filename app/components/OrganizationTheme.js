'use client';
import {useEffect} from 'react';
import {colorSchemeTheme} from '../../lib/organization-color-schemes.mjs';
import {organizationTheme} from '../../lib/organization-theme.mjs';
const cache=new Map();
export default function OrganizationTheme({logo,selection='default'}){
 useEffect(()=>{const root=document.documentElement;let active=true,image=null,properties=[];
  const clear=()=>{properties.forEach(key=>root.style.removeProperty(key));delete root.dataset.organizationTheme;delete root.dataset.companyColorScheme;};
  const apply=theme=>{if(!active)return;properties=Object.keys(theme);for(const [key,value] of Object.entries(theme))root.style.setProperty(key,value);root.dataset.organizationTheme=theme['--brand-design'];if(colorSchemeTheme(theme['--brand-design']))root.dataset.companyColorScheme='true';};
  const palette=colorSchemeTheme(selection);
  if(palette)apply(palette);
  else if(logo){const saved=cache.get(selection+logo);if(saved)apply(saved);else{image=new Image();image.crossOrigin='anonymous';image.onload=()=>{if(!active)return;try{const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)return;context.drawImage(image,0,0,64,64);const theme=organizationTheme(context.getImageData(0,0,64,64).data,selection);if(cache.size>=8)cache.delete(cache.keys().next().value);cache.set(selection+logo,theme);apply(theme);}catch{clear();}};image.onerror=clear;image.src=logo;}}
  return()=>{active=false;if(image){image.onload=null;image.onerror=null;}clear();};
 },[logo,selection]);
 return null;
}
