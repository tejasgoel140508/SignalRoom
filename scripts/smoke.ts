import {spawn} from 'node:child_process';
import {createHmac,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {mockIncident} from '../src/lib/mock';

async function main(){
 const folder=mkdtempSync(join(tmpdir(),'signalroom-smoke-'));
 const secret=randomUUID(),token=randomUUID(),port='3107';let log='';
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',port],{cwd:process.cwd(),windowsHide:true,env:{...process.env,NODE_ENV:'production',PORT:port,DATABASE_URL:`file:${join(folder,'smoke.db')}`,PAGERDUTY_WEBHOOK_SECRET:secret,DASHBOARD_TOKEN:token,ENABLE_SIMULATION:'true',LLM_API_KEY:'',PAGERDUTY_API_KEY:''},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',d=>{log+=d;});child.stderr.on('data',d=>{log+=d;});
 const url=`http://127.0.0.1:${port}`;const headers={'Authorization':`Bearer ${token}`,'Content-Type':'application/json'};
 try{
  let up=false;for(let n=0;n<60;n++){try{up=(await fetch(url)).ok;if(up)break;}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(up,'Production server failed to start');
  assert.equal((await fetch(`${url}/api/incidents`)).status,401);
  assert.equal((await fetch(`${url}/api/simulate`,{method:'POST',headers:{...headers,Origin:'https://attacker.example'}})).status,403);
  const simulation=await fetch(`${url}/api/simulate`,{method:'POST',headers});assert.equal(simulation.status,201);const {id}=await simulation.json();
  let incident;for(let n=0;n<30;n++){const data=await (await fetch(`${url}/api/incidents`,{headers})).json();incident=data.incidents.find((i:{id:string})=>i.id===id);if(incident?.brief)break;await new Promise(r=>setTimeout(r,100));}
  assert.equal(incident?.triage_source,'local');assert.equal(incident?.simulated,1);assert.ok(JSON.parse(incident.brief).likely_root_causes.length>=2);
  for(const action of ['acknowledged','resolved','regenerate']){const response=await fetch(`${url}/api/incidents/${id}`,{method:'POST',headers,body:JSON.stringify({action})});assert.equal(response.status,200);}
  const history=await fetch(`${url}/api/incidents/${id}/history`,{headers});assert.equal(history.status,200);assert.ok((await history.json()).events.some((e:{kind:string})=>e.kind==='resolved'));
  const report=await fetch(`${url}/api/incidents/${id}/history?export=true`,{headers});assert.equal(report.status,200);assert.match(report.headers.get('content-disposition')||'',/attachment/);assert.match(await report.text(),/Post-incident report/);
  assert.equal((await fetch(`${url}/api/incidents/${id}/history`,{method:'POST',headers,body:JSON.stringify({channel:'slack'})})).status,409);
  assert.equal((await fetch(`${url}/api/incidents/${id}/history?export=true`)).status,401);
  const raw=JSON.stringify(mockIncident());const signature=createHmac('sha256',secret).update(raw).digest('hex');const signed={'Content-Type':'application/json','X-PagerDuty-Signature':`v1=${signature}`};
  assert.equal((await fetch(`${url}/api/webhooks/pagerduty`,{method:'POST',headers:signed,body:raw+' '})).status,401);
  const valid=await fetch(`${url}/api/webhooks/pagerduty`,{method:'POST',headers:signed,body:raw});assert.equal(valid.status,202);
  const duplicate=await fetch(`${url}/api/webhooks/pagerduty`,{method:'POST',headers:signed,body:raw});assert.equal((await duplicate.json()).duplicate,true);
  assert.equal((await fetch(`${url}/api/webhooks/pagerduty`,{method:'POST',body:'x'.repeat(262145)})).status,413);
  console.log('Production HTTP smoke passed: auth, CSRF, simulation, triage, quick actions, regeneration, signed webhook, duplicate and tamper checks, size limit.');
 }catch(e){console.error(log);throw e;}finally{child.kill();await new Promise<void>(resolve=>child.once('exit',()=>resolve()));rmSync(folder,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
