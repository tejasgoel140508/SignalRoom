import {after} from 'next/server';
import {authorize,sameOrigin,errorResponse,HttpError} from '@/lib/http';
import {ingest,runJobs} from '@/lib/incidents';
import {mockIncident} from '@/lib/mock';
export const runtime='nodejs';export const maxDuration=60;
export async function POST(req:Request){try{authorize(req);sameOrigin(req);if(process.env.NODE_ENV==='production'&&process.env.ENABLE_SIMULATION!=='true')throw new HttpError(403,'Simulation is disabled');const result=await ingest(mockIncident(),true);after(()=>runJobs(1));return Response.json(result,{status:201});}catch(e){return errorResponse(e);}}
