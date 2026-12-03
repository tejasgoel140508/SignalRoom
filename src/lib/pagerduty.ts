import {createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
export function verifySignature(raw:Buffer, header:string|null, secret:string):boolean {
  if(!secret || !header) return false;
  const expected=createHmac('sha256',secret).update(raw).digest();
  return header.split(',').some(part=>{const match=/^v1=([a-f\d]{64})$/i.exec(part.trim());return !!match && timingSafeEqual(expected,Buffer.from(match[1],'hex'));});
}
const timestamp=z.string().datetime({offset:true});
export const eventSchema=z.object({event:z.object({
  id:z.string().min(1).max(200),event_type:z.enum(['incident.triggered','incident.acknowledged','incident.resolved']),occurred_at:timestamp,
  data:z.object({id:z.string().min(1).max(200),title:z.string().min(1).max(4000),urgency:z.enum(['high','low']).default('high'),created_at:timestamp.optional(),
    html_url:z.string().optional(),service:z.object({summary:z.string().optional(),name:z.string().optional()}).passthrough(),
    assignees:z.array(z.object({summary:z.string().optional()} ).passthrough()).optional(),
    assignments:z.array(z.object({assignee:z.object({summary:z.string().optional()}).passthrough()}).passthrough()).optional(),
    custom_details:z.unknown().optional(),body:z.unknown().optional()
  }).passthrough()
}).passthrough()}).passthrough();
export type Webhook=z.infer<typeof eventSchema>;
export function safeUrl(url:string|undefined){try{const u=new URL(url||'');return u.protocol==='https:' && (u.hostname==='pagerduty.com'||u.hostname.endsWith('.pagerduty.com')) ? u.href : '';}catch{return '';}}
export async function syncStatus(id:string,status:'acknowledged'|'resolved',simulated:boolean){
  if(simulated || !process.env.PAGERDUTY_API_KEY) return false;
  if(!process.env.PAGERDUTY_FROM_EMAIL) throw new Error('Set PAGERDUTY_FROM_EMAIL before syncing actions');
  const response=await fetch(`https://api.pagerduty.com/incidents/${encodeURIComponent(id)}`,{method:'PUT',headers:{'Authorization':`Token token=${process.env.PAGERDUTY_API_KEY}`,'Accept':'application/vnd.pagerduty+json;version=2','Content-Type':'application/json','From':process.env.PAGERDUTY_FROM_EMAIL},body:JSON.stringify({incident:{type:'incident_reference',status}}),signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error(`PagerDuty update failed (${response.status}); local status was not changed`);
  return true;
}
