import {record} from '@/lib/timeline';
import {authorize,sameOrigin,body,errorResponse,HttpError} from '@/lib/http';
import {transaction} from '@/lib/db';
import {z} from 'zod';
import type {Incident} from '@/lib/types';
const schema=z.object({action:z.enum(['assign','escalate']),assignee:z.string().max(200).optional()});
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){try{const user=await authorize(req);sameOrigin(req);const input=schema.parse(JSON.parse((await body(req)).toString()));const {id}=await params;await transaction(async q=>{const [i]=await q<Incident>('SELECT * FROM incidents WHERE id=$1',[id]);if(!i)throw new HttpError(404,'Incident not found');if(input.action==='assign'){if(!input.assignee?.trim())throw new HttpError(400,'Enter an assignee');await q('UPDATE incidents SET assigned_user=$1 WHERE id=$2',[input.assignee.trim(),id]);}else{const details=JSON.parse(i.details);details.escalation_requested_at=new Date().toISOString();await q('UPDATE incidents SET details=$1 WHERE id=$2',[JSON.stringify(details),id]);}await record(id,input.action,input.action==='assign'?`Assigned to ${input.assignee}`:'Escalation flagged',user.email,q);});return Response.json({message:input.action==='assign'?'Assignment saved locally.':'Escalation flagged locally; contact the responder through PagerDuty.'});}catch(e){return errorResponse(e);}}
