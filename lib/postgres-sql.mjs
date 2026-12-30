// Lazy tagged queries preserve the existing Neon-style transaction API.
const querySpec=Symbol('postgresQuery');
export function postgresSql(pool){
 function deferred(text,values){
  let execution;
  const spec={text,values};
  return {[querySpec]:spec,then(resolve,reject){
   execution??=Promise.resolve().then(()=>pool.query(spec)).then(result=>result.rows);
   return execution.then(resolve,reject);
  }};
 }
 function sql(parts,...values){
  if(!Array.isArray(parts)||!Array.isArray(parts.raw))throw Error('Use a tagged SQL template or sql.query');
  return deferred(parts.reduce((text,part,index)=>text+part+(index<values.length?'$'+(index+1):''),''),values);
 }
 sql.query=(text,values=[])=>{if(typeof text!=='string'||!Array.isArray(values))throw Error('INVALID_SQL_QUERY');return deferred(text,values);};
 sql.transaction=async(queries,options={})=>{
  if(typeof queries==='function')queries=queries(sql);
  if(!Array.isArray(queries)||queries.some(query=>!query?.[querySpec]))throw Error('INVALID_TRANSACTION_QUERIES');
  const level=options.isolationLevel;
  if(level!==undefined&&!['ReadUncommitted','ReadCommitted','RepeatableRead','Serializable'].includes(level))throw Error('INVALID_TRANSACTION_ISOLATION');
  const levels={ReadUncommitted:'READ UNCOMMITTED',ReadCommitted:'READ COMMITTED',RepeatableRead:'REPEATABLE READ',Serializable:'SERIALIZABLE'};
  const client=await pool.connect();let broken=false;
  try{
   await client.query('BEGIN'+(level?' ISOLATION LEVEL '+levels[level]:'')+(options.readOnly===true?' READ ONLY':'')+(options.deferrable===true?' DEFERRABLE':''));
   const results=[];
   for(const query of queries)results.push((await client.query(query[querySpec])).rows);
   await client.query('COMMIT');return results;
  }catch(error){try{await client.query('ROLLBACK');}catch{broken=true;}throw error;}
  finally{client.release(broken);}
 };
 sql.end=()=>pool.end();
 return sql;
}
