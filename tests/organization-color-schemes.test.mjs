import test from 'node:test';
import assert from 'node:assert/strict';
import {organizationColorSchemes,companyColorScheme,colorSchemeTheme} from '../lib/organization-color-schemes.mjs';
import {organizationTheme} from '../lib/organization-theme.mjs';
import {normalizeOrganizationTheme,companyTheme} from '../lib/organization-theme-options.mjs';
import {defaultOrganizationAccess,normalizeOrganizationAccess} from '../lib/organization-access.mjs';
import {publicUser} from '../lib/user-profile.mjs';
import {memberProfile} from '../lib/member-access.mjs';
import {contrastRatio} from '../lib/gym-theme.mjs';
const rgb=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));
test('the reference color schemes have distinct fixed palettes independent of logo pixels',()=>{
 assert.deepEqual(organizationColorSchemes.map(option=>option.name),['Default','Fresh','Light','Blue','Coffee','Ectoplasm','Midnight','Ocean','Sunrise']);
 const outputs=new Set();
 for(const option of organizationColorSchemes){
  assert.equal(normalizeOrganizationTheme(option.id),option.id);
  const tokens=organizationTheme([],option.id);
  assert.deepEqual(tokens,organizationTheme([255,0,0,255],option.id));
  assert.equal(tokens['--brand-design'],option.id);
  assert.equal(tokens['--brand-layout'],'standard');
  assert.ok(Object.keys(tokens).every(key=>key.startsWith('--brand-')));
  outputs.add(tokens['--brand-accent']);
 }
 assert.equal(outputs.size,9);
});
test('all schemes keep navigation, actions, tables and body text readable',()=>{
 for(const option of organizationColorSchemes){
  const t=colorSchemeTheme(option.id);
  for(const [foreground,background] of [['--brand-accent','--brand-surface'],['--brand-heading','--brand-canvas'],['--brand-ink','--brand-surface'],['--brand-muted','--brand-soft'],['--brand-navigation-ink','--brand-navigation'],['--brand-feature-ink','--brand-feature-surface']])assert.ok(contrastRatio(rgb(t[foreground]),rgb(t[background]))>=4.5,`${option.id}: ${foreground}`);
 }
});
test('color schemes survive company policy updates and are inherited by every company role',()=>{
 for(const option of organizationColorSchemes){
  const policy=normalizeOrganizationAccess({...defaultOrganizationAccess(),theme:option.id,attendance:{qr:false,biometric:true}});
  assert.deepEqual(policy.attendance,{qr:false,biometric:true});
  for(const role of ['admin','manager','supervisor'])assert.equal(publicUser({role,organization_access:policy}).gymTheme,option.id);
  assert.equal(memberProfile({organization_access:policy}).gymTheme,option.id);
 }
});
test('legacy choices map to palette selections without invalidating saved accounts',()=>{
 assert.equal(companyColorScheme('glassmorphism'),'fresh');
 assert.equal(companyColorScheme('neumorphism'),'default');
 assert.equal(companyColorScheme('minimalism'),'light');
 assert.equal(companyTheme(null),'default');
 assert.equal(companyTheme({theme:'bad'}),'default');
 assert.equal(colorSchemeTheme('url(https://invalid.test)'),null);
 assert.throws(()=>normalizeOrganizationTheme('#ff0000'));
});
