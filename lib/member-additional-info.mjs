export function normalizeMemberAdditionalInfo(value){
 if(value===undefined)return {rows:undefined};
 if(!Array.isArray(value)||value.length>25)return {error:'Add up to 25 additional details'};
 const rows=[],keys=new Set();
 for(const row of value){
  if(!row||typeof row.key!=='string'||typeof row.value!=='string')return {error:'Enter a valid key and value'};
  const key=row.key.trim().replace(/ +/g,' '),detail=row.value.trim();
  if(!key&&!detail)continue;
  if(!key)return {error:'Enter a key for this value'};
  if(key.length>80||detail.length>1000||/[\u0000-\u001f\u007f]/.test(key+detail))return {error:'Use a key up to 80 characters and a value up to 1,000 characters'};
  if(keys.has(key.toLowerCase()))return {error:'Use a different key for each detail'};
  keys.add(key.toLowerCase());rows.push({key,value:detail});
 }
 return {rows};
}
