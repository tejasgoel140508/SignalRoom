import {createHmac} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mockIncident} from '../src/lib/mock';
if(existsSync('.env.local'))process.loadEnvFile('.env.local');
else if(existsSync('.env'))process.loadEnvFile('.env');
async function main(){
 const secret=process.env.PAGERDUTY_WEBHOOK_SECRET;
 if(!secret)throw new Error('Set PAGERDUTY_WEBHOOK_SECRET in .env.local first; the UI simulation needs no secret.');
 const raw=JSON.stringify(mockIncident());
 const response=await fetch(`${process.env.APP_URL||'http://localhost:3000'}/api/webhooks/pagerduty`,{method:'POST',headers:{'Content-Type':'application/json','X-PagerDuty-Signature':`v1=${createHmac('sha256',secret).update(raw).digest('hex')}`},body:raw});
 console.log(response.status,await response.text());if(!response.ok)process.exitCode=1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
