'use client';
// Micrófono maestro. Mismo botón y mismo comportamiento que Family Finance:
// tocar para hablar, tocar de nuevo para terminar; responde en pantalla y en voz alta.
// Las preguntas se responden al instante. Cargar o cambiar datos siempre pide confirmación.
import {useEffect,useRef,useState} from 'react';
import {portion,type Row} from './payroll';
import type {Entry} from './movements';
import {parseCommand,monthName,type Command} from './voice';

const MIC_KEY='finanzaspro-mic-enabled';
const money=(n:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(n/100);
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};

// --- Voz de respuesta (misma selección de voz que Family Finance) ---
const enhanced=/\b(?:natural|neural|premium|enhanced|mejorad[ao]|high quality)\b/i;
const countryPreference=['es-ar','es-uy','es-419','es-mx','es-us','es-cl','es-co','es-pe'];
function selectVoice(voices:SpeechSynthesisVoice[]){
 let best:SpeechSynthesisVoice|null=null,bestScore=-Infinity;
 for(const voice of voices){
  const language=voice.lang?.toLowerCase().replace(/_/g,'-')??'';
  if(voice.localService===false||!/^es(?:-|$)/.test(language))continue;
  const region=countryPreference.indexOf(language);
  const score=(enhanced.test(voice.name??'')?30:0)+(region>=0?20-region:0)+(voice.default?1:0);
  if(score>bestScore){best=voice;bestScore=score;}
 }
 return best;
}
function spoken(text:string){
 return text.replace(/([−-])?\s*\$\s*(\d{1,3}(?:[.   ]\d{3})+|\d+)(?:,(\d{1,2})(?!\d))?/gu,(_w,negative,integer,decimal)=>{
  const units=integer.replace(/[^\d]/g,'');const cents=Number((decimal??'').padEnd(2,'0'));
  return ` ${negative?'menos ':''}${units} ${Number(units)===1?'peso':'pesos'}${cents?` con ${cents} ${cents===1?'centavo':'centavos'}`:''}`;
 }).replace(/\s*·\s*/g,'. ').replace(/\s{2,}/g,' ').trim();
}
function speak(text:string){
 const synthesis=typeof window!=='undefined'?window.speechSynthesis:undefined;
 if(!text||!synthesis)return;
 const voices=synthesis.getVoices?.()??[];
 const voice=selectVoice(voices);
 // Si el navegador solo ofrece voces en castellano remotas, la respuesta queda en pantalla.
 if(!voice&&voices.some(v=>/^es(?:[-_]|$)/i.test(v.lang??'')))return;
 const u=new SpeechSynthesisUtterance(spoken(text));
 if(voice)u.voice=voice;
 u.lang=voice?.lang||'es-AR';u.rate=0.96;u.pitch=1;
 synthesis.cancel();synthesis.speak(u);
}

type Phase='idle'|'permission'|'starting'|'recording'|'processing';
type Pending={title:string;lines:string[];apply:()=>void;done:string};
type Result={heard:string;answer?:string;error?:boolean;pending?:Pending};

// Tipos mínimos de la API de dictado del navegador.
type Recognition={lang:string;continuous:boolean;interimResults:boolean;start():void;stop():void;abort():void;
 onstart:(()=>void)|null;onaudiostart:(()=>void)|null;onend:(()=>void)|null;
 onerror:((e:{error:string})=>void)|null;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null};

