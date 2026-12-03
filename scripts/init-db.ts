import {existsSync} from 'node:fs';
if(existsSync('.env.local'))process.loadEnvFile('.env.local');
else if(existsSync('.env'))process.loadEnvFile('.env');
import('../src/lib/db').then(async({ready,closeDb})=>{try{await ready();console.log('Database schema ready.');}finally{await closeDb();}}).catch(e=>{console.error(e.message);process.exitCode=1;});
