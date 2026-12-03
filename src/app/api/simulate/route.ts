import {after} from 'next/server';
import {authorize,sameOrigin,errorResponse,HttpError} from '@/lib/http';
import {ingest,runJobs} from '@/lib/incidents';
import {mockIncident} from '@/lib/mock';
import {generatedIncident} from '@/lib/ai-simulation';
import {safeGeminiError} from '@/lib/gemini-errors';
export const runtime='nodejs';export const maxDuration=60;
export async function POST(req:Request){try{await authorize(req);sameOrigin(req);if(process.env.NODE_ENV==='production'&&process.env.ENABLE_SIMULATION!=='true')throw new HttpError(403,'Simulation is disabled');const params=new URL(req.url).searchParams;const batch=params.get('batch')==='true';const ai=params.get('ai')==='true';if(ai&&!process.env.LLM_API_KEY)throw new HttpError(503,'Set LLM_API_KEY on the server to generate Gemini incidents.');let payloads;try{payloads=await Promise.all(Array.from({length:batch?10:1},(_,n)=>ai?generatedIncident(n):Promise.resolve(mockIncident(n))));}catch(error){throw new HttpError(502,safeGeminiError(error));}const results=[];for(const payload of payloads)results.push(await ingest(payload,true));after(()=>runJobs(1));return Response.json({...results[0],count:results.length,evidenceSource:ai?'gemini':'fixture'},{status:201});}catch(e){return errorResponse(e);}}