export default function VoiceAssistant({people,rows,setRows,entries,setEntries,rates,identities,period,setPeriod}:{people:string[];rows:Row[];setRows:React.Dispatch<React.SetStateAction<Row[]>>;entries:Entry[];setEntries:React.Dispatch<React.SetStateAction<Entry[]>>;rates:Record<string,number>;identities:Record<string,string>;period:string;setPeriod:(p:string)=>void}){
 const [phase,setPhase]=useState<Phase>('idle');
 const [result,setResult]=useState<Result|null>(null);
 const [typed,setTyped]=useState('');
 const session=useRef<{rec:Recognition;segments:string[];results:string[];started:boolean;released:boolean;error:string;empty:number;timer?:ReturnType<typeof setTimeout>}|null>(null);
 const data=useRef({people,rows,entries,rates,identities,period});
 data.current={people,rows,entries,rates,identities,period};

 useEffect(()=>()=>{session.current?.rec.abort();window.speechSynthesis?.cancel();},[]);
 // Algunos navegadores cargan las voces tarde.
 useEffect(()=>{window.speechSynthesis?.getVoices?.();},[]);

 function summary(p:string){
  const {rows,rates}=data.current;const rate=rates[p]??3000;
  const monthly=rows.filter(r=>r.period===p);
  const net=monthly.reduce((s,r)=>s+r.net,0),pct=monthly.reduce((s,r)=>s+portion(r.net,r.rate??rate),0),fixed=monthly.reduce((s,r)=>s+r.fixed,0);
  return {monthly,net,pct,fixed,nico:pct-fixed,render:net-pct,rate};
 }

 // Convierte el comando en respuesta (preguntas) o en una acción a confirmar.
 function handle(cmd:Command,heard:string):Result{
  const {people,rows,identities}=data.current;
  if(cmd.type==='unknown')return {heard,answer:cmd.reason,error:true};
  const month=monthName(cmd.period);
  const s=summary(cmd.period);
  const none='No hay recibos cargados en '+month+'.';
  switch(cmd.type){
   case 'ask-nico':return {heard,answer:s.monthly.length?'En '+month+' quedan para Nico '+money(s.nico)+' · '+s.monthly.length+' recibos.':none};
   case 'ask-render':return {heard,answer:s.monthly.length?'En '+month+' hay que rendir '+money(s.render)+'.':none};
   case 'ask-total':return {heard,answer:s.monthly.length?'En '+month+' los recibos suman '+money(s.net)+' · '+s.monthly.length+' empleados.':none};
   case 'ask-summary':return {heard,answer:s.monthly.length?month[0].toUpperCase()+month.slice(1)+' · recibos '+money(s.net)+' · porcentaje '+money(s.pct)+' · restado '+money(s.fixed)+' · para Nico '+money(s.nico)+' · a rendir '+money(s.render)+'.':none};
   case 'ask-missing':{
    const missing=people.filter(p=>!s.monthly.some(r=>r.employee===p&&(r.receiptKind??'Sueldo')==='Sueldo'));
    return {heard,answer:missing.length?'En '+month+' falta el recibo de sueldo de '+missing.join(', ')+'.':'En '+month+' están todos los recibos cargados.'};
   }
   case 'ask-employees':{
    const parts=cmd.people.map(p=>{
     const own=s.monthly.filter(x=>x.employee===p).sort((a,b)=>['Sueldo','Aguinaldo','Bono'].indexOf(a.receiptKind??'Sueldo')-['Sueldo','Aguinaldo','Bono'].indexOf(b.receiptKind??'Sueldo'));
     if(!own.length)return p+': sin recibo en '+month;
     const line=(r:Row)=>{const share=portion(r.net,r.rate??s.rate);return (r.receiptKind??'Sueldo').toLowerCase()+' '+money(r.net)+' · para Nico '+money(share-r.fixed)+' · a rendir '+money(r.net-share);};
     if(own.length===1)return p+': '+line(own[0]);
     const net=own.reduce((t,r)=>t+r.net,0),share=own.reduce((t,r)=>t+portion(r.net,r.rate??s.rate),0),fixed=own.reduce((t,r)=>t+r.fixed,0);
     return p+': '+own.map(line).join(' · ')+' · en total '+money(net)+', para Nico '+money(share-fixed)+', a rendir '+money(net-share);
    });
    return {heard,answer:parts.join(' · ')+'.'};
   }
   case 'go':return {heard,pending:{title:'Cambiar de mes',lines:['Ver '+month],apply:()=>setPeriod(cmd.period),done:'Mostrando '+month+'.'}};
   case 'movement':return {heard,pending:{title:cmd.kind==='Gastos'?'Registrar gasto':'Registrar ingreso',lines:[cmd.name,money(cmd.amount),month],
    apply:()=>setEntries(old=>[...old,{id:crypto.randomUUID(),name:cmd.name,amount:cmd.amount,kind:cmd.kind,period:cmd.period}]),done:(cmd.kind==='Gastos'?'Gasto':'Ingreso')+' registrado en '+month+'.'}};
   case 'set-receipt':{
    const existing=s.monthly.find(r=>r.employee===cmd.person&&(r.receiptKind??'Sueldo')===cmd.kind);
    const own=rows.filter(r=>r.employee===cmd.person&&r.period!==cmd.period&&(r.receiptKind??'Sueldo')===cmd.kind).sort((a,b)=>Math.abs(+a.period.replace('-','')-+cmd.period.replace('-',''))-Math.abs(+b.period.replace('-','')-+cmd.period.replace('-','')));
    const net=cmd.net??existing?.net;
    if(net===undefined)return {heard,answer:cmd.person+' no tiene recibo de '+cmd.kind.toLowerCase()+' en '+month+'. Decime el neto, por ejemplo: "'+cmd.person.split(/[ ,]+/)[0]+' neto 1.200.000".',error:true};
    const rate=existing?.rate??s.rate;
    const fixed=cmd.fixed??existing?.fixed??own[0]?.fixed??0;
    const share=portion(net,rate);
    if(fixed>share)return {heard,answer:'Lo que se resta ('+money(fixed)+') supera el porcentaje ('+money(share)+'). No se cargó nada.',error:true};
    const lines=[cmd.person+' · '+cmd.kind.toLowerCase()+' · '+month,cmd.kind+' '+money(net)+(existing&&existing.net!==net?' (antes '+money(existing.net)+')':''),'Se resta '+money(fixed)+(existing&&existing.fixed!==fixed?' (antes '+money(existing.fixed)+')':''),'Para Nico '+money(share-fixed)+' · a rendir '+money(net-share)];
    const dni=identities[cmd.person];
    return {heard,pending:{title:(existing?'Cambiar recibo':'Cargar recibo')+(cmd.kind==='Sueldo'?'':' de '+cmd.kind.toLowerCase()),lines,
     apply:()=>setRows(old=>{
      const i=old.findIndex(r=>r.employee===cmd.person&&r.period===cmd.period&&(r.receiptKind??'Sueldo')===cmd.kind);
      if(i>=0)return old.map((r,j)=>j===i?{...r,net,fixed}:r);
      return [...old,{id:crypto.randomUUID(),employee:cmd.person,period:cmd.period,receiptKind:cmd.kind,net,fixed,...(dni?{dni}:{})}];
     }),done:cmd.kind+' de '+cmd.person+' guardado en '+month+'.'}};
   }
  }
  return {heard,answer:'No entendí.',error:true};
 }

 function run(texts:string[]){
  const ctx={people:data.current.people,period:data.current.period,today:today()};
  const heard=texts.find(Boolean)||'';
  // Si el dictado dio varias versiones, usa la primera que se entienda.
  let best:{cmd:Command;text:string}|null=null;
  for(const text of texts){const cmd=parseCommand(text,ctx);if(cmd.type!=='unknown'){best={cmd,text};break;}if(!best)best={cmd,text};}
  if(!best)return;
  const r=handle(best.cmd,best.text||heard);
  setResult(r);
  speak(r.pending?r.pending.title+'. '+r.pending.lines.join('. ')+'. ¿Confirmás?':r.answer||'');
 }

 function finish(){
  const s=session.current;if(!s)return;
  clearTimeout(s.timer);session.current=null;setPhase('idle');
  const text=s.segments.join(' ').trim();
  if(s.error||!text){setResult({heard:'',answer:s.error||'No se detectó voz. Esperá a que diga «Escuchando» antes de hablar.',error:true});return;}
  run([text]);
 }

 function complete(){
  const s=session.current;if(!s)return;
  const parts=s.results.filter(Boolean);
  s.segments.push(...parts);s.results=[];s.started=false;
  if(s.released||s.error)return finish();
  s.empty=parts.length?0:s.empty+1;
  if(s.empty>=2){s.error='El micrófono no recibió voz. Volvé a intentar y hablá cuando diga «Escuchando».';return finish();}
  try{s.rec.start();}catch{s.error='El navegador interrumpió el dictado. Volvé a intentar.';finish();}
 }

 function permissionHelp(){
  return /Android/i.test(navigator.userAgent)?'En Chrome, abrí FinanzasPro y permití el micrófono en los permisos del sitio. Si sigue bloqueado, revisá Ajustes de Android → Apps → Chrome → Permisos → Micrófono.':'Revisá el permiso de micrófono de FinanzasPro en los ajustes del navegador y volvé a intentar.';
 }

 async function requestPermission(){
  setPhase('permission');
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   stream.getTracks().forEach(t=>t.stop());
   try{localStorage.setItem(MIC_KEY,'granted');}catch{}
   setPhase('idle');start();
  }catch(e){
   setPhase('idle');
   const name=e instanceof DOMException?e.name:'';
   setResult({heard:'',error:true,answer:name==='NotAllowedError'?permissionHelp():name==='NotFoundError'?'El navegador no encontró un micrófono disponible.':'No pude acceder al micrófono. Revisá si otra app lo está usando y volvé a intentar.'});
  }
 }

 function start(){
  const w=window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
  const Rec=w.SpeechRecognition||w.webkitSpeechRecognition;
  const android=/Android/i.test(navigator.userAgent);
  if(!Rec){setResult({heard:'',error:true,answer:'El dictado no está disponible en este navegador. Abrí FinanzasPro en Chrome o Safari, o escribí la pregunta acá abajo.'});return;}
  let granted=false;try{granted=!!localStorage.getItem(MIC_KEY);}catch{}
  // En Android el dictado se arranca directo desde el toque para que Chrome muestre su propio permiso.
  if(!android&&navigator.mediaDevices?.getUserMedia&&!granted){void requestPermission();return;}
  window.speechSynthesis?.cancel();
  setResult(null);
  const rec=new Rec();
  const s={rec,segments:[] as string[],results:[] as string[],started:false,released:false,error:'',empty:0} as NonNullable<typeof session.current>;
  session.current=s;
  rec.lang='es-AR';rec.continuous=true;rec.interimResults=true;
  rec.onaudiostart=()=>{try{localStorage.setItem(MIC_KEY,'granted');}catch{}};
  rec.onstart=()=>{if(session.current!==s)return;s.started=true;if(s.released){rec.stop();return;}setPhase('recording');};
  rec.onresult=e=>{if(session.current!==s)return;s.results=Array.from(e.results,r=>r[0]?.transcript?.trim()||'');};
  rec.onerror=e=>{
   if(session.current!==s||['no-speech','aborted'].includes(e.error))return;
   if(e.error==='not-allowed'){try{localStorage.removeItem(MIC_KEY);}catch{}}
   s.error=({'not-allowed':permissionHelp(),'service-not-allowed':'El servicio de dictado de este navegador no está disponible.','audio-capture':'El navegador no pudo capturar audio. Revisá el micrófono y volvé a intentar.',network:'El servicio de dictado no respondió. Revisá la conexión y volvé a intentar.'} as Record<string,string>)[e.error]||'El navegador interrumpió el dictado. Volvé a intentar.';
  };
  rec.onend=()=>{if(session.current===s)complete();};
  setPhase('starting');
  try{rec.start();}catch{session.current=null;setPhase('idle');setResult({heard:'',error:true,answer:'No pude activar el dictado. Volvé a intentar.'});}
 }

 function stop(){
  const s=session.current;if(!s||s.released)return;
  s.released=true;setPhase('processing');
  if(s.started)s.rec.stop();
  s.timer=setTimeout(()=>{if(session.current!==s)return;if(s.started)s.rec.abort();complete();},7000);
 }

 function toggle(){
  if(phase==='permission'||phase==='processing')return;
  if(session.current)stop();else start();
 }

 function confirm(){
  const p=result?.pending;if(!p)return;
  p.apply();
  setResult({heard:result.heard,answer:p.done});
  speak(p.done);
 }

 const label=({permission:'Esperando permiso del micrófono…',starting:'Activando micrófono…',recording:'Escuchando · Tocá para terminar',processing:'Procesando dictado…'} as Record<string,string>)[phase]||'Asistente de voz';
 const pressed=phase==='recording'||phase==='starting';

 return <>
  {result&&<section className="voice-card" role="dialog" aria-label="Respuesta del asistente de voz">
   <button type="button" className="voice-close" aria-label="Cerrar" onClick={()=>{setResult(null);window.speechSynthesis?.cancel();}}>×</button>
   {result.heard&&<p className="voice-heard">«{result.heard}»</p>}
   {result.answer&&<p className={result.error?'voice-answer error':'voice-answer'}>{result.answer}</p>}
   {result.pending&&<div className="voice-pending">
    <strong>{result.pending.title}</strong>
    <ul>{result.pending.lines.map(l=><li key={l}>{l}</li>)}</ul>
    <div className="voice-buttons"><button type="button" onClick={confirm}>Confirmar</button><button type="button" className="voice-cancel" onClick={()=>{setResult({heard:result.heard,answer:'Cancelado. No se cargó nada.'});window.speechSynthesis?.cancel();}}>Cancelar</button></div>
   </div>}
   <form className="voice-type" onSubmit={e=>{e.preventDefault();if(typed.trim()){run([typed.trim()]);setTyped('');}}}>
    <input aria-label="Escribir una pregunta o pedido" placeholder="O escribilo: ¿cuánto quedó para Nico?" value={typed} onChange={e=>setTyped(e.target.value)}/>
    <button type="submit">Enviar</button>
   </form>
   {result.error&&<p className="voice-examples">Ejemplos: «¿Cuánto quedó para Nico este mes?» · «¿Cuál fue el sueldo de Zurita y Albarracín?» · «¿Cuánto hay que rendir en noviembre?» · «Juárez neto 1.089.000 restar 100 mil» · «Gasto 50 mil nafta» · «¿Quiénes faltan?»</p>}
  </section>}
  <div className="home-mic-dock">
   <p className="home-voice-status" role="status" data-phase={phase}>{label}</p>
   <button className="home-mic" type="button" aria-label={label} title="Asistente de voz" aria-pressed={pressed} disabled={phase==='permission'||phase==='processing'} onClick={toggle} onContextMenu={e=>{e.preventDefault();setResult(r=>r??{heard:'',answer:'Escribí tu pregunta o pedido.'});}}>
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6"/></svg>
   </button>
  </div>
 </>;
}
