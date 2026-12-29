import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceHeartbeatAuditQuery} from '../scripts/biometric-audit-telemetry.mjs';
test('heartbeat audit filtering is restricted to device telemetry and preserves business-change auditing',()=>{
 const query=deviceHeartbeatAuditQuery((parts,...values)=>{assert.equal(values.length,0);return parts.join('');});
 assert.match(query,/TG_OP='UPDATE' AND TG_TABLE_NAME='biometric_devices'/);
 const ignored=query.match(/ARRAY\[([^\]]+)\]/)[1];
 for(const field of ['last_seen_at','device_contact_at','capabilities_seen_at','receiver_registered_at'])assert.ok(ignored.includes("'"+field+"'"));
 for(const field of ['name','serial','admin_id','location_id','enabled','released_at','token_hash'])assert.equal(ignored.includes("'"+field+"'"),false,field+' must still be audited');
 assert.match(query,/IS NOT DISTINCT FROM/);assert.match(query,/record_business_audit/);assert.match(query,/TG_OP='DELETE'/);assert.match(query,/TG_OP='INSERT'/);
});
