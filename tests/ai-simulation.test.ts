import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generatedIncident} from '../src/lib/ai-simulation';
test('AI simulation requires credentials and validates generated evidence',async()=>{
 const original=global.fetch;const key=process.env.LLM_API_KEY;delete process.env.LLM_API_KEY;
 try{await assert.rejects(generatedIncident(0),/LLM_API_KEY/);process.env.LLM_API_KEY='test';
 global.fetch=async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({title:'Generated deployment failure',service:'payments',severity:'SEV1',version:'v3',commit_sha:'abcdef1',logs:'Connection refused on payment database after deploying the new application.',impact:'Payment requests are failing.'})}]}}]});
 const event=await generatedIncident(0);assert.equal(event.event.data.service.summary,'payments');assert.equal(event.event.data.custom_details.error_logs.startsWith('Connection refused'),true);
 global.fetch=async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'{}'}]}}]});await assert.rejects(generatedIncident(0));
 }finally{global.fetch=original;if(key)process.env.LLM_API_KEY=key;else delete process.env.LLM_API_KEY;}
});
