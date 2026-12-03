import {after} from 'next/server';
import {authorize,errorResponse} from '@/lib/http';
import {listIncidents,runJobs} from '@/lib/incidents';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(req:Request){try{await authorize(req);const incidents=await listIncidents();after(()=>runJobs(2));return Response.json({incidents,syncEnabled:!!process.env.PAGERDUTY_API_KEY,simulationEnabled:process.env.NODE_ENV!=='production'||process.env.ENABLE_SIMULATION==='true'},{headers:{'Cache-Control':'no-store'}});}catch(e){return errorResponse(e);}}
