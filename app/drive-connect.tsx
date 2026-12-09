'use client';
import {useState,useRef,useEffect,useImperativeHandle,type Ref} from 'react';
import {validate,mergeInitial,payload,PayrollConflict,type Snapshot} from './drive-data';
type TokenResponse={access_token?:string;error?:string;expires_in?:number|string};
type GoogleWindow=Window&{google?:{accounts:{oauth2:{initTokenClient:(config:{client_id:string;scope:string;callback:(r:TokenResponse)=>void;error_callback:()=>void})=>{requestAccessToken:(options:{prompt:string})=>void}}}}};
export type DriveActions={openJournal:()=>void};
const sessionKey='finanzaspro-drive-session';
const clientId='516373549449-1lf74b4or2f6or25gag9rl0g3389o3te.apps.googleusercontent.com';
const base='https://www.googleapis.com/drive/v3/files',upload='https://www.googleapis.com/upload/drive/v3/files',filename='FinanzasPro-datos-v1.json';
export default function DriveConnect({snapshot,apply,onSaved,ref}:{snapshot:Snapshot;apply:(v:Snapshot)=>void;onSaved:(v:Snapshot)=>void;ref:Ref<DriveActions>}){
 const [status,setStatus]=useState('Drive todavía no conectado'),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false);
 const journalBusy=useRef(false);
 const [conflict,setConflict]=useState<{local:Snapshot;remote:Snapshot}|null>(null);
 const token=useRef(''),expiry=useRef(0),lock=useRef(false),last=useRef<Snapshot|null>(null),file=useRef(''),latest=useRef(snapshot),applyRef=useRef(apply),blocked=useRef(false);
 latest.current=snapshot;applyRef.current=apply;
 function forgetSession(){
  token.current='';expiry.current=0;setConnected(false);
  try{sessionStorage.removeItem(sessionKey);}catch{}
 }
 async function request(url:string,init:RequestInit={}){const res=await fetch(url,{cache:'no-store',...init,headers:{...init.headers,Authorization:'Bearer '+token.current}});if(res.status===401){forgetSession();throw Error('Sesión de Google vencida. Volvé a conectar.')}if(!res.ok)throw Error('Drive respondió '+res.status);return res;}
 async function sync(initial=false,resolution?:{local:Snapshot;remote:Snapshot}){
 if(lock.current||!token.current||blocked.current)return;
 if(Date.now()>=expiry.current){forgetSession();setStatus('Autorización vencida. Volvé a conectar; tus datos locales siguen disponibles.');return;}
 lock.current=true;setBusy(true);
 try{
 const local=latest.current;if(!validate(local))throw Error('Datos locales inválidos. No se escribió en Drive.');
 if(initial){const q=new URLSearchParams({q:"trashed = false and name = '"+filename+"'",fields:'nextPageToken,files(id,ownedByMe,shared)',pageSize:'100'});const list=await (await request(base+'?'+q)).json();if(list.nextPageToken||list.files.length>1)throw Error('Hay más de una copia en Drive. No se sobrescribió ninguna.');if(list.files.length){if(!list.files[0].ownedByMe||list.files[0].shared)throw Error('El archivo no es privado o no pertenece a esta cuenta.');file.current=list.files[0].id;}else{
 if(resolution)throw Error('La copia original de Drive ya no está disponible. Volvé a conectar.');
 if(!window.confirm('No hay una base de FinanzasPro en esta cuenta de Google. ¿Crear una copia privada con los recibos y movimientos que ves en la app?'))throw Error('Creación cancelada.');
 const boundary='fp_'+crypto.randomUUID();const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name:filename,mimeType:'application/json'})+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify(local)+'\r\n--'+boundary+'--';
 const created=await (await request(upload+'?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();file.current=created.id;const stored=await (await request(base+'/'+encodeURIComponent(created.id)+'?alt=media')).json();if(!validate(stored)||payload(stored)!==payload(local))throw Error('No se pudo verificar la copia en Drive.');last.current=local;onSaved(local);setConnected(true);setStatus('Copia privada guardada en Drive');return;}}
 const id=encodeURIComponent(file.current);const readMetadata=async()=>await (await request(base+'/'+id+'?fields=id,ownedByMe,shared,trashed,version')).json();const metadata=await readMetadata();if(!metadata.ownedByMe||metadata.shared||metadata.trashed)throw Error('La copia de Drive dejó de ser privada o disponible.');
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
 if(!etag&&typeof metadata.version!=='string')throw Error('Drive no devolvió la versión del archivo.');
 if(resolution||!etag){
  const stamp=new Date().toISOString();
  await request(base+'/'+id+'/copy?fields=id', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'FinanzasPro-respaldo-'+stamp+'.json',parents:['root']})});
 }
 const checked=await readMetadata();
 if(!checked.ownedByMe||checked.shared||checked.trashed)throw Error('La copia de Drive dejó de ser privada.');
 if(checked.version!==metadata.version){
  const current=await (await request(base+'/'+id+'?alt=media')).json();
  if(!validate(current)||payload(current)!==payload(remote)){
   setStatus('Drive recibió otros cambios. La sincronización volverá a comparar las copias.');
   return;
  }
  const confirmed=await readMetadata();
  if(confirmed.version!==checked.version||!confirmed.ownedByMe||confirmed.shared||confirmed.trashed){
   setStatus('Drive está actualizando el archivo. Se volverá a intentar.');
   return;
  }
 }
 if(payload(latest.current)!==payload(local))throw Error('Los datos de esta pestaña cambiaron. Volvé a conectar.');
 const headers:Record<string,string>={'Content-Type':'application/json'};
 if(etag)headers['If-Match']=etag;
 await request(upload+'/'+id+'?uploadType=media',{method:'PATCH',headers,body:JSON.stringify(next)});
 const stored=await (await request(base+'/'+id+'?alt=media')).json();
 if(!validate(stored)||payload(stored)!==payload(next))throw Error('No se pudo verificar la copia en Drive.');
 }
 if(payload(next)!==payload(local)){
  if(payload(latest.current)!==payload(local))throw Error('Hay cambios pendientes en esta pestaña. Volvé a conectar.');
  applyRef.current(next);
 }
 setConflict(null);last.current=next;onSaved(next);setConnected(true);setStatus('Sincronizado con Drive · '+new Date().toLocaleTimeString('es-AR'));
 }catch(e){blocked.current=!(e instanceof TypeError);setConnected(!!token.current);setStatus(e instanceof Error?e.message:'Error de sincronización');}finally{lock.current=false;setBusy(false);}
 }
 function keepLocalPayroll(){
 if(!conflict||busy)return;
 if(!window.confirm('¿Guardar en Drive lo que ves en pantalla? Lo que había antes en Drive se guarda como copia de respaldo (FinanzasPro-respaldo-…json), no se pierde.'))return;
 blocked.current=false;
 void sync(true,conflict);
 }
 async function connect(){setConflict(null);setBusy(true);setStatus('Abriendo autorización de Google…');try{
 const w=window as GoogleWindow;if(!w.google?.accounts?.oauth2)await new Promise<void>((resolve,reject)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=()=>resolve();s.onerror=()=>reject(Error('No se pudo cargar Google'));document.head.appendChild(s)});
 const oauth=w.google?.accounts?.oauth2;if(!oauth)throw Error('Google no disponible');const client=oauth.initTokenClient({client_id:clientId,scope:'https://www.googleapis.com/auth/drive.file',callback:r=>{if(!r.access_token){setStatus('Autorización rechazada');setBusy(false);return;}token.current=r.access_token;expiry.current=Date.now()+Math.max(0,Number(r.expires_in||3600)-60)*1000;try{sessionStorage.setItem(sessionKey,JSON.stringify({token:token.current,expiry:expiry.current}));}catch{}
 blocked.current=false;last.current=null;file.current='';setConnected(true);void sync(true);},error_callback:()=>{setStatus('No se completó la autorización');setBusy(false)}});client.requestAccessToken({prompt:'select_account'});
 }catch(e){setStatus(e instanceof Error?e.message:'Error de conexión');setBusy(false)}}
 useEffect(()=>{
  try{
   const saved=JSON.parse(sessionStorage.getItem(sessionKey)||'null');
   if(typeof saved?.token==='string'&&Number.isFinite(saved.expiry)&&saved.expiry>Date.now()){
    token.current=saved.token;expiry.current=saved.expiry;setConnected(true);void sync(true);
   }
  }catch{}
 },[]);
 async function publishJournal(popup:Window){
  try{
   if(!token.current||Date.now()>=expiry.current)throw Error('Conectá Drive para abrir el Excel.');
   if(blocked.current||!last.current||payload(latest.current)!==payload(last.current))throw Error('Esperá a que el panel indique Guardado en Google Drive.');
   const {buildJournal,journalMime,journalName}=await import('./journal-export');
   const data=await buildJournal(latest.current);
   const month=latest.current.period;
   const name=journalName(month);
   const fields='id,ownedByMe,shared,mimeType,webViewLink';
   const query=new URLSearchParams({q:"trashed = false and appProperties has { key='finanzasproJournal' and value='"+month+"' }",fields:'nextPageToken,files('+fields+')',pageSize:'100'});
   const list=await (await request(base+'?'+query)).json();
   if(list.nextPageToken||list.files.length>1)throw Error('Hay más de un Excel de este mes en Drive.');
   const existing=list.files[0];
   if(existing&&(!existing.ownedByMe||existing.shared||existing.mimeType!==journalMime))throw Error('El Excel existente no es privado o tiene otro formato.');
   const boundary='fp_'+crypto.randomUUID();
   const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(existing?{name}:{name,mimeType:journalMime,parents:['root'],appProperties:{finanzasproJournal:month}}),'\r\n--'+boundary+'\r\nContent-Type: '+journalMime+'\r\n\r\n',data,'\r\n--'+boundary+'--\r\n']);
   const result=await (await request(upload+(existing?'/'+encodeURIComponent(existing.id):'')+'?uploadType=multipart&fields='+fields,{method:existing?'PATCH':'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();
   if(!result.ownedByMe||result.shared||typeof result.id!=='string')throw Error('No se pudo verificar el acceso privado al Excel.');
   popup.location.replace('https://drive.google.com/open?id='+encodeURIComponent(result.id));
  }catch(error){popup.close();window.alert(error instanceof Error?error.message:'No se pudo abrir el Excel.');}
  finally{journalBusy.current=false;}
 }
 useImperativeHandle(ref,()=>({openJournal(){
  if(journalBusy.current)return;
  if(!token.current||Date.now()>=expiry.current){void connect();return;}
  const popup=window.open('about:blank','_blank');
  if(!popup){window.alert('Permití ventanas emergentes para abrir el Excel.');return;}
  popup.opener=null;
  popup.document.body.textContent='Guardando y abriendo el Excel en Google Drive…';
  journalBusy.current=true;
  void publishJournal(popup);
 }}));
 const currentPayload=payload(snapshot);
 useEffect(()=>{if(!connected||!last.current||currentPayload===payload(last.current))return;const timer=window.setTimeout(()=>void sync(),500);return()=>window.clearTimeout(timer)},[connected,currentPayload]);
 useEffect(()=>{if(!connected)return;const timer=window.setInterval(()=>void sync(!last.current),15000);return()=>window.clearInterval(timer)},[connected]);
 return <article className="drive-compact"><svg className="drive-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#0F9D58" d="M17 4h14L14 33H0z"/><path fill="#F4B400" d="M31 4 48 33H34L17 4z"/><path fill="#4285F4" d="M0 33h48l-7 12H7z"/><path fill="#EA4335" d="M34 33h14l-7 12z"/></svg><div className="drive-copy"><h2>Sincronización Google Drive</h2><span className={'drive-state '+(connected?'online':'offline')}><i/>{busy?'Conectando…':connected?(blocked.current?'Sincronización pausada':'Conectado'):'No conectado'}</span><p role="status">{status}</p>{conflict&&<><p>Revisá que los datos de la pantalla sean los correctos y guardalos. La versión anterior de Drive queda como respaldo.</p><button disabled={busy} onClick={keepLocalPayroll}>Guardar en Drive lo que ves en pantalla</button></>}</div><button disabled={busy} onClick={()=>void (connected?(blocked.current?(blocked.current=false,sync(!last.current)):sync(!last.current)):connect())}>{busy?'Sincronizando…':connected?'↻ Sincronizar ahora':'Conectar Drive'}</button></article>
}
