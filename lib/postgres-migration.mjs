export function directNeonUrl(value){
 const url=new URL(value);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname.endsWith('.neon.tech'))throw Error('EXPECTED_NEON_SOURCE');
 url.hostname=url.hostname.replace(/-pooler(?=\.)/,'');
 url.searchParams.set('sslmode','verify-full');
 return url.toString();
}
export const quoteIdentifier=value=>'"'+String(value).replaceAll('"','""')+'"';
export function compareTableCounts(source,target){
 const missing=Object.keys(source).filter(name=>target[name]!==source[name]);
 const extra=Object.keys(target).filter(name=>!Object.hasOwn(source,name));
 if(missing.length||extra.length)throw Error('RESTORE_TABLE_COUNTS_DIFFER');
 return {tables:Object.keys(source).length,matched:true};
}
