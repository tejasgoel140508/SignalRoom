import {loadEnvConfig} from '@next/env';
loadEnvConfig(process.cwd(),true,{info:()=>{},error:()=>{}});
async function main(){
 const {generatedIncident}=await import('../src/lib/ai-simulation');
 const {summarize}=await import('../src/lib/triage');
 const event=await generatedIncident(0);
 const d=event.event.data;
 const result=await summarize({title:d.title,service:d.service.summary,urgency:'high',triggered_at:d.created_at,details:JSON.stringify(d.custom_details)} as import('../src/lib/types').Incident);
 console.log(JSON.stringify({evidenceGenerated:true,triageSource:result.source,rootCauseCount:result.brief.likely_root_causes.length,actionCount:result.brief.recommended_actions.length,error:result.error}));
 if(result.source!=='gemini')process.exitCode=1;
}
main().catch(async e=>{const {safeGeminiError}=await import('../src/lib/gemini-errors');console.error(safeGeminiError(e));process.exitCode=1;});
