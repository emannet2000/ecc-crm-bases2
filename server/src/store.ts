import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
// Records retain the existing JSON API contract; commands validate fields before committing.
export type Row = { [key: string]: any };
export class CrmError extends Error { constructor(public status: number, message: string, public details: Row = {}) { super(message); } }
export function requireThat(ok: unknown, message: string, status = 422, details: Row = {}): asserts ok { if (!ok) throw new CrmError(status, message, details); }
export const s = (r: Row | undefined, key: string): string => String(r?.[key] ?? '').trim();
export const id = randomUUID;
export const now = () => new Date().toISOString();
export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const safe = (r: Row): Row => { const out = structuredClone(r); for (const k of ['passwordHash','signatureData','signatureKey','photoKey']) delete out[k]; return out; };
export function required(r: Row, ...fields: string[]) { for (const field of fields) requireThat(s(r,field), `${field} is required.`,422,{field}); }
export function date(v: string) { requireThat(/^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v,'Enter a valid date (YYYY-MM-DD).'); }
export function email(r: Row) { requireThat(!s(r,'email') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s(r,'email')),'Enter a valid email.'); }
export function kind(r: Row | undefined, expected: string): asserts r is Row { requireThat(r?.kind===expected,`Select a ${expected} record.`); }
export const pick = (r: Row, fields: string[]) => Object.fromEntries(fields.map(k=>[k,s(r,k)]));
export const items = (r: Row, key: string): Row[] => { const a=r[key]??[]; requireThat(Array.isArray(a)&&a.every(x=>x&&typeof x==='object'&&!Array.isArray(x)),`${key} must contain objects.`); return structuredClone(a); };
export function minor(r: Row, field='amount') { const v=s(r,field); requireThat(/^\d+(\.\d{1,2})?$/.test(v),'Enter an amount with at most two decimal places.'); const [a,b='']=v.split('.'); const n=Number(a)*100+Number(b.padEnd(2,'0')); requireThat(Number.isSafeInteger(n)&&n>0&&n<=99999999999,'Amount must be greater than zero and at most 999,999,999.99.'); return n; }
export interface Event { id:string; aggregateId:string; version:number; type:string; actorId:string; at:string; data:Row; seq?:number }
export class Store {
 db: DatabaseSync;
 records = new Map<string,Row>();
 history: Event[] = [];
 private depth=0;
 constructor(path: string) {
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true});
  this.db=new DatabaseSync(path);
  this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,aggregate_id TEXT NOT NULL,version INTEGER NOT NULL,type TEXT NOT NULL,actor_id TEXT NOT NULL,at TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),UNIQUE(aggregate_id,version));
   CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'Audit events are immutable'); END;
   CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'Audit events are immutable'); END;
   CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,auth_version INTEGER NOT NULL,expires_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS tokens(token_hash TEXT PRIMARY KEY,purpose TEXT NOT NULL,record_id TEXT NOT NULL,expires_at INTEGER NOT NULL,used_at TEXT);
   CREATE TABLE IF NOT EXISTS numbers(scope TEXT PRIMARY KEY,value INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS throttles(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS mail_outbox(id TEXT PRIMARY KEY,dedupe_key TEXT UNIQUE NOT NULL,branch TEXT NOT NULL,recipient TEXT NOT NULL,subject TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Pending',attempts INTEGER NOT NULL DEFAULT 0,next_attempt_at INTEGER NOT NULL DEFAULT 0,last_error TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL);`);
  this.sync();
 }
 all(sql:string,...args:any[]):Row[]{return this.db.prepare(sql).all(...args) as Row[];}
 run(sql:string,...args:any[]){return this.db.prepare(sql).run(...args);}
 sync(){for(const e of this.all('SELECT * FROM events WHERE seq>? ORDER BY seq',this.history.at(-1)?.seq??0)){this.apply({id:e.id,aggregateId:e.aggregate_id,version:e.version,type:e.type,actorId:e.actor_id,at:e.at,data:JSON.parse(e.data),seq:e.seq});}}
 private apply(e:Event){const old=this.records.get(e.aggregateId);this.records.set(e.aggregateId,{...old,...structuredClone(e.data),id:e.aggregateId,version:e.version,createdAt:old?.createdAt??e.at,updatedAt:e.at});this.history.push(e);}
 write<T>(action:()=>T):T {
  if(this.depth)return action();
  this.db.exec('BEGIN IMMEDIATE');this.depth++;
  try{this.sync();const out=action();this.db.exec('COMMIT');return out;}
  catch(e){this.db.exec('ROLLBACK');this.records.clear();this.history=[];this.sync();throw e;}
  finally{this.depth--;}
 }
 event(key:string,type:string,actorId:string,data:Row):Event{return {id:id(),aggregateId:key,version:(this.records.get(key)?.version??0)+1,type,actorId,at:now(),data};}
 commit(events:Event[]){for(const e of events){const result=this.run('INSERT INTO events(id,aggregate_id,version,type,actor_id,at,data) VALUES(?,?,?,?,?,?,?)',e.id,e.aggregateId,e.version,e.type,e.actorId,e.at,JSON.stringify(e.data));e.seq=Number(result.lastInsertRowid);this.apply(e);}}
 get(key:string):Row{const r=this.records.get(key);requireThat(r,'Record not found.',404);return r;}
 number(prefix:string,today:string){const scope=`${prefix}-${today.slice(0,4)}`;const n=this.all('INSERT INTO numbers(scope,value) VALUES(?,1) ON CONFLICT(scope) DO UPDATE SET value=value+1 RETURNING value',scope)[0].value;return `ECC-${scope}-${String(n).padStart(6,'0')}`;}
 queue(key:string,branch:string,recipient:string,subject:string,body:string){email({email:recipient});requireThat(recipient,'A recipient email is required.');this.run('INSERT OR IGNORE INTO mail_outbox(id,dedupe_key,branch,recipient,subject,body,created_at) VALUES(?,?,?,?,?,?,?)',id(),key,branch,recipient,subject.replace(/[\r\n]/g,' '),body,now());}
 throttle(key:string,limit:number){this.write(()=>{const t=Date.now();this.run('INSERT INTO throttles(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires_at<? THEN 1 ELSE count+1 END,expires_at=CASE WHEN expires_at<? THEN ? ELSE expires_at END',key,t+900000,t,t,t+900000);});const r=this.all('SELECT count FROM throttles WHERE key=?',key)[0];requireThat(r.count<=limit,'Too many attempts. Try again later.',429);}
 close(){this.db.close();}
}
