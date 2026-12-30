import test from 'node:test';
import assert from 'node:assert/strict';
import {biometricVaultApi} from '../lib/biometric-vault-api.js';
import {syncDeviceNames} from '../lib/biometric-name-sync.mjs';
const request=body=>new Request('https://app.test/api/biometric-vault',{method:'POST',body:JSON.stringify(body)});
const device={id:4,serial:'TEST',admin_id:8,location_id:3,member_expiry_guard:true};
process.env.BIOMETRIC_BACKUP_KEY='a'.repeat(64);
test('opted-in reader reconciles expiry before claiming removal and retains scope and enrollment guards',async()=>{
 const calls=[];const response=await biometricVaultApi(request({action:'claim',restoreOnly:true,archivedRemoval:true}),device,async(parts,...values)=>{calls.push({query:parts.join('?'),values});return [];});assert.equal(response.status,200);assert.match(calls[0].query,/reconcile_member_expiry_guard/);assert.deepEqual(calls[0].values,[4]);assert.match(calls[1].query,/expiry_guard/);assert.match(calls[1].query,/NOT biometric_restore_eligible\('member',p.id\)/);assert.match(calls[1].query,/r.dispatched_at IS NOT NULL/);
});
test('expiry removal leases recheck that the member has not renewed',async()=>{
 let query;const response=await biometricVaultApi(request({action:'renew',id:1,leaseToken:'b'.repeat(64)}),device,async parts=>{query=parts.join('?');return [];});assert.equal(response.status,409);assert.match(query,/q.operation<>'remove' OR NOT biometric_restore_eligible/);
});
test('name updates cannot recreate removed expired members on an opted-in reader',async()=>{
 const calls=[];await syncDeviceNames(async(parts,...values)=>{calls.push({query:parts.join('?'),values});return [];},device,[]);const query=calls.at(-1);assert.match(query.query,/p.id IS NULL OR biometric_restore_eligible\('member',p.id\)/);assert.ok(query.values.includes(false));
});
