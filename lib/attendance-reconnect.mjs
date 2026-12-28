// Only a witnessed offline -> online transition can generate an attendance toast.
export function reconnectAttendance(previous,devices,now=Date.now()){
 const next={},completed=[];
 for(const row of devices){
  const id=String(row.id),old=previous[id];
  if(!old){next[id]={after:row.cursor,offline:!row.connected,recovering:false};continue;}
  if(!row.connected){next[id]={...old,offline:true,recovering:false};continue;}
  if(!old.offline&&!old.recovering){next[id]={after:row.cursor,offline:false,recovering:false};continue;}
  const count=Number(row.received)||0,synced=Number(row.synced)||0;
  const changed=old.count!==count||old.offline;
  const lastChange=changed?now:old.lastChange;
  if(now-lastChange>=4000&&synced===count){
   if(count>0)completed.push({id:'attendance-'+id+'-'+row.cursor,source:row.name,target:'This workspace',total:count,copied:count,cancelled:0,attendance:true,phase:'complete',message:'Attendance synced successfully',finishedAt:now});
   next[id]={after:row.cursor,offline:false,recovering:false};
  }else next[id]={...old,offline:false,recovering:true,count,lastChange};
 }
 return {next,completed};
}
