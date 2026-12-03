import {HttpError} from './http';
export function allowedEmail(email:unknown){
 if(typeof email!=='string')return false;
 const entries=(process.env.AUTH_ALLOWED_EMAILS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 return entries.includes('*')||entries.includes(email.toLowerCase());
}
export async function authRequest(path:string,payload?:unknown,token?:string){
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_ANON_KEY;
 if(!base||!key)throw new HttpError(503,'Configure SUPABASE_URL, SUPABASE_ANON_KEY and AUTH_ALLOWED_EMAILS on the server');
 const r=await fetch(`${base}/auth/v1${path}`,{method:payload?'POST':'GET',headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(10000),cache:'no-store'});
 if(!r.ok)throw new HttpError(r.status===429?429:401,r.status===429?'Too many attempts. Try later.':'Authentication failed. Check credentials or confirm your email.');
 return r.json();
}
