import {randomUUID} from 'node:crypto';
import {query,type Query} from './db';
export async function record(id:string,kind:string,description:string,actor='system',q:Query=query){await q('INSERT INTO incident_activity(id,incident_id,kind,description,actor,occurred_at) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),id,kind,description,actor,new Date().toISOString()]);}
export async function timeline(id:string){return query<{kind:string;description:string;actor:string;occurred_at:string}>("SELECT kind,description,actor,occurred_at FROM incident_activity WHERE incident_id=$1 UNION ALL SELECT event_type AS kind,event_type AS description,'PagerDuty webhook' AS actor,occurred_at FROM webhook_events WHERE incident_id=$1 ORDER BY occurred_at ASC",[id]);}
