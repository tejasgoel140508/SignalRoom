import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorize} from '../src/lib/http';
import {allowedEmail} from '../src/lib/identity';
test('account sessions are verified by provider and restricted to invited emails',async()=>{
 const original=global.fetch;const saved={...process.env};
 try{process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_ANON_KEY='test';process.env.AUTH_ALLOWED_EMAILS='responder@example.com';delete process.env.DASHBOARD_TOKEN;
 assert.equal(allowedEmail('stranger@example.com'),false);
 await assert.rejects(authorize(new Request('https://app.test/api/incidents')),/sign in/);
 global.fetch=async()=>Response.json({email:'responder@example.com'});
 assert.equal((await authorize(new Request('https://app.test/api/incidents',{headers:{cookie:'signalroom_access=opaque-session'}}))).email,'responder@example.com');
 global.fetch=async()=>Response.json({email:'stranger@example.com'});
 await assert.rejects(authorize(new Request('https://app.test/api/incidents',{headers:{cookie:'signalroom_access=opaque-session'}})),/not invited/);
 global.fetch=async()=>new Response('{}',{status:401});
 await assert.rejects(authorize(new Request('https://app.test/api/incidents',{headers:{cookie:'signalroom_access=expired'}})),/Authentication failed/);
 }finally{global.fetch=original;for(const key of ['SUPABASE_URL','SUPABASE_ANON_KEY','AUTH_ALLOWED_EMAILS','DASHBOARD_TOKEN']){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}}
});
