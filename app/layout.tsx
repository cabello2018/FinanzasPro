import './globals.css';
import type {ReactNode} from 'react';
import type {Metadata,Viewport} from 'next';

export const metadata:Metadata={
 title:'FinanzasPro',
 description:'Gestión de personal y recibos de sueldo',
 applicationName:'FinanzasPro',
 icons:{
  icon:[{url:'/icon.svg',type:'image/svg+xml'},{url:'/icons/favicon-32.png',sizes:'32x32',type:'image/png'}],
  apple:[{url:'/icons/apple-touch-icon.png',sizes:'180x180'}],
 },
 appleWebApp:{capable:true,title:'FinanzasPro',statusBarStyle:'black'},
};

export const viewport:Viewport={
 themeColor:'#0a0d13',
 width:'device-width',
 initialScale:1,
};

export default function Layout({children}:{children:ReactNode}){return <html lang="es-AR"><body>{children}</body></html>}
