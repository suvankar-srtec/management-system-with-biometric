export const attendanceRoleName = row => row.roleName || ({admin:'Company admin',manager:'Manager',supervisor:'Employee',trainer:'Trainer',member:'Member'}[row.role]) || 'Employee';
export const attendanceDepartment = row => row.department || (row.role === 'member' ? 'Members' : attendanceRoleName(row));
export const attendancePersonKey = row => `${row.role === 'member' ? 'member' : 'staff'}:${row.memberRecordId || row.staffRecordId || row.memberId}`;
export const workDuration = value => value == null ? '—' : `${Math.floor(value / 60)}h ${value % 60}m`;
export const attendanceStatus = row => !row.firstIn ? 'Time not recorded' : !row.lastOut ? 'Exit not scanned' : row.minutes == null ? 'Check timestamps' : 'Recorded';
export function attendanceReportRows(rows, {department='',employee='',query='',roles=[]} = {}) {
 const search=query.trim().toLocaleLowerCase();
 return rows.filter(row => (!department || attendanceDepartment(row) === department) && (!employee || attendancePersonKey(row) === employee) && (!roles.length || roles.includes(row.role)) && (!search || [row.name,row.memberId,row.phone].some(value => String(value || '').toLocaleLowerCase().includes(search))));
}
export function summarizeWorkDuration(rows) {
 const people=new Map();
 for(const row of rows){
  const key=attendancePersonKey(row);
  if(!people.has(key))people.set(key,{...row,id:key,daysPresent:0,completeDays:0,incompleteDays:0,minutes:0});
  const person=people.get(key);person.daysPresent++;
  if(row.firstIn && row.lastOut && Number.isFinite(row.minutes) && row.minutes>=0){person.minutes+=row.minutes;person.completeDays++;}else person.incompleteDays++;
 }
 return [...people.values()].sort((a,b)=>String(a.name || '').localeCompare(String(b.name || ''))).map(row=>({...row,minutes:row.completeDays?row.minutes:null}));
}
export function workDurationReport(rows,{type='basic',filters=''}={}){
 const detailed=type==='detailed';
 const clock=value=>value?new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(value)):'—';
 const records=detailed?rows:summarizeWorkDuration(rows);
 return {title:detailed?'Detailed Work Duration':'Basic Work Duration',filters,
 columns:detailed?['Date','ID','Employee / member name','Department','User type','Location','In (IST)','Out (IST)','Work duration','Status']:['ID','Employee / member name','Department','Days present','Complete days','Incomplete days','Work duration'],
 rows:records.map(row=>detailed?[row.date,row.memberId,row.name,attendanceDepartment(row),attendanceRoleName(row),row.location||'—',clock(row.firstIn),clock(row.lastOut),workDuration(row.minutes),attendanceStatus(row)]:[row.memberId,row.name,attendanceDepartment(row),row.daysPresent,row.completeDays,row.incompleteDays,workDuration(row.minutes)]),
 summary:'Duration uses first in to last out; breaks are not deducted. Incomplete days are excluded from totals.'};
}
