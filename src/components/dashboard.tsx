'use client';

import {useCallback,useEffect,useState} from 'react';

import {Activity,Radio,Layers,ArrowUpRight,Plus,Search,SlidersHorizontal,RefreshCw,Check,CheckCheck,Clock,Code2,Copy,TriangleAlert,ShieldCheck,GitBranch,Terminal,ChevronDown, Zap, X} from 'lucide-react';

import ResponseTools, {severityOf} from './response-tools';

import AccountForm from './account-form';
import IncidentHistory from './incident-history';
import type {Brief,Incident} from '@/lib/types';

function elapsed(date:string){const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(date))/60000));return minutes<1?'Just now':minutes<60?`${minutes}m ago`:minutes<1440?`${Math.floor(minutes/60)}h ${minutes%60}m ago`:`${Math.floor(minutes/1440)}d ago`;}

async function request(path:string,options?:RequestInit){const response=await fetch(path,{...options,headers:{'Content-Type':'application/json',...options?.headers}});const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error||'Request failed'),{status:response.status});return data;}

export default function Dashboard(){

 const [incidents,setIncidents]=useState<Incident[]>([]),[selected,setSelected]=useState(''),[status,setStatus]=useState('all'),[urgency,setUrgency]=useState('all'),[service,setService]=useState('all'),[assignee,setAssignee]=useState('all'),[deployment,setDeployment]=useState('all'),[timeRange,setTimeRange]=useState('all'),[search,setSearch]=useState('');

 const [severity,setSeverity]=useState('all');
 const [aiSimulation,setAiSimulation]=useState(true);

 const [saved,setSaved]=useState<Record<string,string>[]>([]);

 useEffect(()=>{try{setSaved(JSON.parse(localStorage.getItem('signalroom-filters')||'[]'));}catch{}},[]);

 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(''),[auth,setAuth]=useState(false),[token,setToken]=useState(''),[sync,setSync]=useState(false),[simulation,setSimulation]=useState(true),[modal,setModal]=useState(false),[lastRefresh,setLastRefresh]=useState('');

 const load=useCallback(async()=>{try{const data=await request('/api/incidents');setIncidents(data.incidents);setSync(data.syncEnabled);setSimulation(data.simulationEnabled);setAuth(false);setLastRefresh(new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}));}catch(e){if((e as {status?:number}).status===401)setAuth(true);else setError((e as Error).message);}finally{setLoading(false);}},[]);

 useEffect(()=>{void load();const interval=setInterval(()=>{if(!document.hidden)void load();},5000);return()=>clearInterval(interval);},[load]);

 useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),6000);return()=>clearTimeout(timer);},[notice]);

 function detailsOf(i:Incident){try{return JSON.parse(i.details) as Record<string,unknown>;}catch{return {};}}
 const now=Date.now();
 const filtered=incidents.filter(i=>{const d=detailsOf(i);const deployed=typeof d.deployment_version==='string'&&d.deployment_version.length>0;const age=now-Date.parse(i.triggered_at);return (severity==='all'||severityOf(i)===severity)&&(status==='all'||i.status===status)&&(urgency==='all'||i.urgency===urgency)&&(service==='all'||i.service===service)&&(assignee==='all'||(assignee==='assigned'?i.assigned_user!=='Unassigned':i.assigned_user===assignee))&&(deployment==='all'||(deployment==='present'&&deployed))&&(timeRange==='all'||(timeRange==='24h'&&age<=86400000)||(timeRange==='7d'&&age<=604800000))&&`${i.id} ${i.title} ${i.service} ${i.assigned_user} ${String(d.deployment_version||'')}`.toLowerCase().includes(search.toLowerCase());});

 const active=filtered.find(i=>i.id===selected)||filtered[0];

 async function action(kind:string){if(!active)return;setBusy(kind);try{const result=await request(`/api/incidents/${encodeURIComponent(active.id)}`,{method:'POST',body:JSON.stringify({action:kind})});setNotice(kind==='regenerate'?'Triage queued. Your brief will update automatically.':result.synced?'Status synced to PagerDuty.':'Status updated locally.');await load();}catch(e){setError((e as Error).message);}finally{setBusy('');}}

 async function simulate(batch=false){setBusy('simulate');try{const result=await request(`/api/simulate?batch=${batch}&ai=${aiSimulation}`,{method:'POST'});setStatus('all');setSeverity('all');setUrgency('all');setService('all');setAssignee('all');setDeployment('all');setTimeRange('all');setSearch('');setSelected(result.id);setModal(false);setNotice('Deployment alert ingested. Preparing your triage brief.');await load();}catch(e){setError((e as Error).message);}finally{setBusy('');}}

 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.ctrlKey||e.metaKey||e.altKey||modal||auth||(e.target instanceof HTMLElement&&(e.target.isContentEditable||['INPUT','SELECT','TEXTAREA','BUTTON'].includes(e.target.tagName))))return;if(e.key==='j'||e.key==='k'){e.preventDefault();const index=filtered.findIndex(i=>i.id===active?.id);setSelected(filtered[Math.max(0,Math.min(filtered.length-1,index+(e.key==='j'?1:-1)))]?.id||'');}if(e.key==='a'&&active?.status==='triggered'&&!busy){e.preventDefault();void action('acknowledged');}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);});

 const counts={triggered:incidents.filter(i=>i.status==='triggered').length,acknowledged:incidents.filter(i=>i.status==='acknowledged').length,resolved:incidents.filter(i=>i.status==='resolved').length};

 if(auth)return <AccountForm/>;
 return <div className="app-shell">

  <aside className="sidebar"><div className="brand"><span className="brand-icon"><Activity size={23}/></span>signalroom<span className="brand-dot">.</span></div><div className="workspace"><span className="workspace-avatar">S</span><div>Engineering<span>On-call workspace</span></div><ChevronDown size={16}/></div><div className="nav-caption">WORKSPACE</div><button className="nav-item selected" onClick={()=>{setStatus('all');setUrgency('all');setService('all');setSearch('');}}><Radio size={18}/>Incident inbox<span className="nav-count">{counts.triggered+counts.acknowledged}</span></button><div className="sidebar-note"><Layers size={17}/><span>Deployment-aware triage<br/><small>From alert to understanding.</small></span></div><div className="sidebar-bottom"><div className="connection"><span/>Workspace online</div><p>Built for the moments<br/>that matter.</p><div className="profile"><span className="avatar">OC</span><div>On-call engineer<small>Incident responder</small></div></div></div></aside>

  <main className="main"><header className="topbar"><button className="secondary" onClick={async()=>{await fetch('/api/session',{method:'DELETE'});location.assign('/login');}}>Sign out</button><span>Workspace <span className="slash">/</span> <strong>Incident inbox</strong></span><div><span className="live-dot"/> Live updates <span className="divider"/> <span className="avatar small">OC</span></div></header>

   <section className="page-heading"><div><div className="eyebrow">ON-CALL, IN CONTROL</div><h1>Incident inbox</h1><p>Cut through the noise. Get to the cause.</p></div><button className="primary" onClick={()=>setModal(true)} disabled={!simulation||!!busy}><Plus size={17}/>Simulate incident</button></section>

   <section className="stats" aria-label="Incident counts"><button className="stat" onClick={()=>setStatus('triggered')}><div><span className="stat-symbol red"><Radio size={19}/></span>Triggered</div><strong>{counts.triggered.toString().padStart(2,'0')}</strong><span>Needs your attention</span></button><button className="stat" onClick={()=>setStatus('acknowledged')}><div><span className="stat-symbol amber"><Clock size={19}/></span>Acknowledged</div><strong>{counts.acknowledged.toString().padStart(2,'0')}</strong><span>Investigation in progress</span></button><button className="stat" onClick={()=>setStatus('resolved')}><div><span className="stat-symbol green"><CheckCheck size={19}/></span>Resolved</div><strong>{counts.resolved.toString().padStart(2,'0')}</strong><span>Back to healthy</span></button><div className="stat triage-stat"><div><Zap size={18}/>A little clarity. A lot faster.</div><p>Your incident context,<br/><strong>already connected.</strong></p><span>AI-assisted triage Â· Human-led decisions</span></div></section>

   {error&&<div className="banner error" role="alert"><TriangleAlert size={18}/>{error}<button aria-label="Dismiss error" onClick={()=>setError('')}><X size={16}/></button></div>}{notice&&<div className="banner success" role="status"><Check size={17}/>{notice}</div>}

   <div className="filters response-filters"><label><input type="checkbox" checked={aiSimulation} onChange={e=>setAiSimulation(e.target.checked)}/> Gemini test evidence</label><label>Severity <select value={severity} onChange={e=>setSeverity(e.target.value)}><option value="all">All severities</option>{['SEV1','SEV2','SEV3'].map(v=><option key={v}>{v}</option>)}</select></label><button className="secondary" onClick={()=>{const name=prompt('Name this filter');if(!name?.trim())return;const next=[...saved.filter(f=>f.name!==name),{name,status,urgency,service,assignee,deployment,timeRange,search,severity}];setSaved(next);localStorage.setItem('signalroom-filters',JSON.stringify(next));}}>Save filter</button><select aria-label="Saved filters" value="" onChange={e=>{const f=saved.find(f=>f.name===e.target.value);if(f){setStatus(f.status);setUrgency(f.urgency);setService(f.service);setAssignee(f.assignee||'all');setDeployment(f.deployment||'all');setTimeRange(f.timeRange||'all');setSearch(f.search);setSeverity(f.severity);}}}><option value="">Saved filters</option>{saved.map(f=><option key={f.name}>{f.name}</option>)}</select><button className="secondary" onClick={()=>{setStatus('triggered');setAssignee('assigned');setUrgency('all');setService('all');setDeployment('all');setTimeRange('all');setSearch('');}}>My active incidents</button><button className="secondary" onClick={()=>{setStatus('all');setAssignee('all');setDeployment('present');setTimeRange('24h');setSearch('');}}>Recent deployment failures</button><button className="secondary" disabled={!!busy||!simulation} onClick={()=>void simulate(true)}>Add 10 test incidents</button><span>j / k: navigate · a: acknowledge</span></div><section className="inbox"><div className="filterbar"><div className="tabs" aria-label="Filter by status">{[['all','All incidents'],['triggered','Triggered'],['acknowledged','Acknowledged'],['resolved','Resolved']].map(([value,label])=><button key={value} className={status===value?'active':''} onClick={()=>setStatus(value)}>{label}{value==='all'&&<span>{incidents.length}</span>}</button>)}</div><button className="refresh" onClick={()=>void load()} aria-label="Refresh incidents"><RefreshCw size={16}/><span>{lastRefresh||'Connecting'}</span></button></div>

    <div className="filters"><div className="search"><Search size={17}/><input aria-label="Search incidents" placeholder="Search incidents, services, IDsâ€¦" value={search} onChange={e=>setSearch(e.target.value)}/></div><label className="select-label"><SlidersHorizontal size={15}/><select aria-label="Filter urgency" value={urgency} onChange={e=>setUrgency(e.target.value)}><option value="all">All urgencies</option><option value="high">High urgency</option><option value="low">Low urgency</option></select></label><label className="select-label"><Layers size={15}/><select aria-label="Filter service" value={service} onChange={e=>setService(e.target.value)}><option value="all">All services</option>{[...new Set(incidents.map(i=>i.service))].map(s=><option key={s}>{s}</option>)}</select></label></div>

    <div className="split"><section className="incident-list" aria-label="Incident feed"><div className="list-heading">{filtered.length} INCIDENT{filtered.length!==1?'S':''}<span>NEWEST FIRST</span></div>{loading?<div className="empty compact">Connecting to your workspaceâ€¦</div>:filtered.length===0?<div className="empty compact"><ShieldCheck size={32}/><h3>{incidents.length?'No matching incidents':'A quiet inbox. A good sign.'}</h3><p>{incidents.length?'Try adjusting your filters.':'Simulate a deployment alert to explore the complete triage flow.'}</p>{!incidents.length&&simulation&&<button className="secondary" onClick={()=>setModal(true)}>Try a simulated incident</button>}</div>:filtered.map(i=><button key={i.id} onClick={()=>setSelected(i.id)} className={`incident-row ${active?.id===i.id?'current':''}`}><div className="row-meta"><span className={`status ${i.status}`}><span/>{i.status}</span><time>{elapsed(i.triggered_at)}</time></div><h3><span className="pill">{severityOf(i)}</span> {i.title}</h3><div className="row-service"><Layers size={13}/>{i.service}<span className={`urgency-mark ${i.urgency}`}>{i.urgency==='high'?'!!':'!'} {i.urgency}</span></div><div className="row-footer"><span>{i.id}</span>{i.simulated?<span className="demo-label">SIMULATED</span>:<span>PagerDuty</span>}</div></button>)}</section>

    {active?<Detail key={active.id} incident={active} busy={busy} action={action} sync={sync}/>:<section className="empty detail-empty"><span className="empty-orbit"><Activity size={40}/></span><div className="eyebrow">LESS NOISE. MORE SIGNAL.</div><h2>Your next incident,<br/>already in context.</h2><p>Select an incident to see the triage brief,<br/>deployment context, and next steps in one place.</p></section>}</div>

   </section><footer className="page-footer"><span><ShieldCheck size={14}/>Secrets stay on the server</span><span>Polling every 5 seconds Â· Latest 200 incidents</span></footer>

  </main>

  {modal&&<div className="modal-backdrop" onClick={()=>!busy&&setModal(false)}><section role="dialog" aria-modal="true" aria-labelledby="simulate-title" className="modal" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="Close simulation" onClick={()=>setModal(false)}><X size={20}/></button><span className="modal-icon"><Zap size={26}/></span><div className="eyebrow">A SAFE TEST DRIVE</div><h2 id="simulate-title">Meet your next deployment alert.</h2><p>Send a realistic checkout failure through ingestion, storage, and triage. Gemini mode needs LLM_API_KEY and generates fictional evidence before a separate triage call. Turn off Gemini test evidence for offline fixtures.</p><dl><dt>Service</dt><dd>checkout-api</dd><dt>Deployment</dt><dd>v2.14.0 Â· a8f2c91</dd><dt>Signal</dt><dd>Connection pool exhausted Â· 23% errors</dd></dl><div className="modal-note">{error && <p role="alert">{error}</p>}Simulated incidents are clearly labeled. Their status actions stay local.</div><button className="primary" disabled={!!busy} onClick={()=>void simulate()}><Zap size={16}/>{busy==='simulate'?'Sending alertâ€¦':'Send simulated incident'}</button></section></div>}

 </div>;

}

