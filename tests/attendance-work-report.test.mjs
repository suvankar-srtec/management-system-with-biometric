import test from 'node:test';
import assert from 'node:assert/strict';
import {attendanceReportRows,summarizeWorkDuration,workDurationReport} from '../lib/attendance-work-report.mjs';
const rows=[
 {id:'s1',staffRecordId:1,memberId:'E1',name:'Alex',role:'supervisor',department:'Teaching',date:'2026-12-30',firstIn:'2026-12-30T04:00:00Z',lastOut:'2026-12-30T12:00:00Z',minutes:480},
 {id:'s2',staffRecordId:1,memberId:'E1',name:'Alex',role:'supervisor',department:'Teaching',date:'2026-12-31',firstIn:'2026-12-31T04:00:00Z',lastOut:null,minutes:null},
 {id:'m1',memberRecordId:1,memberId:'M1',name:'Alex',role:'member',date:'2026-12-30',firstIn:'2026-12-30T04:00:00Z',lastOut:'2026-12-30T05:00:00Z',minutes:60}
];
test('basic totals separate member and employee identities and exclude missing exits',()=>{
 const summary=summarizeWorkDuration(rows);
 assert.equal(summary.length,2);
 const staff=summary.find(row=>row.role==='supervisor');
 assert.equal(staff.daysPresent,2);assert.equal(staff.completeDays,1);assert.equal(staff.incompleteDays,1);assert.equal(staff.minutes,480);
 assert.equal(summarizeWorkDuration([rows[1]])[0].minutes,null);
});
test('department, employee identity, search and roles intersect',()=>{
 assert.deepEqual(attendanceReportRows(rows,{department:'Teaching',employee:'staff:1',query:'E1',roles:['supervisor']}),rows.slice(0,2));
 assert.equal(attendanceReportRows(rows,{department:'Teaching',employee:'member:1'}).length,0);
});
test('detailed and basic exports use their displayed columns and incomplete status',()=>{
 const detailed=workDurationReport(rows,{type:'detailed',filters:'Teaching'}),basic=workDurationReport(rows);
 assert.equal(detailed.rows.length,3);assert.equal(basic.rows.length,2);
 assert.equal(detailed.rows[1].at(-1),'Exit not scanned');
 assert.equal(detailed.filters,'Teaching');
 for(const report of [basic,detailed])assert.ok(report.rows.every(row=>row.length===report.columns.length));
});
