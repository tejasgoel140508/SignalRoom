import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifySignature,eventSchema,syncStatus} from '../src/lib/pagerduty';
import {parseBrief,localBrief,summarize,redact} from '../src/lib/triage';
import {mockIncident} from '../src/lib/mock';
import type {Incident} from '../src/lib/types';
import {sameOrigin,authorize,sessionValue} from '../src/lib/http';
const folder=mkdtempSync(join(tmpdir(),'signalroom-test-'));
process.env.DATABASE_URL=`file:${join(folder,'test.db')}`;
delete process.env.LLM_API_KEY;
const modules=Promise.all([import('../src/lib/db'),import('../src/lib/incidents')]);
after(async()=>{const [db]=await modules;await db.closeDb();rmSync(folder,{recursive:true,force:true});});
test('raw HMAC signatures: exact bytes, rotation, invalid and missing signatures',()=>{
 const raw=Buffer.from('{"message":"déploiement"}');const signature=createHmac('sha256','secret').update(raw).digest('hex');
 assert.equal(verifySignature(raw,`v1=${signature}`,'secret'),true);
 assert.equal(verifySignature(raw,`v1=${'0'.repeat(64)}, v1=${signature}`,'secret'),true);
 assert.equal(verifySignature(Buffer.concat([raw,Buffer.from(' ')]),`v1=${signature}`,'secret'),false);
 for(const header of [null,'v1=nope',`v2=${signature}`])assert.equal(verifySignature(raw,header,'secret'),false);
 assert.equal(verifySignature(raw,`v1=${signature}`,''),false);
});
test('same-origin checks respect browser Host and reject foreign origins; auth protects data',async()=>{
 assert.doesNotThrow(()=>sameOrigin(new Request('http://localhost:3000/api/simulate',{headers:{host:'127.0.0.1:3000',origin:'http://127.0.0.1:3000'}})));
 assert.throws(()=>sameOrigin(new Request('http://localhost:3000/api/simulate',{headers:{host:'127.0.0.1:3000',origin:'https://attacker.example'}})));
 process.env.DASHBOARD_TOKEN='test-long-token';
 try{await assert.rejects(authorize(new Request('http://localhost/api/incidents')));await assert.doesNotReject(()=>authorize(new Request('http://localhost/api/incidents',{headers:{authorization:'Bearer test-long-token'}})));}finally{delete process.env.DASHBOARD_TOKEN;}
});
test('validates webhook data and refuses unsupported events',()=>{
 assert.equal(eventSchema.safeParse(mockIncident()).success,true);
 const event=mockIncident();event.event.data.urgency='critical';assert.equal(eventSchema.safeParse(event).success,false);
 event.event.event_type='incident.deleted';assert.equal(eventSchema.safeParse(event).success,false);
});
test('durable ingestion, deduplication, concurrent jobs, reanalysis, and status ordering',async()=>{
 const [db,app]=await modules;const event=mockIncident();event.event.data.created_at='2026-01-01T00:00:00Z';event.event.occurred_at='2026-01-01T00:00:01Z';
 const result=await app.ingest(event,true);assert.equal(result.duplicate,false);
 assert.equal((await app.ingest(event,true)).duplicate,true);
 assert.equal((await db.query('SELECT * FROM webhook_events')).length,1);
 assert.equal((await db.query('SELECT * FROM triage_jobs')).length,1);
 await Promise.all([app.runJobs(),app.runJobs()]);
 let [incident]=await app.listIncidents();assert.equal(incident.triage_source,'local');assert.equal(incident.job_state,'done');assert.ok(parseBrief(incident.brief!).recommended_actions.length);
 const resolved=structuredClone(event);resolved.event.id=randomUUID();resolved.event.event_type='incident.resolved';resolved.event.occurred_at='2026-01-01T00:05:00Z';await app.ingest(resolved);
 const stale=structuredClone(event);stale.event.id=randomUUID();stale.event.event_type='incident.acknowledged';stale.event.occurred_at='2026-01-01T00:02:00Z';await app.ingest(stale);
 [incident]=await app.listIncidents();assert.equal(incident.status,'resolved');assert.equal((await db.query('SELECT * FROM webhook_events')).length,3);
 await app.regenerate(incident.id);await app.regenerate(incident.id);assert.equal((await db.query("SELECT * FROM triage_jobs WHERE state='pending'")).length,1);
 await app.runJobs();assert.equal((await app.listIncidents())[0].job_state,'done');
});
test('strict triage JSON parsing rejects fences, missing fields and extra keys',()=>{
 const i={service:'checkout',title:'Database failure',urgency:'high',details:'{}'} as Incident;const brief=localBrief(i);
 assert.deepEqual(parseBrief(JSON.stringify(brief)),brief);
 for(const text of ['```json\n{}\n```','{}','not json',JSON.stringify({...brief,extra:true})])assert.throws(()=>parseBrief(text));
 assert.deepEqual(redact({api_key:'secret',nested:{message:'Bearer abc.def'}}),{api_key:'[REDACTED]',nested:{message:'Bearer [REDACTED]'}});
});
test('LLM failure and invalid output return local fallback; valid JSON is accepted',async()=>{
 const original=global.fetch;process.env.LLM_API_KEY='test';const i={service:'checkout',title:'Failure',urgency:'high',details:'{}'} as Incident;
 try{
  global.fetch=async()=>new Response('error',{status:429});assert.equal((await summarize(i)).source,'fallback');
  global.fetch=async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'not JSON'}]}}]});assert.equal((await summarize(i)).source,'fallback');
  global.fetch=async()=>{throw new DOMException('Timed out','TimeoutError');};assert.equal((await summarize(i)).source,'fallback');
  global.fetch=async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(localBrief(i))}]}}]});assert.equal((await summarize(i)).source,'gemini');
 }finally{global.fetch=original;delete process.env.LLM_API_KEY;}
});
test('simulations never mutate PagerDuty; upstream errors are surfaced',async()=>{
 const original=global.fetch;process.env.PAGERDUTY_API_KEY='test';process.env.PAGERDUTY_FROM_EMAIL='oncall@example.com';let calls=0;
 try{global.fetch=async()=>{calls++;return new Response('{}',{status:403});};assert.equal(await syncStatus('SIM-test','resolved',true),false);assert.equal(calls,0);await assert.rejects(syncStatus('P123','resolved',false),/403/);}finally{global.fetch=original;delete process.env.PAGERDUTY_API_KEY;delete process.env.PAGERDUTY_FROM_EMAIL;}
});
