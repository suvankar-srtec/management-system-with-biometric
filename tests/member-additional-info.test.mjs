import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMemberAdditionalInfo} from '../lib/member-additional-info.mjs';
test('key/value details trim text, omit empty rows and preserve omitted edits',()=>{
 assert.deepEqual(normalizeMemberAdditionalInfo(undefined),{rows:undefined});
 assert.deepEqual(normalizeMemberAdditionalInfo([{key:'',value:''},{key:' Goal ',value:' Fitness '}]),{rows:[{key:'Goal',value:'Fitness'}]});
 assert.deepEqual(normalizeMemberAdditionalInfo([]),{rows:[]});
 assert.deepEqual(normalizeMemberAdditionalInfo([{key:'Goal',value:''}]),{rows:[{key:'Goal',value:''}]});
});
test('key/value details reject half-filled rows, duplicate keys and oversized input',()=>{
 for(const value of [null,{},[null],[{key:'',value:'Fitness'}],[{key:'Goal',value:'a'},{key:' goal ',value:'b'}],Array.from({length:26},()=>({key:'',value:''})),[{key:'x'.repeat(81),value:'a'}],[{key:'a',value:'x'.repeat(1001)}],[{key:'a',value:42}],[{key:'a',value:'b\nc'}]])assert.ok(normalizeMemberAdditionalInfo(value).error);
});
