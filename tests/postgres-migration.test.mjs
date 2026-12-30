import test from 'node:test';
import assert from 'node:assert/strict';
import {directNeonUrl,quoteIdentifier,compareTableCounts} from '../lib/postgres-migration.mjs';
test('source export uses a direct Neon connection with verified TLS',()=>{
 const url=new URL(directNeonUrl('postgresql://test:synthetic@ep-example-pooler.eu-central-1.aws.neon.tech/test?sslmode=require&channel_binding=require'));
 assert.equal(url.hostname,'ep-example.eu-central-1.aws.neon.tech');assert.equal(url.searchParams.get('sslmode'),'verify-full');assert.equal(url.searchParams.get('channel_binding'),'require');
 for(const value of ['postgresql://localhost/test','https://example.neon.tech/test','postgresql://example.neon.tech.evil.test/test'])assert.throws(()=>directNeonUrl(value));
});
test('catalog identifiers are safely quoted and exact table counts are required',()=>{
 assert.equal(quoteIdentifier('table"name'),'"table""name"');
 assert.deepEqual(compareTableCounts({users:'2',members:'1'},{users:'2',members:'1'}),{tables:2,matched:true});
 for(const rows of [{users:'2'},{users:'2',members:'2'},{users:'2',members:'1',extra:'0'}])assert.throws(()=>compareTableCounts({users:'2',members:'1'},rows));
});
