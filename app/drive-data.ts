import type {Row} from './payroll';
import type {Entry} from './movements';
export type Snapshot={version:1;rows:Row[];people:string[];entries:Entry[];rates:Record<string,number>;identities:Record<string,string>;period:string};
export function validate(v:unknown):v is Snapshot {
 if(!v||typeof v!=='object')return false;
 const s=v as Snapshot, money=(n:number)=>Number.isSafeInteger(n)&&n>=0, month=(p:string)=>typeof p==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p);
 return s.version===1&&month(s.period)&&Array.isArray(s.people)&&s.people.every(p=>typeof p==='string')&&Array.isArray(s.rows)&&s.rows.every(r=>r&&typeof r.id==='string'&&typeof r.employee==='string'&&month(r.period)&&money(r.net)&&money(r.fixed)&&(r.rate===undefined||(money(r.rate)&&r.rate<=10000)))&&Array.isArray(s.entries)&&s.entries.every(e=>e&&typeof e.name==='string'&&money(e.amount)&&['Gastos','Ingresos'].includes(e.kind)&&(!e.period||month(e.period)))&&!!s.rates&&typeof s.rates==='object'&&!Array.isArray(s.rates)&&Object.entries(s.rates).every(([k,n])=>month(k)&&money(n)&&n<=10000)&&!!s.identities&&typeof s.identities==='object'&&!Array.isArray(s.identities)&&Object.values(s.identities).every(n=>typeof n==='string');
}
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export class PayrollConflict extends Error {}
export function mergeInitial(local:Snapshot,remote:Snapshot,keepLocalPayroll=false):Snapshot {
 const rows=[...remote.rows],entries=[...remote.entries];
 for(const row of local.rows){
  const matches=rows.map((candidate,index)=>({candidate,index})).filter(({candidate})=>
   candidate.id===row.id||(candidate.period===row.period&&(
    (!!row.dni&&row.dni===candidate.dni)||norm(candidate.employee)===norm(row.employee)
   )));
  if(matches.length>1)throw Error('Hay liquidaciones duplicadas. Revisá las copias antes de sincronizar.');
  const match=matches[0];
  if(!match){rows.push(row);continue;}
  if(!same({...match.candidate,id:''},{...row,id:''})){
   if(!keepLocalPayroll)throw new PayrollConflict('Hay liquidaciones distintas en esta computadora y Drive.');
   rows[match.index]=row;
  }
 }
 for(const e of local.entries){const found=entries.find(x=>e.id&&x.id===e.id);if(found){if(!same(found,e))throw Error('Movimiento modificado en ambos dispositivos. No se sobrescribió nada.');}else if(!e.id&&entries.some(x=>same(x,e))){continue;}else entries.push(e);}
 const rates={...remote.rates},identities={...remote.identities};
 for(const [k,v] of Object.entries(local.rates)){if(Object.hasOwn(rates,k)&&rates[k]!==v)throw Error('Porcentajes diferentes para el mismo mes. No se sobrescribió nada.');rates[k]=v;}
 for(const [k,v] of Object.entries(local.identities)){if(Object.hasOwn(identities,k)&&identities[k]&&v&&identities[k]!==v)throw Error('Identidades diferentes. No se sobrescribió nada.');if(v)identities[k]=v;}
 return {version:1,rows,entries,people:[...new Set([...remote.people,...local.people])],rates,identities,period:local.period};
}
// Representación para comparar copias. El mes que se está mirando no cuenta como cambio de datos.
export function payload(s:Snapshot){return JSON.stringify({...s,period:undefined});}
