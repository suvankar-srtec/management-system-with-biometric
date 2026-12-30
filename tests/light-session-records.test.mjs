import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSessionAccess} from '../lib/session-read-api.js';
test('light checks omit password hashes and image bytes and still reject revoked accounts immediately',async()=>{
 const req=new Request('https://app.test/api/device-info');req.cookies={get:()=>({value:'test-token'})};let enabled=true,reads=0;
 const sql=async(parts)=>{reads++;const query=parts.join('?');assert.match(query,/to_jsonb\(u\)-'gym_logo'-'password'/);assert.match(query,/gym_account_enabled/);assert.match(query,/s.expires_at>NOW\(\)/);return [{account:{id:8,role:'admin',public_id:'ad08',password_ready:true},account_enabled:enabled,subscription_active:true,logo_revision:'digest'}];};
 const first=await resolveSessionAccess(req,sql,{light:true});assert.equal(first.user.id,8);assert.equal(first.user.password,undefined);assert.equal(first.user.gym_logo,undefined);
 enabled=false;assert.equal((await resolveSessionAccess(req,sql,{light:true})).status,401);assert.equal(reads,2);
});
