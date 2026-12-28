import test from 'node:test';
import assert from 'node:assert/strict';
import {transferProgress,SYNC_TOAST_DURATION} from '../lib/device-sync-progress.mjs';
test('sync completes only when every tracked user has a terminal result',()=>{
 assert.equal(SYNC_TOAST_DURATION,5000);
 assert.equal(transferProgress([1,2],[{id:1,status:'Copied'},{id:9,status:'Copied'}]).complete,false);
 assert.equal(transferProgress([1],[{id:1,status:'Retrying'}]).complete,false);
 assert.equal(transferProgress([],[]).complete,false);
 assert.deepEqual(transferProgress([1,2],[{id:'1',status:'Copied'},{id:2,status:'Cancelled'}]),{total:2,copied:1,cancelled:1,complete:true,message:'Sync finished with cancellations'});
 assert.equal(transferProgress([1],[{id:1,status:'Copied'}]).message,'Sync complete');
});
