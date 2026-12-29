import {gatePassStatus} from './gate-pass.mjs';
import {totalPayments} from './payment-report.mjs';
const amount=value=>Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('-'):value||'-';
const timestamp=value=>value?new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value)):'-';
const clock=value=>value?new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(value)):'-';
const roleName=row=>row.roleName||({admin:'Admin',manager:'Manager',supervisor:'Employee',trainer:'Trainer',member:'Member'}[row.role])||'Employee';
const operations={INSERT:'Created',UPDATE:'Updated',DELETE:'Deleted',EXISTING:'Existing record',SEND_ACCEPTED:'Message accepted',SEND_FAILED:'Message failed',SEND_UNKNOWN:'Delivery unconfirmed'};
export function reportData(type,records,{filters=''}={}){
 const base={filters};
 switch(type){
  case 'members':return {...base,title:'Member Information',columns:['ID','Name','Mother Name','Father Name','Aadhaar Number','Phone','Gender','Age','Membership','Status','Valid To'],rows:records.map(row=>[row.memberId,row.name,row.mother_name,row.father_name,/^(aadhar|aadhaar)$/i.test(row.identity_type||'')?row.identity_number:'-',row.phone,row.gender,row.age,row.plan,gatePassStatus(row),date(row.valid_to)])};
  case 'transactions':return {...base,title:'Payment Transactions',columns:['Payment Date','Member ID','Name','Location','Membership','Mode','Amount (INR)','Reference'],rows:records.map(row=>[date(row.paid_on),row.memberId,row.name,row.location||'Unassigned',row.plan_name,row.method,amount(row.amount),row.reference]),summary:'Total received: INR '+amount(totalPayments(records))};
  case 'dues':return {...base,title:'Payment Due Report',columns:['Member ID','Name','Membership','Amount (INR)','Paid (INR)','Due (INR)','Valid From','Valid To','Status'],rows:records.map(row=>[row.memberId,row.name,row.plan_name,amount(row.amount),amount(row.paid),amount(row.due),date(row.valid_from),date(row.valid_to),row.paymentStatus]),summary:'Total due: INR '+amount(totalPayments(records.map(row=>({amount:row.due}))))};
  case 'audit':return {...base,title:'Audit Report',columns:['Date & Time (IST)','Activity','Action','Organization','Performed By'],rows:records.map(row=>[timestamp(row.occurred_at),row.entity,operations[row.operation]||row.operation,row.gym_name,[row.actor_name,row.actor_user_id?'('+row.actor_user_id+')':''].filter(Boolean).join(' ')])};
  case 'scans':return {...base,title:'Scan Report',columns:['Date','Registration No','Name','Phone','Membership','Attendance'],rows:records.map(row=>[date(row.attended_on),row.memberId,row.name,row.phone,row.plan,row.status])};
  case 'attendance':return {...base,title:'Attendance Report',columns:['Date','ID','Name','User Type','Location','In (IST)','Out (IST)','Time on Site','Status'],rows:records.map(row=>[date(row.date),row.memberId,row.name,roleName(row),row.location,clock(row.firstIn),clock(row.lastOut),row.minutes==null?'-':Math.floor(row.minutes/60)+'h '+row.minutes%60+'m',!row.firstIn?'Time not recorded':!row.lastOut?'Exit not scanned':'Recorded'])};
  case 'collections':return {...base,title:'Collection Report',columns:['Date','Location','Payment Mode','Amount (INR)'],rows:records.map(row=>[date(row.date),row.location||'Unassigned',row.method,amount(row.amount)]),summary:'Total collection: INR '+amount(totalPayments(records))};
  default:throw Error('Unknown report type');
 }
}
