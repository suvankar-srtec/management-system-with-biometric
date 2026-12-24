import {organizationColorSchemes} from './organization-color-schemes.mjs';
export const organizationThemeOptions=Object.freeze([
 {id:'neumorphism',name:'Neumorphism',description:'Soft raised surfaces with matching backgrounds and inset controls.'},
 {id:'glassmorphism',name:'Glassmorphism',description:'Translucent frosted panels over a layered logo-colour backdrop.'},
 {id:'skeuomorphism',name:'Skeuomorphism',description:'Tactile textured panels, polished controls and realistic depth.'},
 {id:'claymorphism',name:'Claymorphism',description:'Puffy rounded cards with soft highlights and inflated shadows.'},
 {id:'minimalism',name:'Minimalism',description:'Clean white surfaces, fine borders and restrained logo-colour accents.'},
 {id:'flat',name:'Flat Design',description:'Solid logo-colour sections, simple controls and clear typography.'},
]);
const aliases={logo:'neumorphism',soft:'claymorphism',midnight:'skeuomorphism',complement:'flat',warm:'minimalism',bento:'minimalism',brutalism:'flat',cool:'glassmorphism',material:'flat','soft-ui':'claymorphism',dark:'neumorphism',fluent:'glassmorphism',gradient:'flat',swiss:'minimalism'};
export function normalizeOrganizationTheme(value){if(organizationColorSchemes.some(option=>option.id===value))return value;const id=Object.hasOwn(aliases,value)?aliases[value]:value;if(!organizationThemeOptions.some(option=>option.id===id))throw Error('Select a valid company theme');return id;}
export function companyTheme(policy){try{if(typeof policy==='string')policy=JSON.parse(policy);return normalizeOrganizationTheme(policy?.theme??'default');}catch{return 'default';}}
