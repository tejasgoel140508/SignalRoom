import {after} from 'next/server';
import {body,errorResponse,HttpError} from '@/lib/http';
import {verifySignature} from '@/lib/pagerduty';
import {ingest,runJobs} from '@/lib/incidents';
export const runtime='nodejs';export const maxDuration=60;
export async function POST(req:Request){try{const raw=await body(req);const secret=process.env.PAGERDUTY_WEBHOOK_SECRET;if(!secret)throw new HttpError(503,'Webhook secret is not configured');if(!verifySignature(raw,req.headers.get('x-pagerduty-signature'),secret))throw new HttpError(401,'Invalid webhook signature');const input=JSON.parse(raw.toString('utf8'));if(!['incident.triggered','incident.acknowledged','incident.resolved'].includes(input?.event?.event_type))return Response.json({ignored:true});const result=await ingest(input);after(()=>runJobs(1));return Response.json(result,{status:202});}catch(e){return errorResponse(e);}}
