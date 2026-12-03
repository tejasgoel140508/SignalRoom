import {record} from '@/lib/timeline';
import {after} from 'next/server';
import {authorize,sameOrigin,body,errorResponse,HttpError} from '@/lib/http';
import {query,transaction} from '@/lib/db';
import {regenerate,runJobs} from '@/lib/incidents';
import {syncStatus} from '@/lib/pagerduty';
import type {Incident} from '@/lib/types';
export const runtime='nodejs';export const maxDuration=60;
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){try{const user=await authorize(req);sameOrigin(req);const {id}=await params;const {action}=JSON.parse((await body(req)).toString());const [incident]=await query<Incident>('SELECT * FROM incidents WHERE id=$1',[id]);if(!incident)throw new HttpError(404,'Incident not found');if(action==='regenerate'){await regenerate(id);after(()=>runJobs(1));return Response.json({queued:true});}if(action!=='acknowledged'&&action!=='resolved')throw new HttpError(400,'Unknown action');if(incident.status==='resolved')throw new HttpError(409,'This incident is already resolved');let synced;try{synced=await syncStatus(id,action,!!incident.simulated);}catch(e){throw new HttpError(502,e instanceof Error?e.message:'PagerDuty unavailable');}await transaction(async q=>{const changed=await q('UPDATE incidents SET status=$1,updated_at=$2 WHERE id=$3 AND updated_at=$4 RETURNING id',[action,new Date().toISOString(),id,incident.updated_at]);if(!changed.length)throw new HttpError(409,'Incident changed during this action. Refresh before retrying.');await record(id,action,`Status changed to ${action}${synced?' (PagerDuty synced)':' (local)'}`,user.email,q);});return Response.json({synced,status:action});}catch(e){return errorResponse(e);}}
