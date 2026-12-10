import type {MetadataRoute} from 'next';

// Permite instalar FinanzasPro en el celular (pantalla de inicio, pantalla completa, ícono propio).
export default function manifest():MetadataRoute.Manifest{
 return {
  name:'FinanzasPro',
  short_name:'FinanzasPro',
  description:'Gestión de personal y recibos de sueldo',
  lang:'es-AR',
  start_url:'/',
  scope:'/',
  display:'standalone',
  orientation:'portrait',
  background_color:'#0a0d13',
  theme_color:'#0a0d13',
  icons:[
   {src:'/icons/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
   {src:'/icons/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
   {src:'/icons/icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'},
  ],
 };
}
