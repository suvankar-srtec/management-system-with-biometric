import {neon} from '@neondatabase/serverless';
import pg from 'pg';
import {postgresSql} from './postgres-sql.mjs';
const cacheKey=Symbol.for('fitness.postgres.clients');
export function createDatabaseClient(url=process.env.DATABASE_URL,{driver=process.env.DATABASE_DRIVER||'neon'}={}){
 if(!url)throw Error('DATABASE_NOT_CONFIGURED');
 if(driver==='neon')return neon(url);
 if(driver!=='postgres')throw Error('INVALID_DATABASE_DRIVER');
 const clients=globalThis[cacheKey]??=new Map();
 if(!clients.has(url)){
  const pool=new pg.Pool({connectionString:url,max:5,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:30000,allowExitOnIdle:true});
  pool.on('error',error=>console.error('PostgreSQL idle connection failed',{code:error.code||'CONNECTION_ERROR'}));
  clients.set(url,postgresSql(pool));
 }
 return clients.get(url);
}
