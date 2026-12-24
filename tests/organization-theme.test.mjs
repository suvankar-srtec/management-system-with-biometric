import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {organizationTheme} from '../lib/organization-theme.mjs';
import {organizationThemeOptions,companyTheme,normalizeOrganizationTheme} from '../lib/organization-theme-options.mjs';
import {organizationColorSchemes} from '../lib/organization-color-schemes.mjs';
import {contrastRatio} from '../lib/gym-theme.mjs';
const rgb=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));
const legacy=['neumorphism','glassmorphism','skeuomorphism','claymorphism','minimalism','flat'];
test('every old saved design renders a fixed color palette with the standard layout',()=>{
 for(const id of legacy){const theme=organizationTheme([],id);assert.equal(theme['--brand-layout'],'standard');assert.ok(organizationColorSchemes.some(option=>option.id===theme['--brand-design']));assert.ok(!legacy.includes(theme['--brand-design']));}
});
test('logo colors do not alter the chosen palette or layout',()=>{
 for(const id of [...legacy,...organizationColorSchemes.map(option=>option.id)])assert.deepEqual(organizationTheme([],id),organizationTheme([240,0,0,255],id));
});
test('theme tokens remain namespaced and semantic status colors stay separate',()=>{
 const theme=organizationTheme([]);assert.ok(Object.keys(theme).every(key=>key.startsWith('--brand-')));assert.equal(theme['--gym-accent'],undefined);assert.equal(theme['--navigation-blue'],undefined);
});
test('all legacy and new themes keep readable text and navigation',()=>{
 for(const id of [...legacy,...organizationColorSchemes.map(option=>option.id)]){const t=organizationTheme([],id);for(const [ink,surface] of [['--brand-ink','--brand-surface'],['--brand-heading','--brand-canvas'],['--brand-navigation-ink','--brand-navigation'],['--brand-feature-ink','--brand-feature-surface']])assert.ok(contrastRatio(rgb(t[ink]),rgb(t[surface]))>=4.5,id);}
});
test('theme selections remain validated and legacy records remain readable',()=>{
 assert.equal(companyTheme(null),'default');assert.equal(companyTheme({theme:'cool'}),'glassmorphism');assert.equal(companyTheme({theme:'invalid'}),'default');assert.throws(()=>normalizeOrganizationTheme('url(javascript:bad)'));
});
test('midnight is a color scheme and never resolves to the old horizontal layout',()=>{
 const theme=organizationTheme([],'midnight');assert.equal(theme['--brand-design'],'midnight');assert.equal(theme['--brand-layout'],'standard');assert.equal(theme['--brand-surface-image'],'none');
});
test('all old alias selections use the same standard geometry',()=>{
 for(const id of ['logo','cool','warm','bento','brutalism','material','soft-ui','dark','fluent','gradient','swiss'])assert.equal(organizationTheme([],id)['--brand-layout'],'standard',id);
});
test('company color tokens keep card and control geometry identical',()=>{
 const keys=['--brand-layout','--brand-radius','--brand-control-radius','--brand-card-edge','--brand-card-shadow','--brand-control-shadow','--brand-backdrop'];const baseline=organizationTheme([],'default');for(const option of organizationColorSchemes)for(const key of keys)assert.equal(organizationTheme([],option.id)[key],baseline[key],option.id+' '+key);
});
test('runtime theme stylesheet contains no design-specific navigation or dashboard layouts',()=>{
 const css=readFileSync(new URL('../app/organization-theme.css',import.meta.url),'utf8');assert.doesNotMatch(css,/data-organization-theme=/);assert.doesNotMatch(css,/grid-template|grid-column|grid-row|flex-direction|position:|margin-left|width:100%/);
});
test('every stored design option resolves without activating its old layout identifier',()=>{
 for(const option of organizationThemeOptions)assert.ok(organizationColorSchemes.some(scheme=>scheme.id===organizationTheme([],option.id)['--brand-design']));
});
