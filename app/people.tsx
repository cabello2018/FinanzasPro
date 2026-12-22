'use client';
import {useState} from 'react';
import type {Row} from './payroll';

// Deja solo los números de un DNI escrito con o sin puntos (12.345.678 → 12345678).
export function cleanDni(value:string){return value.replace(/\D/g,'').replace(/^0+(?=\d{7,8}$)/,'');}

// Valida y aplica un DNI a una persona. Devuelve un mensaje de error o null si se guardó.
export function assignDni(person:string,raw:string,identities:Record<string,string>):string|null{
 const dni=cleanDni(raw);
 if(!/^\d{7,8}$/.test(dni))return 'El DNI debe tener 7 u 8 números.';
 const owner=Object.keys(identities).find(p=>p!==person&&identities[p]===dni);
 if(owner)return 'Ese DNI ya está cargado para '+owner+'.';
 return null;
}

const fmtDni=(dni:string)=>dni.replace(/\B(?=(\d{3})+(?!\d))/g,'.');

export default function People({people,rows,period,identities,setIdentities,setRows,fmt,onAdd,onOpen}:{people:string[];rows:Row[];period:string;identities:Record<string,string>;setIdentities:React.Dispatch<React.SetStateAction<Record<string,string>>>;setRows:React.Dispatch<React.SetStateAction<Row[]>>;fmt:(n:number)=>string;onAdd:()=>void;onOpen:(person:string,hasReceipt:boolean)=>void}){
 const [message,setMessage]=useState<{text:string;error:boolean}|null>(null);
 const monthly=rows.filter(r=>r.period===period);
 const missingReceipt=people.filter(p=>!monthly.some(r=>r.employee===p&&(r.receiptKind??'Sueldo')==='Sueldo')).length;
 const missingDni=people.filter(p=>!identities[p]).length;

 function save(person:string,input:HTMLInputElement){
  const current=identities[person]||'';
  const dni=cleanDni(input.value);
  if(dni===current){input.value=current?fmtDni(current):'';return;}
  if(!dni){input.value=current?fmtDni(current):'';setMessage({text:'Para cambiar un DNI, escribí el nuevo número. No se puede dejar vacío una vez cargado.',error:true});return;}
  const error=assignDni(person,dni,identities);
  if(error){input.value=current?fmtDni(current):'';setMessage({text:error,error:true});return;}
  setIdentities(old=>({...old,[person]:dni}));
  // Los recibos de esa persona pasan a tener el DNI nuevo. Un CUIL que no coincide con ese DNI se descarta.
  setRows(old=>old.map(r=>r.employee!==person?r:{...r,dni,cuil:r.cuil&&Number(r.cuil.slice(2,10))===Number(dni)?r.cuil:undefined}));
  input.value=fmtDni(dni);
  setMessage({text:'DNI de '+person+' guardado.',error:false});
 }

 return <article className="employee-panel">
  <div className="paytoolbar"><h2>Personal · {people.length}</h2><button onClick={onAdd}>＋ Agregar empleado y recibo</button></div>
  <p>{monthly.length} recibos cargados en el mes seleccionado · {missingReceipt} sin recibo de sueldo · {missingDni} sin DNI.</p>
  {message&&<p role={message.error?'alert':'status'}>{message.text}</p>}
  <div className="paytable payroll-responsive people-table"><table>
   <thead><tr><th>Empleado</th><th>DNI</th><th>Recibo del mes</th><th></th></tr></thead>
   <tbody>{people.map(p=>{
    const own=monthly.filter(r=>r.employee===p);
    return <tr key={p}>
     <td data-label="Empleado"><span className="employee-initial">{p.trim().slice(0,1).toUpperCase()}</span>{p}</td>
     <td data-label="DNI"><input aria-label={'DNI de '+p} inputMode="numeric" maxLength={10} placeholder="Agregar DNI" key={identities[p]||''} defaultValue={identities[p]?fmtDni(identities[p]):''} onBlur={e=>save(p,e.target)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></td>
     <td data-label="Recibo del mes">{own.length?fmt(own.reduce((s,r)=>s+r.net,0)):'Sin recibo en este mes'}</td>
     <td data-label="" className="row-actions"><button onClick={()=>onOpen(p,own.length>0)}>{own.length?'Ver liquidación':'Cargar recibo'}</button></td>
    </tr>;
   })}</tbody>
  </table></div>
  {!people.length&&<p>Todavía no hay personas cargadas.</p>}
 </article>;
}
