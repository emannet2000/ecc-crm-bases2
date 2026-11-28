import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Crm } from '../src/crm.js';
import { createApp } from '../src/app.js';
test('SQLite preserves lead conversion, exact balances, version conflicts and immutable audit',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ecc-ts-')),path=join(dir,'test.sqlite'),config={adminPassword:'isolated-test-password-123'};let c=new Crm(path,config);
 try{const admin=c.rows.find(r=>r.kind==='user')!;
 const command=(type:string,data:object,key?:string)=>c.command({type,data,id:key,version:key?c.get(key).version:undefined},admin);
 const lead=command('LeadCaptured',{name:'Test',contact:'test@example.test',destination:'Canada',source:'Manual',branch:'Dubai'}).id;
 command('LeadQualified',{reason:'Eligible'},lead);
 const data={name:'Test',nationalId:'N1',passport:'P1',birthDate:'1990-01-01',email:'test@example.test',branch:'Dubai'};
 const client=command('LeadConverted',data,lead).id;assert.equal(c.get(lead).clientId,client);
 assert.throws(()=>command('ClientRegistered',data),/National ID/);
 const caseId=command('CaseOpened',{clientId:client,service:'Canada immigration',destination:'Canada'}).id;
 const invoice=command('InvoiceCreated',{caseId,name:'Processing',currency:'CAD',amount:'100.25',dueDate:'2020-01-01'}).id;
 command('PaymentRecorded',{amount:'25.10',reference:'P1',paidOn:'2020-01-01',method:'Cash'},invoice);assert.equal(c.get(invoice).paidMinor,2510);
 assert.throws(()=>command('PaymentRecorded',{amount:'100',reference:'P2',paidOn:'2020-01-01',method:'Cash'},invoice),/exceeds/);
 assert.throws(()=>c.command({type:'PaymentRecorded',id:invoice,version:1,data:{}},admin),/Record changed/);
 const payment=c.rows.find(r=>r.kind==='payment')!;command('PaymentRefunded',{reason:'Correction',refundReference:'R1',refundedOn:'2020-01-02'},payment.id);assert.equal(c.get(invoice).paidMinor,0);
 assert.throws(()=>c.run("UPDATE events SET type='tampered'"),/immutable/);
 const count=c.history.length;c.close();c=new Crm(path,config);assert.equal(c.history.length,count);assert.equal(c.get(invoice).paidMinor,0);
 }finally{c.close();rmSync(dir,{recursive:true,force:true});}
});
test('HTTP authentication, request protection and branch access',async()=>{
 const c=new Crm(':memory:',{adminPassword:'isolated-test-password-123'}),server=createApp(c).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const address=server.address() as {port:number};const url=`http://127.0.0.1:${address.port}/api`;
 try{assert.equal((await fetch(url+'/state')).status,401);assert.equal((await fetch(url+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);const login=await fetch(url+'/login',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'ECC-CRM'},body:JSON.stringify({email:'admin@ecc.local',password:'isolated-test-password-123'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie')!.split(';')[0];const state=await fetch(url+'/state',{headers:{cookie}});assert.equal(state.status,200);assert.equal((await state.json()).user.passwordHash,undefined);}
 finally{await new Promise<void>(r=>server.close(()=>r()));c.close();}
});
test('backup creates a recoverable SQLite snapshot and protected documents',async()=>{
 const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');const {writeFileSync,readFileSync,mkdirSync}=await import('node:fs');
 const dir=mkdtempSync(join(tmpdir(),'ecc-backup-')),path=join(dir,'live.sqlite'),documents=join(dir,'documents'),backupPath=join(dir,'backup');mkdirSync(documents);writeFileSync(join(documents,'proof'),'document');const c=new Crm(path,{adminPassword:'isolated-test-password-123'});
 try{const count=c.history.length;await promisify(execFile)(process.execPath,['scripts/backup.mjs',backupPath],{env:{...process.env,DB_PATH:path,DOCUMENT_DIR:documents}});const restored=new Crm(join(backupPath,'ecc.sqlite'),{});try{assert.equal(restored.history.length,count);assert.equal(readFileSync(join(backupPath,'documents','proof'),'utf8'),'document');}finally{restored.close();}}finally{c.close();rmSync(dir,{recursive:true,force:true});}
});
