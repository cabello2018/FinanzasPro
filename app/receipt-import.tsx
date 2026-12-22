'use client';
import {useState,useRef} from 'react';
import {parseNet,readReceipt} from './receipt-reader';
import {parseIdentity,validCuil} from './receipt-identity';
import {parsePeriod,parseKind} from './receipt-auto';
import {portion} from './payroll';
import type {Row,ReceiptKind} from './payroll';
type Draft={receiptKind:ReceiptKind;id:string;file:string;text:string;employee:string;dni:string;cuil:string;period:string;net:string;done:boolean;auto?:boolean};
const MONTH_NAMES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const monthLabel=(p:string)=>{const [y,m]=p.split('-').map(Number);return MONTH_NAMES[m-1]+' de '+y;};
const money=(n:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(n/100);
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export default function ReceiptImport({period,people,setPeople,identities,setIdentities,rows,setRows,rates,onShowPeriod}:{period:string;people:string[];setPeople:React.Dispatch<React.SetStateAction<string[]>>;identities:Record<string,string>;setIdentities:React.Dispatch<React.SetStateAction<Record<string,string>>>;rows:Row[];setRows:React.Dispatch<React.SetStateAction<Row[]>>;rates?:Record<string,number>;onShowPeriod?:(p:string)=>void}){
 const [jump,setJump]=useState('');
 const [drafts,setDrafts]=useState<Draft[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const lock=useRef(false);
 async function load(files:File[]){if(lock.current)return;lock.current=true;setBusy(true);const errors:string[]=[];let skipped=0;
  // Recibos que se cargan solos: persona conocida, neto leído y mes leído del propio recibo.
  const added:Row[]=[];let review=0;
  const known=(name:string)=>people.find(p=>norm(p)===norm(name)||norm(p)===norm(name).split(' ').reverse().join(' '));
  const kindOf=(r:Row)=>r.receiptKind??'Sueldo';
  const usualFixed=(employee:string,kind:ReceiptKind,p:string)=>{const own=rows.filter(r=>r.employee===employee&&kindOf(r)===kind&&r.period!==p).sort((a,b)=>Math.abs(+a.period.replace('-','')-+p.replace('-',''))-Math.abs(+b.period.replace('-','')-+p.replace('-','')));return own[0]?.fixed??0;};
  try{for(const [i,file] of files.slice(0,50).entries()){setMessage('Leyendo '+(i+1)+' de '+Math.min(50,files.length));try{if(file.size>20_000_000)throw new Error('Supera 20 MB');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');if(rows.some(r=>r.id.startsWith(hash+':'))&&drafts.filter(d=>d.id.startsWith(hash+':')).every(d=>d.done)){skipped++;continue}const pages=await readReceipt(file);
   const next=pages.map((text,j)=>{const identity=parseIdentity(text);const words=' '+norm(text)+' ';const matches=people.filter(p=>words.includes(' '+norm(p)+' ')||words.includes(' '+norm(p).split(' ').reverse().join(' ')+' '));
    const detected=parsePeriod(text),receiptKind=parseKind(text);
    const draft:Draft={id:hash+':'+j,file:file.name+(pages.length>1?' · pág. '+(j+1):''),text,employee:identity.employee||(matches.length===1?matches[0]:''),dni:identity.dni,cuil:identity.cuil,period:detected||period,receiptKind,net:parseNet(text),done:false};
    // Persona: primero por DNI ya cargado, después por nombre.
    const byDni=draft.dni?Object.keys(identities).find(n=>identities[n]===draft.dni):undefined;
    const employee=byDni||known(draft.employee)||(matches.length===1?matches[0]:undefined);
    const net=/^\d{1,12}(\.\d{1,2})?$/.test(draft.net)?Math.round(Number(draft.net)*100):0;
    const clash=(r:Row)=>r.id===draft.id||(r.period===draft.period&&kindOf(r)===receiptKind&&r.employee===employee);
    if(employee&&detected&&net>0&&!(draft.dni&&identities[employee]&&identities[employee]!==draft.dni)&&!rows.some(clash)&&!added.some(clash)){
     const dni=identities[employee]||(/^\d{7,8}$/.test(draft.dni)?draft.dni:undefined);
     added.push({id:draft.id,employee,period:detected,receiptKind,net,fixed:usualFixed(employee,receiptKind,detected),...(dni?{dni}:{}),...(validCuil(draft.cuil)?{cuil:draft.cuil}:{})});
     return {...draft,employee,done:true,auto:true};
    }
    review++;return {...draft,employee:employee||draft.employee};
   });
   setDrafts(old=>{const merged=new Map(old.map(d=>[d.id,d]));for(const d of next){const previous=merged.get(d.id);if(rows.some(r=>r.id===d.id)||previous?.done)continue;merged.set(d.id,d.done?d:{...d,employee:previous?.employee||d.employee,dni:previous?.dni||d.dni,cuil:d.cuil||previous?.cuil||'',period:previous?.period||d.period,receiptKind:previous?.receiptKind??d.receiptKind,net:d.net||previous?.net||''})}return [...merged.values()]})}catch(e){errors.push(file.name+': '+(e instanceof Error?e.message:'Error de lectura'))}}}
  finally{
   if(added.length)setRows(old=>[...old,...added.filter(a=>!old.some(r=>r.id===a.id||(r.period===a.period&&kindOf(r)===kindOf(a)&&r.employee===a.employee)))]);
   lock.current=false;setBusy(false);
   const summary=summarize(added);
   setMessage([summary,review?review+(review===1?' recibo necesita':' recibos necesitan')+' que lo revises abajo (no pude leer la persona, el neto o el mes con seguridad).':'',!added.length&&!review?'Lectura terminada.':'',skipped?skipped+' archivo(s) ya incorporado(s) omitidos.':'',files.length>50?'Solo se procesaron los primeros 50.':'',...errors].filter(Boolean).join(' '));
   const months=[...new Set(added.map(a=>a.period))];
   setJump(months.length===1&&months[0]!==period?months[0]:'');
  }}
 // "Listo: 2 recibos más para diciembre de 2026 (2 aguinaldos) · suman … · para Nico … · a rendir …"
 function summarize(added:Row[]){
  if(!added.length)return '';
  const byMonth=new Map<string,Row[]>();added.forEach(r=>byMonth.set(r.period,[...(byMonth.get(r.period)||[]),r]));
  const parts=[...byMonth].map(([p,list])=>{
   const rate=rates?.[p]??3000;
   const counts=(['Sueldo','Aguinaldo','Bono'] as ReceiptKind[]).map(k=>[k,list.filter(r=>(r.receiptKind??'Sueldo')===k).length] as const).filter(([,n])=>n).map(([k,n])=>n+' '+(k==='Sueldo'?(n>1?'sueldos':'sueldo'):k==='Aguinaldo'?(n>1?'aguinaldos':'aguinaldo'):(n>1?'bonos':'bono')));
   const had=rows.some(r=>r.period===p);
   const net=list.reduce((t,r)=>t+r.net,0),pct=list.reduce((t,r)=>t+portion(r.net,r.rate??rate),0),fixed=list.reduce((t,r)=>t+r.fixed,0);
   return list.length+(list.length===1?' recibo':' recibos')+(had?' más':'')+' para '+monthLabel(p)+' ('+counts.join(', ')+': '+list.map(r=>r.employee).join(', ')+') · suman '+money(net)+' · para Nico '+money(pct-fixed)+' · a rendir '+money(net-pct);
  });
  return 'Listo: '+parts.join(' · ')+'. Ya están en la tabla y en los totales.';
 }

 function edit(id:string,key:'employee'|'dni'|'cuil'|'net'|'period',value:string){setDrafts(old=>old.map(d=>d.id===id?{...d,[key]:value,...(key==='cuil'&&validCuil(value)?{dni:value.slice(2,10).replace(/^0(?=\d{7}$)/,'')}:{})}:d))}
 function confirm(d:Draft){if(d.done)return;if(d.employee.trim().split(/\s+/).length<2||!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.period)||!/^\d{1,12}(\.\d{1,2})?$/.test(d.net)){setMessage('Revisá nombre completo, período e importe neto. DNI y CUIL son opcionales.');return}const [a,b='']=d.net.split('.');const net=Number(a)*100+Number(b.padEnd(2,'0'));if(net<=0||!Number.isSafeInteger(net)){setMessage('Importe inválido.');return}const dni=/^\d{7,8}$/.test(d.dni)?d.dni:undefined;const cuil=validCuil(d.cuil)&&(!dni||Number(d.cuil.slice(2,10))===Number(dni))?d.cuil:undefined;const existing=dni?Object.keys(identities).find(n=>identities[n]===dni):undefined;const employee=existing||people.find(n=>norm(n)===norm(d.employee))||d.employee.trim();if(dni&&identities[employee]&&identities[employee]!==dni){setMessage('El nombre coincide con otro DNI. Revisá la identidad o dejá el DNI vacío.');return}const finalDni=dni||identities[employee]||undefined;const duplicate=(r:Row)=>r.id===d.id||(r.period===d.period&&(r.receiptKind??"Sueldo")===d.receiptKind&&((!!finalDni&&r.dni===finalDni)||norm(r.employee)===norm(employee)));if(rows.some(duplicate)){setMessage('Ya existe un recibo de este tipo para esta persona y período. No se duplicó.');return}setPeople(old=>old.includes(employee)?old:[...old,employee]);if(dni)setIdentities(old=>({...old,[employee]:dni}));setRows(old=>old.some(duplicate)?old:[...old,{id:d.id,employee,dni:finalDni,cuil,period:d.period,receiptKind:d.receiptKind,net,fixed:0}]);setDrafts(old=>old.map(x=>x.id===d.id?{...x,done:true}:x));setMessage('Recibo incorporado a Liquidaciones.')}
 return <><article><small>LECTURA DOCUMENTAL · DEMO</small><h2>Cargar recibos de sueldo</h2><p>PDF, JPG, PNG y WebP. Hasta 50 archivos por lote y 20 MB por archivo. Usá exclusivamente documentos ficticios.</p><input aria-label="Elegir documentos" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void load(files)}}/><p role="status" aria-live="polite">{message}</p>{jump&&onShowPeriod&&<button type="button" onClick={()=>{onShowPeriod(jump);setJump('');}}>Ver {monthLabel(jump)}</button>}</article>{drafts.map(d=><article key={d.id}><small>{d.auto?'CARGADO AUTOMÁTICAMENTE · '+(d.receiptKind)+' · '+monthLabel(d.period):d.done?'INCORPORADO':'REVISIÓN REQUERIDA'} · {d.file}</small><div className="paytoolbar"><label>Nombre completo <input disabled={d.done} placeholder="Nombre y apellido detectados" value={d.employee} onChange={e=>edit(d.id,'employee',e.target.value)}/></label><label>CUIL (opcional) <input disabled={d.done} inputMode="numeric" maxLength={11} placeholder="CUIL detectado" value={d.cuil} onChange={e=>edit(d.id,'cuil',e.target.value.replace(/\D/g,''))}/></label><label>DNI (opcional) <input disabled={d.done} inputMode="numeric" maxLength={8} placeholder="DNI detectado" value={d.dni} onChange={e=>edit(d.id,'dni',e.target.value.replace(/\D/g,''))}/></label><label>Período (verificar) <input disabled={d.done} type="month" value={d.period} onChange={e=>edit(d.id,'period',e.target.value)}/></label><label>Total a cobrar (ARS) <input disabled={d.done} type="number" min=".01" step=".01" placeholder="Importe no detectado" value={d.net} onChange={e=>edit(d.id,'net',e.target.value.replace(',','.'))}/></label><label>Tipo de recibo <select disabled={d.done} value={d.receiptKind} onChange={e=>{const receiptKind=e.target.value as ReceiptKind;setDrafts(old=>old.map(x=>x.id===d.id?{...x,receiptKind}:x))}}><option>Sueldo</option><option>Aguinaldo</option><option>Bono</option></select></label><button type="button" disabled={d.done||busy||!d.net||!d.employee} onClick={()=>confirm(d)}>{d.done?'Incorporado':'Confirmar recibo'}</button></div>{!d.done&&d.cuil&&!validCuil(d.cuil)&&<p role="alert">CUIL no validado: no se guardará, pero podés confirmar el recibo.</p>}{!d.done&&(!d.net||!d.employee)&&<p role="alert">Falta el nombre o el importe. Podés volver a elegir el mismo archivo para repetir el reconocimiento; no se duplicará el borrador.</p>}<details open={!d.net&&!d.done}><summary>Texto extraído para verificar</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{d.text||'Sin texto reconocido'}</pre></details></article>)}</>
}
