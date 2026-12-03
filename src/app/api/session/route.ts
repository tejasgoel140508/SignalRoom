import {body,errorResponse,HttpError,sameOrigin} from '@/lib/http';
import {allowedEmail,authRequest} from '@/lib/identity';
import {z} from 'zod';
const schema=z.object({email:z.email().transform(s=>s.toLowerCase().trim()),password:z.string().min(12).max(128),signup:z.boolean().default(false)});
const cookie=(value:string,age:number)=>`signalroom_access=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${process.env.NODE_ENV==='production'?'; Secure':''}`;
export async function POST(req:Request){try{sameOrigin(req);const input=schema.parse(JSON.parse((await body(req)).toString()));if(!allowedEmail(input.email))throw new HttpError(403,'Ask your administrator to invite this email in AUTH_ALLOWED_EMAILS (or set it to * for open signup)');const result=await authRequest(input.signup?'/signup':'/token?grant_type=password',{email:input.email,password:input.password});if(!result.access_token)return Response.json({confirmation:true});return Response.json({ok:true},{headers:{'Set-Cookie':cookie(result.access_token,Math.min(result.expires_in||3600,3600)),'Cache-Control':'no-store'}});}catch(e){return errorResponse(e);}}
export async function DELETE(req:Request){try{sameOrigin(req);return Response.json({ok:true},{headers:{'Set-Cookie':cookie('',0)}});}catch(e){return errorResponse(e);}}
