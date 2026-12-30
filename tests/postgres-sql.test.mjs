import test from 'node:test';
import assert from 'node:assert/strict';
import {postgresSql} from '../lib/postgres-sql.mjs';
import {withAuditActor} from '../lib/audit-database.mjs';
function fixture({failure,rollbackFailure=false}={}){
 const calls=[],released=[];
 const client={query:async spec=>{calls.push(spec);if(failure!==undefined&&spec.text===failure||rollbackFailure&&spec==='ROLLBACK')throw Error('Synthetic failure');return {rows:[{ok:spec.text||spec}]};},release:broken=>released.push(broken)};
 const pool={query:client.query,connect:async()=>client,end:async()=>{}};
 return {sql:postgresSql(pool),calls,released};
}
test('tagged SQL is parameterized, lazy and executed once per awaited query',async()=>{
 const {sql,calls}=fixture();const query=sql`SELECT ${"x';DROP TABLE users;--"} AS name, ${8} AS id`;
 assert.equal(calls.length,0);await query;await query;assert.equal(calls.length,1);
 assert.equal(calls[0].text,'SELECT $1 AS name, $2 AS id');assert.deepEqual(calls[0].values,["x';DROP TABLE users;--",8]);
 assert.throws(()=>sql('SELECT unsafe'));
});
test('transactions execute all queries sequentially on the checked out client',async()=>{
 const {sql,calls,released}=fixture();const result=await sql.transaction([sql`SELECT ${1}`,sql.query('SELECT $1',[2])]);
 assert.equal(result.length,2);assert.equal(calls[0],'BEGIN');assert.equal(calls[1].values[0],1);assert.equal(calls[2].values[0],2);assert.equal(calls[3],'COMMIT');assert.deepEqual(released,[false]);
});
test('failed transactions roll back, preserve the original error and release connections',async()=>{
 const {sql,calls,released}=fixture({failure:'FAIL'});
 await assert.rejects(sql.transaction([sql.query('FAIL'),sql.query('MUST NOT RUN')]),/Synthetic failure/);
 assert.equal(calls.at(-1),'ROLLBACK');assert.equal(calls.length,3);assert.deepEqual(released,[false]);
 const broken=fixture({failure:'FAIL',rollbackFailure:true});await assert.rejects(broken.sql.transaction([broken.sql.query('FAIL')]));assert.deepEqual(broken.released,[true]);
});
test('audit context and write commit in the same transaction',async()=>{
 const {sql,calls}=fixture();const audited=withAuditActor(sql,{id:8,public_id:'ad08',name:'Admin'});
 const query=audited`UPDATE members SET name=${'Changed'} WHERE id=${7}`;assert.equal(calls.length,0);
 await query;assert.equal(calls[0],'BEGIN');assert.match(calls[1].text,/set_config/);assert.match(calls[2].text,/UPDATE members/);assert.equal(calls[3],'COMMIT');
 calls.length=0;await audited.transaction([audited`UPDATE members SET name=${'Second'}`]);
 assert.equal(calls.length,4);assert.match(calls[1].text,/set_config/);assert.match(calls[2].text,/UPDATE members/);
});
test('transaction options are validated before connecting',async()=>{
 const {sql,calls}=fixture();await assert.rejects(sql.transaction([Promise.resolve([])]),/INVALID_TRANSACTION/);
 await assert.rejects(sql.transaction([],{isolationLevel:'serializable; DROP TABLE users'}),/INVALID_TRANSACTION_ISOLATION/);assert.equal(calls.length,0);
 await sql.transaction(tx=>[tx`SELECT 1`],{isolationLevel:'Serializable',readOnly:true,deferrable:true});assert.equal(calls[0],'BEGIN ISOLATION LEVEL SERIALIZABLE READ ONLY DEFERRABLE');
});
