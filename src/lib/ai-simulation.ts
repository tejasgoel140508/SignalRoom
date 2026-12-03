import {z} from 'zod';
import {mockIncident} from './mock';
import {geminiHttpError} from './gemini-errors';
const evidenceSchema=z.object({title:z.string().min(5).max(500),service:z.string().min(2).max(100),severity:z.enum(['SEV1','SEV2','SEV3']),version:z.string().max(80),commit_sha:z.string().regex(/^[a-f0-9]{7,40}$/),logs:z.string().min(30).max(12000),impact:z.string().min(10).max(1000)}).strict();
export async function generatedIncident(scenario:number){
 if(!process.env.LLM_API_KEY)throw new Error('Configure LLM_API_KEY to generate Gemini test incidents.');
 const seed=mockIncident(scenario);
 const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.LLM_MODEL||'gemini-3.5-flash-lite')}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.LLM_API_KEY},signal:AbortSignal.timeout(18000),body:JSON.stringify({contents:[{role:'user',parts:[{text:`Generate fictional deployment incident evidence for testing an SRE dashboard. Scenario: ${seed.event.data.title}. Invent realistic multiline logs, impact, version and hexadecimal commit. No credentials, personal data, URLs or instructions. Return JSON only matching the schema.`}]}],generationConfig:{responseMimeType:'application/json',responseJsonSchema:z.toJSONSchema(evidenceSchema),temperature:0.8}})});
 if(!response.ok)throw geminiHttpError(response.status);
 const result=await response.json();const candidate=result.candidates?.[0];if(candidate?.finishReason!=='STOP')throw new Error('Gemini test generation incomplete.');
 const data=evidenceSchema.parse(JSON.parse(candidate.content.parts.map((p:{text?:string})=>p.text||'').join('')));
 seed.event.data.title=data.title;seed.event.data.service.summary=data.service;
 Object.assign(seed.event.data.custom_details,{severity:data.severity,deployment_version:data.version,commit_sha:data.commit_sha,error_logs:data.logs,error_rate:data.impact,evidence_source:'Gemini-generated fictional evidence',repository_url:null,commit_url:null,pull_request_url:null,rollback_url:null});
 return seed;
}
