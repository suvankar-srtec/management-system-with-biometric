import test from 'node:test';
import assert from 'node:assert/strict';
import {GET} from '../app/api/app-version/route.js';
import {APP_VERSION} from '../lib/app-version.mjs';

test('self-hosted deployment identity uses the public build SHA without exposing runtime secrets',async()=>{
 const saved={vercel:process.env.VERCEL_GIT_COMMIT_SHA,build:process.env.APP_BUILD_SHA};
 try{
  delete process.env.VERCEL_GIT_COMMIT_SHA;process.env.APP_BUILD_SHA='vps-build-123';
  const result=await GET();assert.deepEqual(await result.json(),{version:'vps-build-123',appVersion:APP_VERSION});assert.match(result.headers.get('cache-control'),/no-store/);
  process.env.VERCEL_GIT_COMMIT_SHA='vercel-build-456';assert.deepEqual(await(await GET()).json(),{version:'vercel-build-456',appVersion:APP_VERSION});
 }finally{for(const [key,value] of [['VERCEL_GIT_COMMIT_SHA',saved.vercel],['APP_BUILD_SHA',saved.build]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
