import { z } from 'zod';
export const briefSchema = z.object({
  plain_english_summary: z.string().min(1).max(2000),
  severity_assessment: z.string().min(1).max(2000),
  deployment_correlation: z.object({assessment:z.enum(['likely','unlikely','unknown']), explanation:z.string().min(1).max(2000)}).strict(),
  likely_root_causes: z.array(z.object({hypothesis:z.string().min(1).max(1000), evidence:z.string().min(1).max(2000)}).strict()).min(2).max(3),
  recommended_actions:z.array(z.object({step:z.string().min(1).max(1000),command:z.string().max(2000).nullable()}).strict()).min(1).max(8)
}).strict();
export type Brief = z.infer<typeof briefSchema>;
export type Incident = { id:string; title:string; status:'triggered'|'acknowledged'|'resolved'; urgency:'high'|'low'; service:string; triggered_at:string; updated_at:string; assigned_user:string; url:string; details:string; raw_payload:string; simulated:number; brief:string|null; triage_source:string|null; triage_error:string|null; latest_job:string|null; job_state?:string };
