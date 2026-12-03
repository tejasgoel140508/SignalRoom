import {randomUUID} from 'node:crypto';
import {query,transaction,type Query} from './db';
import {eventSchema,safeUrl} from './pagerduty';
import type {Incident} from './types';
import {summarize} from './triage';
async function enqueue(q:Query,id:string){const job=randomUUID();const now=new Date().toISOString();await q("INSERT INTO triage_jobs(id,incident_id,created_at,lease_until,state) VALUES($1,$2,$3,$3,'pending')",[job,id,now]);await q('UPDATE incidents SET latest_job=$1 WHERE id=$2',[job,id]);return job;}
export async function ingest(input:unknown,simulated=false){
 const payload=eventSchema.parse(input);const e=payload.event,d=e.data;const when=new Date(e.occurred_at).toISOString();const raw=JSON.stringify(input);
 return transaction(async q=>{
  // Insert incident first so the event FK is valid. Conflict-safe on concurrent deliveries.
  const inserted=await q<{id:string}>('INSERT INTO incidents(id,title,status,urgency,service,triggered_at,updated_at,assigned_user,url,details,raw_payload,simulated) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(id) DO NOTHING RETURNING id',[d.id,d.title,e.event_type.split('.')[1],d.urgency,d.service.summary||d.service.name||'Unknown service',new Date(d.created_at||e.occurred_at).toISOString(),when,d.assignees?.map(a=>a.summary).filter(Boolean).join(', ')||d.assignments?.map(a=>a.assignee.summary).filter(Boolean).join(', ')||'Unassigned',safeUrl(d.html_url),JSON.stringify(d.custom_details??d.body??{}),raw,simulated?1:0]);
  const saved=await q<{id:string}>('INSERT INTO webhook_events(id,incident_id,event_type,occurred_at,received_at,raw_payload) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING RETURNING id',[e.id,d.id,e.event_type,when,new Date().toISOString(),raw]);
  if(!saved.length) return {id:d.id,duplicate:true};
  // Strict timestamp ordering avoids delayed events reverting newer state.
  const assigned=d.assignees?.map(a=>a.summary).filter(Boolean).join(', ')||d.assignments?.map(a=>a.assignee.summary).filter(Boolean).join(', ');
  await q('UPDATE incidents SET status=$1,updated_at=$2,title=$3,urgency=$4,raw_payload=$5,service=$7,assigned_user=COALESCE($8,assigned_user),details=COALESCE($9,details),url=COALESCE($10,url) WHERE id=$6 AND updated_at < $2',[e.event_type.split('.')[1],when,d.title,d.urgency,raw,d.id,d.service.summary||d.service.name||'Unknown service',assigned||null,d.custom_details!==undefined||d.body!==undefined?JSON.stringify(d.custom_details??d.body):null,safeUrl(d.html_url)||null]);
  if(inserted.length) await enqueue(q,d.id);
  return {id:d.id,duplicate:false};
 });
}
export async function regenerate(id:string){return transaction(async q=>{const rows=await q<Incident>('SELECT * FROM incidents WHERE id=$1',[id]);if(!rows.length) return false;const jobs=await q("SELECT id FROM triage_jobs WHERE incident_id=$1 AND state != 'done'",[id]);if(!jobs.length) await enqueue(q,id);return true;});}
export async function runJobs(limit=3){
 for(let n=0;n<limit;n++){
  const token=randomUUID(); const now=new Date().toISOString();const until=new Date(Date.now()+60000).toISOString();
  const jobs=await query<{id:string;incident_id:string}>("UPDATE triage_jobs SET state='running',lease_until=$1,lease_token=$2 WHERE id=(SELECT id FROM triage_jobs WHERE state='pending' OR (state='running' AND lease_until < $3) ORDER BY created_at LIMIT 1) AND (state='pending' OR (state='running' AND lease_until < $3)) RETURNING id,incident_id",[until,token,now]);
  if(!jobs.length) return;
  const job=jobs[0];const [incident]=await query<Incident>('SELECT * FROM incidents WHERE id=$1',[job.incident_id]);
  const result=await summarize(incident);
  await transaction(async q=>{const done=await q("UPDATE triage_jobs SET state='done' WHERE id=$1 AND lease_token=$2 RETURNING id",[job.id,token]);if(done.length) await q('UPDATE incidents SET brief=$1,triage_source=$2,triage_error=$3 WHERE id=$4 AND latest_job=$5',[JSON.stringify(result.brief),result.source,result.error,incident.id,job.id]);});
 }
}
export async function listIncidents(){return query<Incident>('SELECT i.*,j.state AS job_state FROM incidents i LEFT JOIN triage_jobs j ON i.latest_job=j.id ORDER BY i.triggered_at DESC LIMIT 200');}
