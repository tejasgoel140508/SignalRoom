import {createHmac,timingSafeEqual} from 'node:crypto';
export class HttpError extends Error{constructor(public status:number,message:string){super(message);}}
export function sessionValue(){return createHmac('sha256',process.env.DASHBOARD_TOKEN||'').update('signalroom-dashboard-v1').digest('hex');}
export function equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length && timingSafeEqual(x,y);}
export async function authorize(req:Request){
 const bearer=req.headers.get('authorization')||'';
 if(process.env.DASHBOARD_TOKEN && equal(bearer,`Bearer ${process.env.DASHBOARD_TOKEN}`))return {email:'automation'};
 const token=req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('signalroom_access='))?.slice('signalroom_access='.length);
 if(!token)throw new HttpError(401,'Please sign in');
 const {authRequest,allowedEmail}=await import('./identity');
 const user=await authRequest('/user',undefined,token);
 if(!allowedEmail(user.email))throw new HttpError(403,'Account is not invited to this workspace');
 return {email:user.email as string};
}
export function sameOrigin(req:Request){
 const origin=req.headers.get('origin');if(!origin)return;
 // Next.js may reconstruct req.url using localhost behind its development proxy.
 // Host is supplied by the browser and cannot be overridden by cross-origin JS.
 const host=req.headers.get('host')||new URL(req.url).host;
 let parsed:URL;try{parsed=new URL(origin);}catch{throw new HttpError(403,'Cross-origin mutation rejected');}
 if(parsed.host!==host || !['http:','https:'].includes(parsed.protocol))throw new HttpError(403,'Cross-origin mutation rejected');
 if(process.env.NODE_ENV==='production'&&parsed.protocol!=='https:')throw new HttpError(403,'HTTPS is required');
}
export async function body(req:Request){const reader=req.body?.getReader();if(!reader)throw new HttpError(400,'Request body is required');const chunks:Uint8Array[]=[];let length=0;while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>262144){await reader.cancel();throw new HttpError(413,'Payload exceeds 256 KB');}chunks.push(value);}return Buffer.concat(chunks);}
export function errorResponse(e:unknown){if(e instanceof HttpError)return Response.json({error:e.message},{status:e.status});if(e instanceof SyntaxError || (e instanceof Error && e.name==='ZodError'))return Response.json({error:'Invalid request payload'},{status:400});console.error('Request failed:',e instanceof Error?e.name:'Unknown error');return Response.json({error:'Operation failed. Check server configuration and retry.'},{status:500});}
