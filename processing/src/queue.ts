import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';import{dirname}from'node:path';
import{randomUUID,randomBytes,createHash}from'node:crypto';
import{canonical,validateIntake,type Row}from'@ecc/contracts';
export class ProcessingError extends Error{constructor(public status:number,message:string){super(message);}}
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export interface Config{database:string;crmUrl:string;apiKey:string;adminKey:string;maxAttempts?:number;retryMs?:number;requestTimeoutMs?:number}
export class SubmissionQueue{
 db:DatabaseSync;private active?:Promise<void>;
 constructor(public config:Config,private send:typeof fetch=fetch){
 if(config.database!==':memory:')mkdirSync(dirname(config.database),{recursive:true});this.db=new DatabaseSync(config.database);
 this.db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS submissions(id TEXT PRIMARY KEY,external_id TEXT NOT NULL UNIQUE,payload_hash TEXT NOT NULL,payload TEXT NOT NULL,receipt_token TEXT NOT NULL UNIQUE,status TEXT NOT NULL DEFAULT 'Pending',attempts INTEGER NOT NULL DEFAULT 0,next_attempt_at INTEGER NOT NULL DEFAULT 0,lease_until INTEGER NOT NULL DEFAULT 0,crm_id TEXT,lead_id TEXT,last_error TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS submissions_due ON submissions(status,next_attempt_at);
 CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY,submission_id TEXT NOT NULL,attempt INTEGER NOT NULL,result TEXT NOT NULL,at TEXT NOT NULL);
 `);}
 all(sql:string,...args:any[]):Row[]{return this.db.prepare(sql).all(...args) as Row[];}
 run(sql:string,...args:any[]){return this.db.prepare(sql).run(...args);}
 accept(input:Row){const p=validateIntake(input),fingerprint=hash(canonical(p));this.db.exec('BEGIN IMMEDIATE');try{const old=this.all('SELECT * FROM submissions WHERE external_id=?',p.id)[0];if(old){if(old.payload_hash!==fingerprint)throw new ProcessingError(409,'Application ID already exists with different content.');this.db.exec('COMMIT');return {...this.public(old),duplicate:true};}const id=randomUUID(),receipt=randomBytes(32).toString('base64url'),at=new Date().toISOString();this.run('INSERT INTO submissions(id,external_id,payload_hash,payload,receipt_token,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,p.id,fingerprint,canonical(p),receipt,at,at);this.db.exec('COMMIT');return {...this.public(this.get(id)),duplicate:false};}catch(e){this.db.exec('ROLLBACK');throw e;}}
 get(id:string){const row=this.all('SELECT * FROM submissions WHERE id=?',id)[0];if(!row)throw new ProcessingError(404,'Submission not found.');return row;}
 public(row:Row){return {id:row.id,status:row.status,receiptToken:row.receipt_token,leadId:row.lead_id??undefined,applicationId:row.crm_id??undefined,attempts:row.attempts,message:row.status==='Delivered'?'Your application has been delivered.':'Your application is saved for processing.'};}
 status(receipt:string){const row=this.all('SELECT * FROM submissions WHERE receipt_token=?',receipt)[0];if(!row)throw new ProcessingError(404,'Submission not found.');return this.public(row);}
 retry(id:string){const r=this.get(id);if(!['Failed','Rejected'].includes(r.status))throw new ProcessingError(422,'Only failed or rejected submissions can be retried.');this.run("UPDATE submissions SET status='Pending',attempts=0,next_attempt_at=0,lease_until=0,last_error='',updated_at=? WHERE id=?",new Date().toISOString(),id);return this.public(this.get(id));}
 drain():Promise<void>{if(this.active)return this.active;this.active=this.drainBatch().finally(()=>{this.active=undefined;});return this.active;}
 private async drainBatch(){for(let n=0;n<10;n++){const row=this.claim();if(!row)break;await this.deliver(row);}}
 private claim():Row|undefined{this.db.exec('BEGIN IMMEDIATE');try{const t=Date.now();const row=this.all("SELECT * FROM submissions WHERE (status='Pending' AND next_attempt_at<=?) OR (status='Processing' AND lease_until<=?) ORDER BY created_at LIMIT 1",t,t)[0];if(row){this.run("UPDATE submissions SET status='Processing',attempts=attempts+1,lease_until=?,updated_at=? WHERE id=?",t+Math.max(60000,(this.config.requestTimeoutMs??10000)*2),new Date().toISOString(),row.id);row.attempts++;}this.db.exec('COMMIT');return row;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 private async deliver(r:Row){let result='Pending',message='',crmId:string|null=null,leadId:string|null=null;
 try{const response=await this.send(this.config.crmUrl.replace(/\/$/,'')+'/api/applications',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.config.apiKey},body:r.payload,signal:AbortSignal.timeout(this.config.requestTimeoutMs??10000)});
 if(response.ok){const body=await response.json() as Row;if(typeof body.id!=='string'||typeof body.leadId!=='string')throw new Error('Invalid CRM response');result='Delivered';crmId=body.id;leadId=body.leadId;}
 else if([400,409,422].includes(response.status)){result='Rejected';message='CRM rejected the submission (HTTP '+response.status+'). Review the application before retrying.';}
 else message='CRM delivery unavailable (HTTP '+response.status+').';
 }catch{message='CRM delivery unavailable. The saved submission will be retried.';}
 if(result==='Pending'&&r.attempts>=(this.config.maxAttempts??8))result='Failed';const next=Date.now()+Math.min(3600000,(this.config.retryMs??5000)*2**Math.min(r.attempts-1,10));const at=new Date().toISOString();
 this.db.exec('BEGIN IMMEDIATE');try{const changed=this.run("UPDATE submissions SET status=?,next_attempt_at=?,lease_until=0,crm_id=?,lead_id=?,last_error=?,updated_at=? WHERE id=? AND status='Processing' AND attempts=?",result,next,crmId,leadId,message,at,r.id,r.attempts);if(changed.changes)this.run('INSERT INTO attempts(submission_id,attempt,result,at) VALUES(?,?,?,?)',r.id,r.attempts,result,at);this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}}
 close(){this.db.close();}
}
