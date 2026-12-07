'use client';
import {useState,useRef,useEffect} from 'react';
import {validate,mergeInitial,payload,PayrollConflict,type Snapshot} from './drive-data';
type TokenResponse={access_token?:string;error?:string;expires_in?:number|string};
type GoogleWindow=Window&{google?:{accounts:{oauth2:{initTokenClient:(config:{client_id:string;scope:string;callback:(r:TokenResponse)=>void;error_callback:()=>void})=>{requestAccessToken:(options:{prompt:string})=>void}}}}};
const clientId='516373549449-1lf74b4or2f6or25gag9rl0g3389o3te.apps.googleusercontent.com';
const base='https://www.googleapis.com/drive/v3/files',upload='https://www.googleapis.com/upload/drive/v3/files',filename='FinanzasPro-datos-v1.json';
export default function DriveConnect({snapshot,apply}:{snapshot:Snapshot;apply:(v:Snapshot)=>void}){
 const [status,setStatus]=useState('Drive todavía no conectado'),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false);
 const [conflict,setConflict]=useState<{local:Snapshot;remote:Snapshot}|null>(null);
 const token=useRef(''),expiry=useRef(0),lock=useRef(false),last=useRef<Snapshot|null>(null),file=useRef(''),latest=useRef(snapshot),applyRef=useRef(apply),blocked=useRef(false);
 latest.current=snapshot;applyRef.current=apply;
 async function request(url:string,init:RequestInit={}){const res=await fetch(url,{...init,headers:{...init.headers,Authorization:'Bearer '+token.current}});if(res.status===401){token.current='';setConnected(false);throw Error('Sesión de Google vencida. Volvé a conectar.')}if(!res.ok)throw Error('Drive respondió '+res.status);return res;}
 async function sync(initial=false,resolution?:{local:Snapshot;remote:Snapshot}){
 if(lock.current||!token.current||blocked.current)return;
 if(Date.now()>=expiry.current){token.current='';setConnected(false);setStatus('Autorización vencida. Volvé a conectar; tus datos locales siguen disponibles.');return;}
 lock.current=true;setBusy(true);
 try{
 const local=latest.current;if(!validate(local))throw Error('Datos locales inválidos. No se escribió en Drive.');
 if(initial){const q=new URLSearchParams({q:"trashed = false and name = '"+filename+"'",fields:'nextPageToken,files(id,ownedByMe,shared)',pageSize:'100'});const list=await (await request(base+'?'+q)).json();if(list.nextPageToken||list.files.length>1)throw Error('Hay más de una copia en Drive. No se sobrescribió ninguna.');if(list.files.length){if(!list.files[0].ownedByMe||list.files[0].shared)throw Error('El archivo no es privado o no pertenece a esta cuenta.');file.current=list.files[0].id;}else{
 if(resolution)throw Error('La copia original de Drive ya no está disponible. Volvé a conectar.');
 if(!window.confirm('No hay una base de FinanzasPro en esta cuenta de Google. ¿Crear una copia privada con los datos de prueba de este dispositivo?'))throw Error('Creación cancelada.');
 const boundary='fp_'+crypto.randomUUID();const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name:filename,mimeType:'application/json'})+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify(local)+'\r\n--'+boundary+'--';
 const created=await (await request(upload+'?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();file.current=created.id;last.current=local;setConnected(true);setStatus('Copia privada creada en Drive · datos de prueba');return;}}
 const id=encodeURIComponent(file.current);const metadata=await (await request(base+'/'+id+'?fields=id,ownedByMe,shared,trashed')).json();if(!metadata.ownedByMe||metadata.shared||metadata.trashed)throw Error('La copia de Drive dejó de ser privada o disponible.');
 const response=await request(base+'/'+id+'?alt=media');const etag=response.headers.get('ETag');const remote=await response.json();if(!validate(remote))throw Error('Formato de Drive inválido. No se sobrescribió nada.');
 let next=local;
 if(initial){
 if(resolution&&(payload(local)!==payload(resolution.local)||payload(remote)!==payload(resolution.remote))){
  setConflict(null);
  throw Error('Una copia cambió. Volvé a conectar para revisar los datos actualizados.');
 }
 try{next=mergeInitial(local,remote,!!resolution);}
 catch(error){if(error instanceof PayrollConflict)setConflict({local,remote});throw error;}
 }
 else if(last.current){const changedLocal=payload(local)!==payload(last.current),changedRemote=payload(remote)!==payload(last.current);if(changedLocal&&changedRemote&&payload(local)!==payload(remote))throw Error('Cambios simultáneos en dos dispositivos. Guardado detenido para conservar ambas copias.');if(changedRemote&&!changedLocal)next={...remote,period:local.period};}
 if(payload(latest.current)!==payload(local))throw Error('Cambios locales durante la sincronización. Volvé a conectar para comparar las copias.');
 if(payload(next)!==payload(remote)){
 if(!etag)throw Error('Drive no proporcionó control de versión. No se sobrescribió la copia.');
 await request(upload+'/'+id+'?uploadType=media',{method:'PATCH',headers:{'Content-Type':'application/json','If-Match':etag},body:JSON.stringify(next)});
 }
 if(payload(next)!==payload(local))applyRef.current(next);
 setConflict(null);last.current=next;setConnected(true);setStatus('Sincronizado con Drive · '+new Date().toLocaleTimeString('es-AR'));
 }catch(e){blocked.current=true;setConnected(false);setStatus(e instanceof Error?e.message:'Error de sincronización');}finally{lock.current=false;setBusy(false);}
 }
 function keepLocalPayroll(){
 if(!conflict||busy)return;
 if(!window.confirm('¿Guardar en Drive las liquidaciones de esta computadora en los casos donde difieren? Se conservarán los demás registros. Se descargará un respaldo de la copia de Drive.'))return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(conflict.remote,null,2)],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;link.download='FinanzasPro-respaldo-Drive.json';link.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 blocked.current=false;
 void sync(true,conflict);
 }
 async function connect(){setConflict(null);setBusy(true);setStatus('Abriendo autorización de Google…');try{
 const w=window as GoogleWindow;if(!w.google?.accounts?.oauth2)await new Promise<void>((resolve,reject)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=()=>resolve();s.onerror=()=>reject(Error('No se pudo cargar Google'));document.head.appendChild(s)});
 const oauth=w.google?.accounts?.oauth2;if(!oauth)throw Error('Google no disponible');const client=oauth.initTokenClient({client_id:clientId,scope:'https://www.googleapis.com/auth/drive.file',callback:r=>{if(!r.access_token){setStatus('Autorización rechazada');setBusy(false);return;}token.current=r.access_token;expiry.current=Date.now()+Math.max(0,Number(r.expires_in||3600)-60)*1000;blocked.current=false;last.current=null;file.current='';void sync(true);},error_callback:()=>{setStatus('No se completó la autorización');setBusy(false)}});client.requestAccessToken({prompt:'select_account'});
 }catch(e){setStatus(e instanceof Error?e.message:'Error de conexión');setBusy(false)}}
 useEffect(()=>{if(!connected)return;const timer=window.setInterval(()=>void sync(),15000);return()=>window.clearInterval(timer)},[connected]);
 return <article className="drive-compact"><svg className="drive-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#0F9D58" d="M17 4h14L14 33H0z"/><path fill="#F4B400" d="M31 4 48 33H34L17 4z"/><path fill="#4285F4" d="M0 33h48l-7 12H7z"/><path fill="#EA4335" d="M34 33h14l-7 12z"/></svg><div className="drive-copy"><h2>Sincronización Google Drive</h2><span className={'drive-state '+(connected?'online':'offline')}><i/>{busy?'Conectando…':connected?'Conectado':'No conectado'}</span><p role="status">{status}</p>{conflict&&<button disabled={busy} onClick={keepLocalPayroll}>Usar recibos de esta computadora</button>}</div><button disabled={busy} onClick={()=>void (connected?sync():connect())}>{busy?'Sincronizando…':connected?'↻ Sincronizar ahora':'Conectar Drive'}</button></article>
}
