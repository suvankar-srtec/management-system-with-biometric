'use client';
import { useEffect, useRef, useState } from 'react';
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js';
import * as flags from 'country-flag-icons/react/3x2';

const names = new Intl.DisplayNames(['en'], {type:'region'});
const countries = getCountries().sort((a,b)=>names.of(a).localeCompare(names.of(b),'en'));
export default function PhoneInput({id,defaultValue='',required=true,name='phone',countryName='country',placeholder,onValueChange,autoComplete='tel-national',pattern,maxLength=20}) {
 const [initial]=useState(()=>{
  const parsed=parsePhoneNumberFromString(defaultValue);
  const country=parsed?.country||countries.find(code=>getCountryCallingCode(code)===parsed?.countryCallingCode)||'IN';
  return {country,number:parsed?.nationalNumber||defaultValue};
 });
 const [country,setCountry]=useState(initial.country),[number,setNumber]=useState(initial.number);
 const [menuOpen,setMenuOpen]=useState(false);
 useEffect(()=>{onValueChange?.({phone:number,country});},[number,country,onValueChange]);
 const menu=useRef(null);
 const Flag=flags[country];
 return <div className="phone-input">
  <input type="hidden" name={countryName} value={country}/>
  <details ref={menu} className="country-picker" onToggle={event=>setMenuOpen(event.currentTarget.open)}>
   <summary aria-label={`Country: ${names.of(country)} +${getCountryCallingCode(country)}`}><Flag aria-hidden="true"/> +{getCountryCallingCode(country)} <span aria-hidden="true">▾</span></summary>
   {menuOpen&&<div className="country-menu">{countries.map(code=>{const Icon=flags[code];return <button type="button" key={code} onClick={()=>{setCountry(code);menu.current.open=false;}} aria-pressed={code===country}>{Icon&&<Icon aria-hidden="true"/>}<span>{names.of(code)}</span><span>+{getCountryCallingCode(code)}</span></button>;})}</div>}
  </details>
  <input id={id} name={name} placeholder={placeholder} aria-label={placeholder||'Phone number'} type="tel" inputMode="tel" autoComplete={autoComplete} pattern={pattern} required={required} defaultValue={initial.number} onChange={event=>setNumber(event.target.value)} maxLength={maxLength}/>
 </div>;
}
