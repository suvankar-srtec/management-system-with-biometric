'use client';
import {useEffect} from 'react';
import {organizationTheme} from '../../lib/organization-theme.mjs';
export default function OrganizationTheme({selection='default'}){
 useEffect(()=>{
  const root=document.documentElement,theme=organizationTheme([],selection),properties=Object.keys(theme);
  for(const [key,value] of Object.entries(theme))root.style.setProperty(key,value);
  root.dataset.organizationTheme=theme['--brand-design'];
  root.dataset.companyColorScheme='true';
  return()=>{for(const key of properties)root.style.removeProperty(key);delete root.dataset.organizationTheme;delete root.dataset.companyColorScheme;};
 },[selection]);
 return null;
}
