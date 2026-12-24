import {contrastRatio} from './gym-theme.mjs';

export const organizationColorSchemes=Object.freeze([
 {id:'default',name:'Default',colors:['#333333','#3858e9','#7d8eff'],navigation:'#252529',accent:'#3858e9'},
 {id:'fresh',name:'Fresh',colors:['#1d2327','#2c3338','#2271b1','#72aee6'],navigation:'#1d2327',accent:'#2271b1'},
 {id:'light',name:'Light',colors:['#e5e5e5','#999999','#d64e07','#0085ba'],navigation:'#e5e5e5',accent:'#b83e00',navigationInk:'#262626'},
 {id:'blue',name:'Blue',colors:['#173952','#285b80','#4383b0','#e6ac40'],navigation:'#173952',accent:'#285b80'},
 {id:'coffee',name:'Coffee',colors:['#39312b','#635044','#956b46','#a2a77c'],navigation:'#39312b',accent:'#78563c'},
 {id:'ectoplasm',name:'Ectoplasm',colors:['#38284d','#523b70','#727b42','#d97513'],navigation:'#38284d',accent:'#654580'},
 {id:'midnight',name:'Midnight',colors:['#252b30','#363f46','#69a8bb','#d94336'],navigation:'#252b30',accent:'#b43830'},
 {id:'ocean',name:'Ocean',colors:['#293e43','#3d5a63','#5a7e59','#aaa08b'],navigation:'#293e43',accent:'#4f704e'},
 {id:'sunrise',name:'Sunrise',colors:['#752928','#963c38','#b66b21','#cfb313'],navigation:'#752928',accent:'#963c38'},
].map(option=>Object.freeze({...option,colors:Object.freeze(option.colors)})));

const legacy={neumorphism:'default',glassmorphism:'fresh',skeuomorphism:'coffee',claymorphism:'sunrise',minimalism:'light',flat:'blue'};
export function companyColorScheme(value){return organizationColorSchemes.some(option=>option.id===value)?value:(Object.hasOwn(legacy,value)?legacy[value]:'default');}
const rgb=hex=>hex.slice(1).match(/../g).map(part=>parseInt(part,16));
const hex=values=>'#'+values.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('');
export function colorSchemeTheme(selection){
 const scheme=organizationColorSchemes.find(option=>option.id===selection);
 if(!scheme)return null;
 let color=rgb(scheme.accent);
 while(contrastRatio(color,[255,255,255])<4.5)color=color.map(value=>Math.floor(value*.96));
 const accent=hex(color),tint=amount=>hex(color.map(value=>255*(1-amount)+value*amount)),shade=amount=>hex(color.map(value=>value*amount));
 const light=scheme.id==='light',navigationInk=scheme.navigationInk||'#ffffff';
 return {
  '--brand-design':scheme.id,'--brand-layout':'standard','--brand-accent':accent,'--brand-hover':shade(.8),'--brand-rgb':color.join(','),
  '--brand-secondary':scheme.colors[1],'--brand-navigation':scheme.navigation,'--brand-navigation-ink':navigationInk,'--brand-nav-ink':navigationInk,
  '--brand-nav-item':scheme.navigation,'--brand-nav-active':accent,'--brand-nav-hover':light?'#d2d2d2':shade(.65),'--brand-nav-image':'none',
  '--brand-canvas':light?'#f5f5f5':tint(.035),'--brand-canvas-image':'none','--brand-surface':'#ffffff','--brand-alt-surface':tint(.018),'--brand-surface-image':'none',
  '--brand-soft':tint(.065),'--brand-border':tint(.22),'--brand-ink':'#20252b','--brand-muted':'#526071','--brand-heading':shade(.7),
  '--brand-topbar':'#ffffff','--brand-topbar-ink':shade(.7),'--brand-topbar-image':'none','--brand-feature-surface':accent,'--brand-feature-ink':'#ffffff',
  '--brand-radius':'12px','--brand-control-radius':'8px','--brand-card-edge':'1px','--brand-card-shadow':'0 3px 12px #16203008','--brand-control-shadow':'none','--brand-backdrop':'none',
  '--brand-chart':scheme.colors[scheme.colors.length-1],'--brand-chart-image':'none',
 };
}
