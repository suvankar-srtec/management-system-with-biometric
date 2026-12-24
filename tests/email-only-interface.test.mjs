import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {deliveryPolicyError} from '../lib/delivery-policy.mjs';
import {sendPaymentPass} from '../lib/payment-whatsapp.mjs';
import {sendRenewalReminder} from '../lib/renewal-reminders.mjs';
import {auditApi} from '../lib/audit-api.js';
const parser=createRequire(import.meta.url)('next/dist/compiled/babel/parser');
function files(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(item=>item.isDirectory()?files(dir+'/'+item.name):/\.(js|mjs)$/.test(item.name)?[dir+'/'+item.name]:[]);}
test('visible labels and error text contain no retired messaging brand references',()=>{
 const violations=[];
 for(const path of files('app').concat(files('lib'))){const source=readFileSync(path,'utf8'),ast=parser.parse(source,{sourceType:'module',plugins:['jsx']});
  function visit(node){if(!node||typeof node!=='object')return;if(['StringLiteral','TemplateElement','JSXText'].includes(node.type)&&/\b(?:WhatsApp|WapMonkey)\b/.test(source.slice(node.start,node.end)))violations.push(path);for(const [key,value]of Object.entries(node))if(!['loc','tokens','comments'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
  visit(ast);
 }assert.deepEqual(violations,[]);
});
test('public recovery accepts email delivery and refuses retired messaging actions',()=>{
 assert.equal(deliveryPolicyError('otp-request',{channel:'email'}),null);
 for(const action of ['otp-request','member-otp-request'])assert.equal(deliveryPolicyError(action,{channel:'whatsapp'}).status,400);
 for(const action of ['credentials','whatsapp-gate-pass'])assert.equal(deliveryPolicyError(action).status,410);
 assert.equal(deliveryPolicyError('login'),null);
});
test('automatic passes use the email-only path even for legacy accounts with messaging access',async()=>{
 let emailOnly=false;const sql=async()=>[{id:45,member_id:9}];
 await sendPaymentPass(sql,{id:8,role:'admin'},{memberId:9},async(action,request,user,db,options)=>{emailOnly=options.emailOnly;return Response.json({email:{accepted:true}});});assert.equal(emailOnly,true);
});
test('reminders never dispatch through the retired channel',async()=>{
 assert.equal(await sendRenewalReminder({name:'Test'},'whatsapp',{fetcher:()=>{throw Error('Must not send');}}),false);
});
test('historical audit labels are presented neutrally without changing stored rows',async()=>{
 const original=[{id:'1',entity:'WhatsApp'}];const response=await auditApi(new Request('https://app.test/api/audit?summary=1'),{role:'superadmin'},async()=>original);assert.equal((await response.json()).records[0].entity,'Messages');assert.equal(original[0].entity,'WhatsApp');
});
