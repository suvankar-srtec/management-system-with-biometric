import {memberExcelColumns} from './member-spreadsheet.mjs';
import {memberToday,membershipEndDate} from './members.mjs';
export function fillMemberWorkbook(book,{members=null,sample=false,plans=[]}={}){
 const sheet=book.addWorksheet('Members');sheet.columns=memberExcelColumns.map(([header,key])=>({header,key,width:header==='Address'?40:24}));sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1557B0'}};sheet.getRow(1).height=42;sheet.getRow(1).alignment={wrapText:true,vertical:'middle'};sheet.views=[{state:'frozen',ySplit:1}];sheet.autoFilter={from:'A1',to:{row:1,column:memberExcelColumns.length}};
 if(members)for(const m of members)sheet.addRow({memberId:m.memberId,name:m.name,phone:m.phone,country:'IN',email:m.email,gender:m.gender,dob:m.dob,age:m.age,address:m.address,locationName:m.locationName,identityType:m.identity_type,identityNumber:m.identity_number,motherName:m.mother_name,fatherName:m.father_name,groupName:m.group_name,heightFt:m.height_ft,weightKg:m.weight_kg,interestedArea:m.interested_area,additionalInfo:m.additional_info?.length?JSON.stringify(m.additional_info):'',status:m.status,planId:m.plan_id,plan:m.plan,validFrom:m.valid_from,validTo:m.valid_to});
 if(sample){const plan=plans.find(p=>p.amount!=null&&Number(p.duration_days)>0);sheet.addRow({name:'Example Member - replace before upload',country:'IN',email:'example.member@example.com',gender:'Female',dob:'1995-06-15',address:'Example address - replace before upload',identityType:'Other',identityNumber:'EXAMPLE-001',motherName:'Example Mother',fatherName:'Example Father',groupName:'Default',heightFt:'5.5',weightKg:'65',interestedArea:'Fitness',additionalInfo:JSON.stringify([{key:'Goal',value:'General fitness'}]),...(plan?{planId:plan.id,plan:plan.name,validFrom:memberToday(),validTo:membershipEndDate(memberToday(),plan.duration_days)}:{})});sheet.addRow({name:'Minimal Example - replace before upload'});}
 const help=book.addWorksheet('Instructions');for(const text of [
 'ALL MEMBER FIELDS ARE OPTIONAL FOR EXCEL IMPORT. Blank cells are accepted regardless of manual form requirements.',
 'Use the Members sheet. Keep the supplied headings, or remove columns you do not need. Completely empty rows are skipped.',
 'The sample contains example rows. Replace or remove them before importing your own members.',
 'Member ID is generated automatically for every imported row. Leave it blank; any supplied Member ID is ignored.',
 'Upload at most 200 members per file (5 MB). Review rows and click Import. Results show the generated Member ID for each saved row.',
 'Dates: YYYY-MM-DD or Excel date cells. Store phone and identity numbers as text to preserve leading zeros. Formulas are not supported.',
 'Optional Plan ID or exact Plan name must belong to your organization. A missing or incomplete membership is saved as an inactive profile.',
 'Leave all payment cells blank to record payment later. Supplied payments must have a plan, amount and payment mode that can be validated.',
 'Biometrics are not required or imported. After import, open View Member > Edit > Biometric to register against the generated Member ID.',
 'Additional details accepts a JSON array, for example [{"key":"Goal","value":"Fitness"}]. Other JSON columns use the application plan structure.',
 'Profile picture accepts an optional supported image data URL, not a website link. It may be left blank.',
 'Passwords, biometric templates, sessions and encryption keys are never included. Existing member records are not overwritten.'
 ])help.addRow([text]);help.getColumn(1).width=125;help.eachRow(row=>{row.alignment={wrapText:true,vertical:'top'};row.height=34;});return book;
}
