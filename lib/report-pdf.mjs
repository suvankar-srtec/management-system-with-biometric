import {jsPDF} from 'jspdf';
import {autoTable} from 'jspdf-autotable';
const clean=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim();
let fonts;
async function reportFonts(){
 if(!fonts)fonts=Promise.all(['Regular','Bold'].map(async weight=>{const response=await fetch('/fonts/ReportSans-'+weight+'.ttf');if(!response.ok)throw Error('Could not load report fonts. Please retry.');const bytes=new Uint8Array(await response.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);})).catch(error=>{fonts=null;throw error;});
 return fonts;
}
export async function createReportPdf({title,columns,rows,organization='Membership Management System',filters='',summary='',generatedAt=new Date(),fontData}){
 if(!columns?.length||!Array.isArray(rows)||rows.some(row=>row.length!==columns.length))throw Error('Invalid report table');
 const doc=new jsPDF({orientation:columns.length>6?'landscape':'portrait',unit:'pt',format:'a4',compress:true,putOnlyUsedFonts:true});
 const data=fontData||await reportFonts();
 for(const [index,weight] of ['normal','bold'].entries()){const file='ReportSans-'+weight+'.ttf';doc.addFileToVFS(file,data[index]);doc.addFont(file,'ReportSans',weight);}
 doc.setFont('ReportSans','normal');doc.setProperties({title:clean(title),subject:clean(organization),creator:'Membership Management System'});
 const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight(),margin=32;
 const timestamp=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(generatedAt)+' IST';
 const heading=clean(organization)||'Membership Management System',subtitle=clean(filters).slice(0,500),total=clean(summary);
 const headerLines=doc.splitTextToSize(subtitle,width-2*margin).slice(0,4);
 const firstTop=112+Math.max(0,headerLines.length-1)*11+(total?17:0);
 autoTable(doc,{
  head:[columns.map(clean)],body:rows.length?rows.map(row=>row.map(value=>clean(value)||'-')):[[{content:'No records match the selected filters.',colSpan:columns.length}]],
  startY:firstTop,margin:{top:94,left:margin,right:margin,bottom:42},showHead:'everyPage',theme:'grid',rowPageBreak:'avoid',
  styles:{font:'ReportSans',fontSize:columns.length>9?8:9,cellPadding:6,overflow:'linebreak',lineWidth:.35,lineColor:[215,224,235],textColor:[34,49,69],valign:'top'},
  columnStyles:Object.fromEntries(columns.flatMap((label,index)=>/\(INR\)/.test(label)?[[index,{halign:'right'}]]:[])),
  headStyles:{fillColor:[24,52,83],textColor:255,fontStyle:'bold',fontSize:8.5,cellPadding:7},alternateRowStyles:{fillColor:[245,248,252]},
  didDrawPage:({pageNumber})=>{
   doc.setFillColor(24,52,83);doc.rect(margin,25,4,35,'F');doc.setTextColor(24,52,83);doc.setFont('ReportSans','bold');doc.setFontSize(pageNumber===1?15:12);
   doc.text(doc.splitTextToSize(heading,width-2*margin-18).slice(0,2),margin+12,39);
   doc.setFontSize(12);doc.text(clean(title),margin,77);doc.setFont('ReportSans','normal');doc.setFontSize(8);doc.setTextColor(90,105,123);
   doc.text('Generated: '+timestamp,width-margin,77,{align:'right'});
   if(pageNumber===1){doc.setFontSize(8.5);if(subtitle)doc.text(headerLines,margin,95);if(total){doc.setFont('ReportSans','bold');doc.text(total,margin,firstTop-9);}}
  }
 });
 const pages=doc.getNumberOfPages();
 for(let page=1;page<=pages;page++){doc.setPage(page);doc.setDrawColor(215,224,235);doc.line(margin,height-31,width-margin,height-31);doc.setFont('ReportSans','normal');doc.setFontSize(8);doc.setTextColor(90,105,123);doc.text(rows.length+(rows.length===1?' record | ':' records | ')+clean(title),margin,height-17);doc.text('Page '+page+' of '+pages,width-margin,height-17,{align:'right'});}
 return doc;
}
export async function downloadReportPdf(report){const doc=await createReportPdf(report);const filename=clean(report.title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'report';const date=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date());doc.save(filename+'-'+date+'.pdf');}
