import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportData} from '../lib/report-data.mjs';
import {createReportPdf} from '../lib/report-pdf.mjs';
const member={memberId:'ME-TEST-01',name:'Synthetic Member',mother_name:'Mother',father_name:'Father',identity_type:'Aadhar',identity_number:'123412341234',phone:'+919876543210',age:0,gender:'Male',plan:'Gold',status:'Active',valid_from:'2020-01-01',valid_to:'2099-12-31'};
test('every report exports a consistent table and retains all records beyond the UI page size',()=>{
 const examples={members:member,transactions:{memberId:member.memberId,name:member.name,amount:'125.25',paid_on:'2026-12-29'},dues:{memberId:member.memberId,name:member.name,amount:'500',paid:'125.25',due:'374.75'},audit:{occurred_at:'2026-12-29T00:00:00Z',entity:'Members',operation:'UPDATE'},scans:{name:member.name,attended_on:'2026-12-29'},attendance:{name:member.name,date:'2026-12-29',minutes:0},collections:{date:'2026-12-29',amount:'125.25'}};
 for(const [type,row] of Object.entries(examples)){const report=reportData(type,Array.from({length:85},()=>row),{filters:'Location: Branch A'});assert.equal(report.rows.length,85);assert.equal(report.filters,'Location: Branch A');for(const cells of report.rows)assert.equal(cells.length,report.columns.length);}
 const report=reportData('members',[member,{...member,identity_type:'Pan Number',identity_number:'PAN-EXAMPLE'}]);assert.equal(report.rows[0][4],'123412341234');assert.equal(report.rows[1][4],'-');assert.equal(report.rows[0][7],0);
 assert.equal(reportData('dues',[examples.dues]).summary,'Total due: INR 374.75');
});
test('PDF export embeds fonts and paginates long tables with repeated headings',async()=>{
 const fontData=['Regular','Bold'].map(weight=>readFileSync('public/fonts/ReportSans-'+weight+'.ttf').toString('base64'));
 const report=reportData('members',Array.from({length:85},(_,i)=>({...member,memberId:'ME-TEST-'+i})));
 const doc=await createReportPdf({...report,organization:'Test Company',fontData,generatedAt:new Date('2026-12-29T00:00:00Z')});
 const bytes=Buffer.from(doc.output('arraybuffer'));assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.ok(doc.getNumberOfPages()>1);assert.equal(doc.lastAutoTable.pageNumber,doc.getNumberOfPages());assert.equal(doc.lastAutoTable.body.length,85);assert.ok(bytes.length>10000);
 await assert.rejects(createReportPdf({title:'Invalid',columns:['ID'],rows:[['one','two']],fontData}),/Invalid report/);
});