function Detail({incident:i,busy,action,sync}:{incident:Incident;busy:string;action:(kind:string)=>Promise<void>;sync:boolean}){

 const brief:Brief|null=i.brief?JSON.parse(i.brief):null;const [copied,setCopied]=useState('');const [copyError,setCopyError]=useState('');

 async function copy(text:string,id:string){try{await navigator.clipboard.writeText(text);setCopied(id);setTimeout(()=>setCopied(''),2000);}catch{setCopyError('Clipboard unavailable. Select and copy the text manually.');}}

 const pending=i.job_state==='pending'||i.job_state==='running';

 return <article className="detail"><div className="detail-topline"><span className="mono">{i.id}</span>{i.simulated?<span className="pill">Simulated incident</span>:i.url?<a href={i.url} target="_blank" rel="noreferrer">Open in PagerDuty <ArrowUpRight size={14}/></a>:null}</div><h2>{i.title}</h2><div className="detail-meta"><span className={`status ${i.status}`}><span/>{i.status}</span><span className={`priority ${i.urgency}`}><TriangleAlert size={13}/>{i.urgency} urgency</span><span><Layers size={14}/>{i.service}</span></div><div className="owner-line"><span className="avatar tiny">{i.assigned_user.slice(0,2).toUpperCase()}</span><span>{i.assigned_user}</span><span className="dot-divider">Â·</span><Clock size={13}/><time title={i.triggered_at}>{elapsed(i.triggered_at)}</time></div><div className="actions"><button className="secondary" disabled={!!busy||i.status!=='triggered'} onClick={()=>void action('acknowledged')}><Check size={15}/>{busy==='acknowledged'?'Updatingâ€¦':'Acknowledge'}</button><button className="resolve" disabled={!!busy||i.status==='resolved'} onClick={()=>void action('resolved')}><CheckCheck size={15}/>{busy==='resolved'?'Updatingâ€¦':'Resolve incident'}</button><span>{sync&&!i.simulated?'Syncs to PagerDuty':'Local status only'}</span></div>

 <ResponseTools incident={i}/><section className="brief"><div className="brief-heading"><span className="ai-icon"><Zap size={18}/></span><h3>AI triage brief</h3><span className="source-label">{i.triage_source==='gemini'?'GEMINI':pending?'ANALYZING':i.triage_source==='fallback'?'LOCAL FALLBACK':'LOCAL TRIAGE'}</span><button aria-label="Regenerate summary" title="Regenerate summary" disabled={!!busy||pending} onClick={()=>void action('regenerate')}><RefreshCw size={15} className={pending?'spin':''}/></button></div>{i.triage_error&&<p className="fallback" role="status">{i.triage_error}</p>}{!brief?<div className="analyzing"><Activity size={22}/><p>Connecting the incident contextâ€¦<small>The raw payload is available below while triage runs.</small></p></div>:<><p className="summary">{brief.plain_english_summary}</p><div className="correlation"><GitBranch size={17}/><div><strong>{brief.deployment_correlation.assessment==='likely'?'Possible deployment correlation':brief.deployment_correlation.assessment==='unlikely'?'Likely unrelated to deployment':'Deployment correlation unknown'}</strong><p>{brief.deployment_correlation.explanation}</p></div></div><div className="severity"><span>IMPACT ASSESSMENT</span><p>{brief.severity_assessment}</p></div></>}</section>

 {brief&&<><section className="detail-section"><div className="section-heading"><h3>Likely root causes</h3><span>Ranked hypotheses</span></div><div className="hypotheses">{brief.likely_root_causes.map((cause,index)=><div className="hypothesis" key={index}><span className="rank">{index+1}</span><div><h4>{cause.hypothesis}</h4><p>{cause.evidence}</p></div></div>)}</div></section><section className="detail-section"><div className="section-heading"><h3>Recommended actions</h3><button onClick={()=>void copy(brief.recommended_actions.map((a,n)=>`${n+1}. ${a.step}${a.command?'\n'+a.command:''}`).join('\n\n'),'all')}><Copy size={13}/>{copied==='all'?'Copied':'Copy checklist'}</button></div><p className="action-note">Verify context before running commands. Replace any placeholders.</p>{copyError&&<p role="status">{copyError}</p>}<ol className="checklist">{brief.recommended_actions.map((a,index)=><li key={index}><label><input type="checkbox"/><span>{a.step}</span></label>{a.command&&<div className="command"><div><span><Terminal size={13}/>SHELL</span><button aria-label={`Copy command ${index+1}`} onClick={()=>void copy(a.command!,String(index))}>{copied===String(index)?<Check size={14}/>:<Copy size={14}/>}</button></div><pre><code>{a.command}</code></pre></div>}</li>)}</ol></section></>}

 <IncidentHistory id={i.id} updated={i.updated_at} simulated={!!i.simulated}/><details className="raw"><summary><Code2 size={17}/>Raw payload & logs<ChevronDown size={16}/></summary><pre>{JSON.stringify(JSON.parse(i.raw_payload),null,2)}</pre></details><p className="brief-footnote">{i.triage_source==='gemini'?'AI-generated hypotheses':'Rule-based local hypotheses'} Â· Verify against your telemetry before taking action.</p>

 </article>;

}

