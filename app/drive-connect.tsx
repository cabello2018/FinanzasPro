'use client';
import {useState,useRef} from 'react';
type TokenResponse={access_token?:string;error?:string};
type GoogleWindow=Window&{google?:{accounts:{oauth2:{initTokenClient:(config:{client_id:string;scope:string;callback:(r:TokenResponse)=>void;error_callback:()=>void})=>{requestAccessToken:(options:{prompt:string})=>void}}}}};
const clientId='516373549449-1lf74b4or2f6or25gag9rl0g3389o3te.apps.googleusercontent.com';
export default function DriveConnect(){
 const [status,setStatus]=useState('Drive todavía no conectado');const [busy,setBusy]=useState(false);const token=useRef('');
 async function connect(){setBusy(true);setStatus('Abriendo autorización de Google…');try{
 const w=window as GoogleWindow;
 if(!w.google?.accounts?.oauth2){await new Promise<void>((resolve,reject)=>{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>resolve();script.onerror=()=>reject(Error('No se pudo cargar Google'));document.head.appendChild(script)})}
 const oauth=w.google?.accounts?.oauth2;if(!oauth)throw Error('Google no disponible');
 const client=oauth.initTokenClient({client_id:clientId,scope:'https://www.googleapis.com/auth/drive.file',callback:async r=>{try{if(!r.access_token)throw Error(r.error||'Autorización rechazada');token.current=r.access_token;const response=await fetch('https://www.googleapis.com/drive/v3/files?fields=files(id),nextPageToken&pageSize=1',{headers:{Authorization:'Bearer '+token.current}});if(!response.ok)throw Error('Drive respondió '+response.status);setStatus('Autorización de Drive verificada. Sincronización de registros aún no habilitada.')}catch(e){setStatus(e instanceof Error?e.message:'Error de Drive')}finally{token.current='';setBusy(false)}},error_callback:()=>{setStatus('No se completó la autorización de Google');setBusy(false)}});
 client.requestAccessToken({prompt:'consent'});
 }catch(e){setStatus(e instanceof Error?e.message:'Error de conexión');setBusy(false)}}
 return <article><h2>Google Drive</h2><p>Prueba de autorización. No copia, modifica ni elimina archivos ni registros.</p><button disabled={busy} onClick={()=>void connect()}>{busy?'Conectando…':'Autorizar Google Drive'}</button><p role="status">{status}</p></article>
}
