'use client';
import {useState} from 'react';
import {units} from './payroll';

export type Entry={id?:string;name:string;amount:number;kind:string;period?:string};

// Identifica un movimiento por su id. Los movimientos antiguos sin id se comparan por contenido.
// No se usa la posición en la lista: la sincronización con Drive puede reordenarla mientras se edita.
function sameEntry(a:Entry,b:Entry){
 if(a.id||b.id)return a.id===b.id;
 return a.name===b.name&&a.amount===b.amount&&a.kind===b.kind&&a.period===b.period;
}

export default function Movements({entries,setEntries,period,filter}:{entries:Entry[];setEntries:React.Dispatch<React.SetStateAction<Entry[]>>;period:string;filter?:string}){
 const [kind,setKind]=useState('Gastos'),[name,setName]=useState(''),[amount,setAmount]=useState(''),[editing,setEditing]=useState<Entry|null>(null),[error,setError]=useState('');
 const fmt=(n:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(n/100);

 function reset(){setEditing(null);setName('');setAmount('');setError('');}

 function save(e:React.FormEvent){
  e.preventDefault();
  const cents=units(amount);
  if(!name.trim()||cents===null||cents<=0){setError('Ingresá concepto e importe válido. Ejemplos: 150000, 150.000 o 1.500,50.');return;}
  if(editing===null){
   setEntries(old=>[...old,{id:crypto.randomUUID(),name:name.trim(),amount:cents,kind:filter||kind,period}]);
   reset();
   return;
  }
  const original=editing;
  if(!entries.some(v=>sameEntry(v,original))){setError('Este movimiento cambió o se eliminó en otro dispositivo. Cancelá y volvé a elegirlo.');return;}
  setEntries(old=>old.map(v=>sameEntry(v,original)?{...v,name:name.trim(),amount:cents,kind:filter||kind,period:v.period||period,id:v.id||crypto.randomUUID()}:v));
  reset();
 }

 function remove(entry:Entry){
  if(!window.confirm('¿Eliminar únicamente este movimiento?'))return;
  setEntries(old=>{
   const index=old.findIndex(v=>sameEntry(v,entry));
   return index<0?old:old.filter((_,j)=>j!==index);
  });
  reset();
 }

 const visible=entries.filter(v=>(!filter||v.kind===filter)&&(!v.period||v.period===period));
 return <article>
  <h2>{filter?'Registrar '+filter.toLowerCase():'Carga rápida de movimientos'}</h2>
  <form onSubmit={save}>
   {!filter&&<select aria-label="Tipo de movimiento" value={kind} onChange={e=>setKind(e.target.value)}><option>Gastos</option><option>Ingresos</option></select>}
   <input required placeholder="Concepto" aria-label="Concepto" value={name} onChange={e=>setName(e.target.value)}/>
   <input required inputMode="decimal" placeholder="Importe ARS (ej. 150.000)" aria-label="Importe" value={amount} onChange={e=>setAmount(e.target.value)}/>
   <button>{editing===null?'Registrar':'Guardar cambios'}</button>
   {editing!==null&&<button type="button" onClick={reset}>Cancelar</button>}
  </form>
  {error&&<p role="alert">{error}</p>}
  <div className="paytable payroll-responsive movements-table"><table>
   <thead><tr><th>Concepto</th><th>Tipo</th><th>Importe</th><th>Acciones</th></tr></thead>
   <tbody>{visible.map((v,i)=><tr key={v.id||'sin-id-'+i}>
    <td data-label="Concepto">{v.name}</td><td data-label="Tipo">{v.kind}</td><td data-label="Importe">{fmt(v.amount)}</td>
    <td data-label="" className="row-actions">
     <button type="button" onClick={()=>{setEditing(v);setName(v.name);setAmount(String(v.amount/100).replace('.',','));setKind(v.kind);setError('');}}>Editar</button>{' '}
     <button type="button" onClick={()=>remove(v)}>Eliminar</button>
    </td>
   </tr>)}</tbody>
  </table></div>
 </article>;
}
