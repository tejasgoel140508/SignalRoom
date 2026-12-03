import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'Signalroom · Incident workspace',description:'Deployment-aware incident triage for on-call teams'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
