import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Pool, type PoolClient } from 'pg';
import type { DatabaseSync } from 'node:sqlite';
export type Query = <T = Record<string, unknown>>(sql:string, params?: (string|number|null)[]) => Promise<T[]>;
type State = {pool?:Pool; sqlite?:DatabaseSync; ready?:Promise<void>; tail:Promise<unknown>};
const globalDb = globalThis as typeof globalThis & {signalDb?:State};
const state = globalDb.signalDb ??= {tail:Promise.resolve()};
const url = process.env.DATABASE_URL || 'file:./data/signalroom.db';
const postgres = /^postgres(ql)?:/.test(url);
async function initialize() {
  const schema = readFileSync(resolve('database/schema.sql'),'utf8');
  if(postgres) { state.pool = new Pool({connectionString:url,max:5,connectionTimeoutMillis:4000}); await state.pool.query(schema); }
  else {
    if(process.env.VERCEL || (process.env.NODE_ENV==='production' && !url.startsWith('file:'))) throw new Error('Configure PostgreSQL for hosted deployments');
    const {DatabaseSync} = await import('node:sqlite');
    const path=resolve(url.replace(/^file:/,'')); mkdirSync(dirname(path),{recursive:true});
    state.sqlite=new DatabaseSync(path); state.sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;'); state.sqlite.exec(schema);
  }
}
export async function ready(){ await (state.ready ??= initialize().catch(e=>{state.ready=undefined;throw e;})); }
function queryFor(client?:PoolClient):Query {return async <T>(sql:string, params:(string|number|null)[]=[]):Promise<T[]>=>{
  if(postgres) return (await (client ?? state.pool!).query(sql,params)).rows as T[];
  // Numbered placeholders can repeat; bind SQLite arguments in occurrence order.
  const values:(string|number|null)[]=[];
  const sqliteSql=sql.replace(/\$(\d+)/g,(_,n)=>{values.push(params[Number(n)-1]);return '?';});
  const stmt=state.sqlite!.prepare(sqliteSql);
  return (stmt.columns().length ? stmt.all(...values) : (stmt.run(...values),[])) as T[];
};}
export async function transaction<T>(fn:(query:Query)=>Promise<T>):Promise<T>{
  await ready();
  if(postgres){const c=await state.pool!.connect();try{await c.query('BEGIN');const result=await fn(queryFor(c));await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
  const task=state.tail.then(async()=>{state.sqlite!.exec('BEGIN IMMEDIATE');try{const result=await fn(queryFor());state.sqlite!.exec('COMMIT');return result;}catch(e){state.sqlite!.exec('ROLLBACK');throw e;}});
  state.tail=task.catch(()=>{}); return task;
}
export const query:Query=async(sql,params)=>{await ready(); if(!postgres) await state.tail; return queryFor()(sql,params);};
export async function closeDb(){await state.tail;await state.pool?.end();state.sqlite?.close();globalDb.signalDb=undefined;}
