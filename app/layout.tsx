import './globals.css';
import type {ReactNode} from 'react';
export const metadata={title:'FinanzasPro',description:'Gestión financiera empresarial'};
export default function Layout({children}:{children:ReactNode}){return <html lang="es-AR"><body>{children}</body></html>}