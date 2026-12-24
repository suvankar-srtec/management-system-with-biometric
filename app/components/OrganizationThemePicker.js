'use client';
import {useId} from 'react';
import {organizationColorSchemes,companyColorScheme} from '../../lib/organization-color-schemes.mjs';
import styles from './OrganizationThemePicker.module.css';
export default function OrganizationThemePicker({value='default',onChange,disabled=false}){
 const group=useId(),selected=companyColorScheme(value);
 return <fieldset className={styles.picker} disabled={disabled}>
  <legend>Company Color Scheme</legend><div className={styles.grid}>
   {organizationColorSchemes.map(option=><label key={option.id} className={styles.option} data-selected={selected===option.id}>
    <span className={styles.name}><input type="radio" name={group} value={option.id} checked={selected===option.id} onChange={()=>onChange(option.id)}/><span>{option.name}</span></span>
    <span className={styles.swatches} aria-hidden="true">{option.colors.map(color=><span key={color} style={{backgroundColor:color}}/>)}</span>
   </label>)}
  </div>
 </fieldset>;
}
