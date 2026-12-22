'use client';
import {useRef,useState} from 'react';
import {portion,units,type Row} from './payroll';
import {parseNet,readReceipt} from './receipt-reader';
import {parseIdentity} from './receipt-identity';

const money=(n:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(n/100);
const show=(cents:number)=>String(cents/100).replace('.',',');
const fmtDni=(dni:string)=>dni.replace(/\B(?=(\d{3})+(?!\d))/g,'.');

// Fila para una persona que todavía no tiene recibo en el mes elegido.
// Propone el porcentaje y el ajuste del último mes que tenga cargado; el neto siempre se carga de nuevo.
function PendingRow({person,dni,period,rate,last,monthly,setRows}:{person:string;dni:string;period:string;rate:number;last?:Row;monthly:Row[];setRows:React.Dispatch<React.SetStateAction<Row[]>>}){
 const [net,setNet]=useState(''),[pct,setPct]=useState(show(last?.rate??rate)),[fixed,setFixed]=useState(last?show(last.fixed):'0');
 const [source,setSource]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{text:string;error:boolean}|null>(null);
 const file=useRef<HTMLInputElement>(null);
 const n=units(net),r=units(pct),d=units(fixed);
 const preview=n!==null&&r!==null&&r<=10000?portion(n,r):null;

 async function upload(f:File){
  setBusy(true);setMsg({text:'Leyendo el recibo…',error:false});
  try{
   if(f.size>20_000_000)throw new Error('El archivo supera 20 MB.');
   const pages=await readReceipt(f);
   const text=pages.join('\n');
   const found=parseNet(text);
   const id=parseIdentity(text);
   const warnings:string[]=[];
   if(id.dni&&dni&&id.dni!==dni)warnings.push('el DNI del recibo ('+fmtDni(id.dni)+') no coincide con el de '+person);
   if(!found){setMsg({text:'No pude leer el neto con seguridad. Escribilo a mano.'+(warnings.length?' Ojo: '+warnings.join('; ')+'.':''),error:true});return;}
   setNet(show(Number(units(found))));
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');
   setSource(hash);
   setMsg({text:'Neto leído del recibo: revisalo y tocá Guardar.'+(warnings.length?' Ojo: '+warnings.join('; ')+'.':''),error:warnings.length>0});
  }catch(e){setMsg({text:e instanceof Error?e.message:'No se pudo leer el archivo.',error:true});}
  finally{setBusy(false);if(file.current)file.current.value='';}
 }

 function save(){
  if(n===null||n<=0){setMsg({text:'Escribí el neto del recibo. Ej.: 1.183.987,04',error:true});return;}
  if(r===null||r>10000){setMsg({text:'Porcentaje inválido.',error:true});return;}
  if(d===null){setMsg({text:'Importe a restar inválido.',error:true});return;}
  if(d>portion(n,r)){setMsg({text:'Lo que se resta no puede superar el '+show(r)+' % del neto.',error:true});return;}
  if(monthly.some(x=>x.employee===person&&(x.receiptKind??'Sueldo')==='Sueldo')){setMsg({text:'Esta persona ya tiene recibo de sueldo en este mes.',error:true});return;}
  setRows(old=>old.some(x=>x.employee===person&&x.period===period&&(x.receiptKind??'Sueldo')==='Sueldo')?old:[...old,{id:source?source+':0':crypto.randomUUID(),employee:person,period,net:n,fixed:d,...(r!==rate?{rate:r}:{}),...(dni?{dni}:{})}]);
 }

 return <tr className="pending-row">
  <td data-label="Empleado"><span className="employee-initial">{person.trim().slice(0,1).toUpperCase()}</span>{person}<small className={dni?'row-dni':'row-dni missing'}>{dni?' · DNI '+fmtDni(dni):' · sin DNI'}</small>{msg&&<small className={msg.error?'pending-msg error':'pending-msg'} role={msg.error?'alert':'status'}>{msg.text}</small>}</td>
  <td data-label="Neto del recibo"><input aria-label={'Neto de '+person} inputMode="decimal" placeholder="Neto" value={net} onChange={e=>{setNet(e.target.value);setSource('');}} onKeyDown={e=>{if(e.key==='Enter')save();}}/></td>
  <td data-label="Porcentaje (%)"><input aria-label={'Porcentaje de '+person} inputMode="decimal" value={pct} onChange={e=>setPct(e.target.value)}/></td>
  <td data-label="Importe del porcentaje">{preview!==null?money(preview):'—'}</td>
  <td data-label="Restar ($)"><input aria-label={'Ajuste de '+person} inputMode="decimal" value={fixed} onChange={e=>setFixed(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')save();}}/></td>
  <td data-label="Dinero de Nico">{preview!==null&&d!==null&&d<=preview?money(preview-d):'—'}</td>
  <td data-label="A rendir">{preview!==null&&n!==null?money(n-preview):'—'}</td>
  <td className="pending-actions">
   <button type="button" disabled={busy} onClick={save}>Guardar</button>
   <button type="button" className="row-upload" disabled={busy} onClick={()=>file.current?.click()}>{busy?'Leyendo…':'Subir recibo'}</button>
   <input ref={file} type="file" accept="image/*,application/pdf" hidden onChange={e=>{const f=e.target.files?.[0];if(f)upload(f);}}/>
  </td>
 </tr>;
}

export default function PendingRows({people,rows,period,rate,identities,search,setRows}:{people:string[];rows:Row[];period:string;rate:number;identities:Record<string,string>;search:string;setRows:React.Dispatch<React.SetStateAction<Row[]>>}){
 const monthly=rows.filter(r=>r.period===period);
 const pending=people.filter(p=>!monthly.some(r=>r.employee===p&&(r.receiptKind??'Sueldo')==='Sueldo')&&p.toLowerCase().includes(search.toLowerCase()));
 if(!pending.length)return null;
 // Recibo más cercano de cada persona (el mes anterior; si no hay, el siguiente) para proponer porcentaje y ajuste.
 const lastOf=(p:string)=>{const own=rows.filter(r=>r.employee===p&&(r.receiptKind??'Sueldo')==='Sueldo');return own.filter(r=>r.period<period).sort((a,b)=>b.period.localeCompare(a.period))[0]??own.filter(r=>r.period>period).sort((a,b)=>a.period.localeCompare(b.period))[0];};
 return <>
  <tr className="pending-title"><td colSpan={8}>Sin recibo de sueldo en este mes · {pending.length} · cargá el neto o subí la foto del recibo</td></tr>
  {pending.map(p=><PendingRow key={p+period} person={p} dni={identities[p]||''} period={period} rate={rate} last={lastOf(p)} monthly={monthly} setRows={setRows}/>)}
 </>;
}
