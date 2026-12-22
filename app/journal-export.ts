import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import type {Snapshot} from './drive-data';

const worksheetNamespace='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function writeCell(document:Document,address:string,value:string|number){
 const cell=document.querySelector(`c[r="${address}"]`);
 if(!cell)throw Error('La plantilla de Excel está incompleta.');
 cell.replaceChildren();
 if(typeof value==='number'){
  cell.setAttribute('t','n');
  const node=document.createElementNS(worksheetNamespace,'v');
  node.textContent=String(value);
  cell.appendChild(node);
 }else{
  cell.setAttribute('t','inlineStr');
  const inline=document.createElementNS(worksheetNamespace,'is');
  const node=document.createElementNS(worksheetNamespace,'t');
  node.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
  node.textContent=value;
  inline.appendChild(node);
  cell.appendChild(inline);
 }
}

export const journalName=(period:string)=>'FinanzasPro_Journal_'+period+'.xlsx';
export const journalMime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export async function buildJournal(snapshot:Snapshot){
 // Un Excel por mes: solo los recibos y movimientos del período elegido en la app.
 const rows=snapshot.rows.filter(row=>row.period===snapshot.period);
 const entries=snapshot.entries.filter(entry=>(entry.period||snapshot.period)===snapshot.period);
 if(rows.length>200||entries.length>200)throw Error('El Excel admite hasta 200 recibos y 200 movimientos por mes.');
 const response=await fetch('/journal-template.xlsx');
 if(!response.ok)throw Error('No se pudo abrir la plantilla de Excel.');
 const files=unzipSync(new Uint8Array(await response.arrayBuffer()));
 const parser=new DOMParser(), serializer=new XMLSerializer();
 const edit=(part:string,write:(document:Document)=>void)=>{
  const document=parser.parseFromString(strFromU8(files[part]),'application/xml');
  write(document);
  files[part]=strToU8(serializer.serializeToString(document));
 };
 edit('xl/worksheets/sheet1.xml',document=>writeCell(document,'C5',snapshot.period));
 edit('xl/worksheets/sheet2.xml',document=>{
  rows.forEach((row,index)=>{
   const values=[row.period,row.employee+(row.receiptKind&&row.receiptKind!=='Sueldo'?' · '+row.receiptKind:''),row.cuil||row.dni||snapshot.identities[row.employee]||'',row.net/100,(row.rate??snapshot.rates[row.period]??3000)/10000,row.fixed/100];
   values.forEach((value,column)=>writeCell(document,'BCDEFG'[column]+(index+8),value));
   writeCell(document,'K'+(index+8),row.id);
  });
 });
 edit('xl/worksheets/sheet3.xml',document=>{
  entries.forEach((entry,index)=>{
   const values=[entry.period||snapshot.period,entry.kind,entry.name,entry.amount/100];
   values.forEach((value,column)=>writeCell(document,'BCDE'[column]+(index+8),value));
  });
 });
 edit('xl/workbook.xml',document=>{
  let calc=document.querySelector('calcPr');
  if(!calc){calc=document.createElementNS(worksheetNamespace,'calcPr');document.documentElement.appendChild(calc);}
  calc.setAttribute('calcMode','auto');
  calc.setAttribute('fullCalcOnLoad','1');
 });
 return new Blob([new Uint8Array(zipSync(files))],{type:journalMime});
}

export async function downloadJournal(snapshot:Snapshot){
 const url=URL.createObjectURL(await buildJournal(snapshot));
 const link=document.createElement('a');
 link.href=url;
 link.download=journalName(snapshot.period);
 link.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
