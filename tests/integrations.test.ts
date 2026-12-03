import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('real account cookies, notification delivery audit and failure handling',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'signalroom-integrations-'));
 process.env.DATABASE_URL=`file:${join(dir,'test.db')}`;
 process.env.SUPABASE_URL='https://auth.example';process.env.SUPABASE_ANON_KEY='test';process.env.AUTH_ALLOWED_EMAILS='responder@example.com';process.env.DASHBOARD_TOKEN='test-automation';
 const original=globalThis.fetch;
 const db=await import('../src/lib/db');
 try{
  const session=await import('../src/app/api/session/route');
  let called='';globalThis.fetch=async(input)=>{called=String(input);return Response.json({access_token:'verified-access',expires_in:3600});};
  const request=(signup:boolean)=>new Request('http://localhost/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'responder@example.com',password:'long-test-password',signup})});
  const login=await session.POST(request(false));assert.equal(login.status,200);assert.match(login.headers.get('set-cookie')||'',/signalroom_access=verified-access; HttpOnly; SameSite=Strict/);assert.match(called,/grant_type=password/);
  globalThis.fetch=async()=>Response.json({user:{id:'new-account'}});
  const signup=await session.POST(request(true));assert.equal((await signup.json()).confirmation,true);assert.equal(signup.headers.get('set-cookie'),null);
  const logout=await session.DELETE(new Request('http://localhost/api/session',{method:'DELETE'}));assert.match(logout.headers.get('set-cookie')||'',/Max-Age=0/);
  const {ingest}=await import('../src/lib/incidents');const {mockIncident}=await import('../src/lib/mock');const {eventSchema}=await import('../src/lib/pagerduty');
  const raw=mockIncident();await ingest(eventSchema.parse(raw),false);const id=raw.event.data.id;
  const history=await import('../src/app/api/incidents/[id]/history/route');
  const notify=(channel:string)=>history.POST(new Request('http://localhost/api/history',{method:'POST',headers:{Authorization:'Bearer test-automation','Content-Type':'application/json'},body:JSON.stringify({channel})}),{params:Promise.resolve({id})});
  process.env.SLACK_WEBHOOK_URL='https://hooks.slack.com/services/test';process.env.PAGERDUTY_ROUTING_KEY='test-routing';
  let sent:Record<string,unknown>={};globalThis.fetch=async(_,init)=>{sent=JSON.parse(String(init?.body));return new Response('ok');};
  assert.equal((await notify('slack')).status,200);assert.ok(sent.blocks);
  assert.equal((await notify('pagerduty')).status,200);assert.equal(sent.dedup_key,`signalroom:${id}`);assert.equal(sent.event_action,'trigger');
  globalThis.fetch=async()=>new Response('rejected',{status:429});assert.equal((await notify('slack')).status,502);
  const events=await db.query<{kind:string}>('SELECT kind FROM incident_activity WHERE incident_id=$1',[id]);assert.equal(events.filter(e=>e.kind==='notification.accepted').length,2);assert.ok(events.some(e=>e.kind==='notification.failed'));
 }finally{globalThis.fetch=original;await db.closeDb();rmSync(dir,{recursive:true,force:true});}
});
