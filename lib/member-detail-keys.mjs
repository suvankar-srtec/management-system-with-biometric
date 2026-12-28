export function normalizeDetailKey(value){
 if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value))return null;
 const name=value.trim().replace(/\s+/g,' ');return name&&name.length<=80?name:null;
}
export function mergeMemberDetails(rows,keys){
 const existing=new Map(rows.filter(row=>normalizeDetailKey(row.key)).map(row=>[normalizeDetailKey(row.key).toLowerCase(),row]));
 const known=new Set(keys.map(row=>normalizeDetailKey(row.name)?.toLowerCase()).filter(Boolean));
 const fixed=keys.filter(row=>normalizeDetailKey(row.name)).map(row=>({key:row.name,value:existing.get(normalizeDetailKey(row.name).toLowerCase())?.value||'',fixed:true}));
 const extra=rows.filter(row=>!known.has(normalizeDetailKey(row.key)?.toLowerCase())&&(row.key||row.value));
 return fixed.length||extra.length?[...fixed,...extra]:[{key:'',value:''}];
}
