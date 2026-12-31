 'use client';
import {useEffect,useState} from 'react';import {requestApi} from '../../lib/api-client.mjs';
export const packageEvent='gym-plan-packages-changed';
export function packagesChanged(){window.dispatchEvent(new Event(packageEvent));}
export default function usePlanPackages({adminId,enabled=true}={}){const [packages,setPackages]=useState(null),[error,setError]=useState('');const endpoint='plan-packages'+(adminId?'?adminId='+adminId:'');useEffect(()=>{if(!enabled){setPackages(null);return;}let current=true;const load=()=>requestApi(endpoint,'GET',undefined,{silent:true}).then(rows=>{if(current){setPackages(rows.map(row=>row.name));setError('');}}).catch(e=>{if(current)setError(e.message);});void load();window.addEventListener(packageEvent,load);window.addEventListener('focus',load);return()=>{current=false;window.removeEventListener(packageEvent,load);window.removeEventListener('focus',load);};},[endpoint,enabled]);return {packages,error,endpoint,setPackages};}
