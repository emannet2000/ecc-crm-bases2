import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Crm} from '../src/crm.js';
import {canWork} from '../../frontend/src/workflow.js';
import type {Row} from '../src/store.js';

function fixture(){
 const c=new Crm(':memory:',{adminPassword:'workflow-regression-123'}),admin=c.rows.find(r=>r.kind==='user')!;
 const cmd=(a:Row,type:string,data:Row={},id?:string)=>c.command({type,data,id,version:id?c.get(id).version:undefined},a);
 const person=(name:string,role:string,branch='Dubai')=>c.get(cmd(admin,'UserCreated',{name,email:name+'@example.test',role,branch,password:'workflow-regression-123'}).id);
 const client=(passport='P1',nationalId='N1',branch='Dubai')=>cmd(admin,'ClientRegistered',{name:nationalId,passport,nationalId,birthDate:'1990-01-01',branch}).id;
 const ready=(id:string)=>c.write(()=>c.commit([c.event(id,'TestDocumentsCompleted',admin.id,{checklist:[],status:'Ready to lodge'})]));
 return {c,admin,cmd,person,client,ready};
}

test('delegated processors can complete their tasks without gaining case access',()=>{
 const {c,admin,cmd,person,client}=fixture();try{
 const handler=person('handler','Processing'),delegate=person('delegate','Processing'),stranger=person('stranger','Processing');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:handler.id}).id;
 cmd(handler,'CaseHandoverAccepted',{},caseId);
 const task=cmd(handler,'TaskSaved',{caseId,name:'Delegated',taskType:'Task',dueDate:c.today(),assigneeId:delegate.id}).id;
 const ui={user:delegate,records:c.rows} as any;
 assert.equal(canWork(ui,'TaskStatusChanged',c.get(task) as any),true);
 assert.equal(canWork(ui,'TaskSaved',c.get(task) as any),false);
 assert.throws(()=>cmd(stranger,'TaskStatusChanged',{status:'Completed'},task),/assigned/);
 cmd(delegate,'TaskStatusChanged',{status:'Completed'},task);
 assert.throws(()=>cmd(delegate,'PathwayDetailsUpdated',{details:{}},caseId),/assigned/);
 cmd(handler,'CaseClosed',{reason:'Done'},caseId);
 assert.throws(()=>cmd(delegate,'TaskStatusChanged',{status:'Open'},task),/cannot be reopened/);
 }finally{c.close();}
});

test('client ownership must be reassigned before salesperson deactivation or role changes',()=>{
 const {c,admin,cmd,person}=fixture();try{
 const sales=person('sales','Sales'),next=person('next','Sales'),supervisor=person('supervisor','Supervisor'),foreign=person('foreign','Sales','Manila'),processor=person('processor','Processing');
 const lead=cmd(sales,'LeadCaptured',{name:'Client',contact:'Contact',destination:'Canada',source:'Phone'}).id;
 cmd(sales,'LeadQualified',{reason:'Eligible'},lead);
 const clientId=cmd(sales,'LeadConverted',{name:'Client',nationalId:'N1',passport:'P1',birthDate:'1990-01-01'},lead).id;
 assert.throws(()=>cmd(admin,'UserDeactivated',{},sales.id),/owned clients/);
 assert.throws(()=>cmd(admin,'UserUpdated',{name:'sales',email:sales.email,role:'Finance',branch:'Dubai'},sales.id),/owned clients/);
 assert.throws(()=>cmd(next,'ClientAssigned',{ownerId:next.id},clientId),/role/);
 assert.throws(()=>cmd(supervisor,'ClientAssigned',{ownerId:foreign.id},clientId),/case branch/);
 assert.throws(()=>cmd(supervisor,'ClientAssigned',{ownerId:processor.id},clientId),/required role/);
 cmd(supervisor,'ClientAssigned',{ownerId:next.id},clientId);
 cmd(admin,'UserDeactivated',{},sales.id);
 cmd(next,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada',handlerId:processor.id});
 assert.equal(c.get(clientId).ownerId,next.id);
 }finally{c.close();}
});

test('passport uniqueness covers clients, updates, dependents and branch privacy',()=>{
 const {c,admin,cmd,person,client}=fixture();try{
 const id=client('AB 123');
 assert.throws(()=>client('ab123','N2'),/passport/);
 const other=client('OTHER','N3');
 assert.throws(()=>cmd(admin,'ClientUpdated',{name:'N3',nationalId:'N3',passport:'ab123',birthDate:'1990-01-01'},other),/passport/);
 cmd(admin,'ClientUpdated',{name:'N1',nationalId:'N1',passport:'AB123',birthDate:'1990-01-01'},id);
 assert.throws(()=>cmd(admin,'DependentSaved',{clientId:id,name:'Child',relationship:'Child',passport:'ab123',birthDate:'2010-01-01'}),/passport/);
 cmd(admin,'DependentSaved',{clientId:id,name:'Child',relationship:'Child',passport:'DEP1',birthDate:'2010-01-01'});
 assert.throws(()=>client('dep1','N4'),/passport/);
 const sales=person('sales','Sales','Manila');
 assert.throws(()=>cmd(sales,'ClientRegistered',{name:'Hidden duplicate',nationalId:'N5',passport:'ab123',birthDate:'1990-01-01'}),(e:any)=>e.details?.code==='DUPLICATE_PASSPORT'&&e.details.matches.length===0);
 }finally{c.close();}
});

test('admin-voided required invoices release gates; processing and remaining fees stay required',()=>{
 const {c,admin,cmd,person,client,ready}=fixture();try{
 const p=person('processor','Processing'),reviewer=person('reviewer','Supervisor'),finance=person('finance','Finance');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;
 cmd(p,'CaseHandoverAccepted',{},caseId);ready(caseId);
 const plan=cmd(finance,'PaymentPlanCreated',{caseId,name:'Fees',currency:'PHP',instalments:[{name:'Cancelled',amount:'10',dueDate:c.today(),requiredToStart:true,requiredBeforeLodge:true},{name:'Still due',amount:'20',dueDate:c.today(),requiredBeforeLodge:true}]}).id;
 const [cancelled,due]=c.get(plan).instalments;
 assert.throws(()=>cmd(finance,'InvoiceVoided',{reason:'Correction'},cancelled.invoiceId),/Administrator/);
 cmd(admin,'InvoiceVoided',{reason:'Charge cancelled'},cancelled.invoiceId);
 cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Reviewed'},caseId);
 assert.equal(canWork({user:p,records:c.rows} as any,'CaseLodged',c.get(caseId) as any),false);
 assert.throws(()=>cmd(p,'CaseLodged',{reference:'APP',lodgedOn:c.today()},caseId),/Start processing/);
 cmd(p,'CaseProcessingStarted',{},caseId);
 assert.throws(()=>cmd(p,'CaseLodged',{reference:'APP',lodgedOn:c.today()},caseId),/unpaid/);
 cmd(finance,'PaymentRecorded',{amount:'20',method:'Cash',reference:'PAY',paidOn:c.today()},due.invoiceId);
 cmd(p,'CaseLodged',{reference:'APP',lodgedOn:c.today()},caseId);
 assert.equal(c.get(caseId).status,'Lodged');
 }finally{c.close();}
});

test('CSV preview and import reject duplicate passports within the same batch',async()=>{
 const {createApp}=await import('../src/app.js');
 const {c}=fixture(),server=createApp(c).listen(0,'127.0.0.1');
 await new Promise<void>(r=>server.once('listening',r));
 const url=`http://127.0.0.1:${(server.address() as {port:number}).port}/api`;
 try{
 const headers:Record<string,string>={'Content-Type':'application/json','X-Requested-With':'ECC-CRM'};
 const login=await fetch(url+'/login',{method:'POST',headers,body:JSON.stringify({email:'admin@ecc.local',password:'workflow-regression-123'})});
 headers.Cookie=login.headers.get('set-cookie')!.split(';')[0];
 const csv='name,nationalId,passport,birthDate,email,phone,branch\nFirst,N1,AB123,1990-01-01,,,Dubai\nSecond,N2,ab 123,1990-01-01,,,Dubai\n';
 for(const confirm of [false,true]){
 const res=await fetch(url+'/imports',{method:'POST',headers,body:JSON.stringify({kind:'client',csv,confirm})});
 assert.equal(res.status,200);const body=await res.json();
 assert.equal(body.errors[0].code,'DUPLICATE_PASSPORT');
 assert.equal(confirm?body.imported:body.valid,1);
 }
 assert.equal(c.rows.filter(r=>r.kind==='client').length,1);
 }finally{await new Promise<void>(r=>server.close(()=>r()));c.close();}
});

test('pathway edits invalidate approval and require independent review before lodgement',()=>{
 const {c,admin,cmd,person,client,ready}=fixture();try{
 const p=person('processor','Processing'),reviewer=person('reviewer','Supervisor');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;
 cmd(p,'CaseHandoverAccepted',{},caseId);ready(caseId);cmd(p,'CaseProcessingStarted',{},caseId);
 cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Reviewed'},caseId);
 cmd(p,'PathwayDetailsUpdated',{details:{institution:'New institution'}},caseId);
 assert.equal(c.get(caseId).reviewStatus,'Pending');
 assert.throws(()=>cmd(p,'CaseLodged',{reference:'APP',lodgedOn:c.today()},caseId),/approve lodgement/);
 cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Changes reviewed'},caseId);
 cmd(p,'CaseLodged',{reference:'APP',lodgedOn:c.today()},caseId);
 assert.equal(c.get(caseId).status,'Lodged');
 }finally{c.close();}
});

test('supervisor re-lodgement requires an active receiving processor',()=>{
 const {c,admin,cmd,person,client}=fixture();try{
 const old=person('old','Processing'),next=person('next','Processing'),supervisor=person('supervisor','Supervisor'),finance=person('finance','Finance'),foreign=person('foreign','Processing','Manila');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:old.id}).id;
 c.write(()=>c.commit([c.event(caseId,'TestRefusal',admin.id,{status:'Closed',outcome:'Refused'})]));
 cmd(admin,'UserDeactivated',{},old.id);
 assert.equal(canWork({user:supervisor,records:c.rows} as any,'CaseRelodged',c.get(caseId) as any),true);
 assert.throws(()=>cmd(supervisor,'CaseRelodged',{reason:'New evidence'},caseId),/active handler/);
 assert.throws(()=>cmd(supervisor,'CaseRelodged',{reason:'New evidence',handlerId:finance.id},caseId),/required role/);
 assert.throws(()=>cmd(supervisor,'CaseRelodged',{reason:'New evidence',handlerId:foreign.id},caseId),/active handler/);
 assert.equal(c.get(caseId).nextAttemptId,undefined);
 const attempt=cmd(supervisor,'CaseRelodged',{reason:'New evidence',handlerId:next.id},caseId).id;
 assert.equal(c.get(attempt).handoverStatus,'Pending');
 cmd(next,'CaseHandoverAccepted',{},attempt);
 assert.equal(c.get(attempt).previousAttemptId,caseId);
 assert.throws(()=>cmd(supervisor,'CaseRelodged',{reason:'Again',handlerId:next.id},caseId),/linked attempt/);
 }finally{c.close();}
});

test('sending and receiving supervisors can resolve pending transfers with branch-scoped permissions',()=>{
 const {c,admin,cmd,person,client}=fixture();try{
 const sender=person('sender','Supervisor'),receiver=person('receiver','Supervisor','Manila'),p=person('processor','Processing');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;
 const request=()=>cmd(sender,'CaseTransferRequested',{targetBranch:'Manila',reason:'Move'},caseId);
 const ui=(user:Row)=>({user,records:c.rows} as any);
 request();
 assert.equal(canWork(ui(sender),'CaseTransferCancelled',c.get(caseId) as any),true);
 assert.equal(canWork(ui(receiver),'CaseTransferRejected',c.get(caseId) as any),true);
 assert.equal(canWork(ui(receiver),'CaseTransferCancelled',c.get(caseId) as any),false);
 assert.throws(()=>cmd(receiver,'CaseTransferCancelled',{reason:'Wrong branch'},caseId),/branch transfer/);
 assert.throws(()=>cmd(sender,'CaseTransferRejected',{reason:'Wrong branch'},caseId),/receiving branch/);
 assert.throws(()=>cmd(p,'CaseTransferCancelled',{reason:'Wrong role'},caseId),/role/);
 assert.throws(()=>cmd(sender,'CaseTransferCancelled',{},caseId),/reason/);
 cmd(sender,'CaseTransferCancelled',{reason:'Wrong destination'},caseId);
 assert.equal(c.get(caseId).transferStatus,'Cancelled');assert.equal(c.get(caseId).branch,'Dubai');
 assert.throws(()=>cmd(receiver,'CaseTransferAccepted',{handlerId:receiver.id},caseId),/access/);
 request();cmd(receiver,'CaseTransferRejected',{reason:'No capacity'},caseId);
 assert.equal(c.get(caseId).transferStatus,'Rejected');assert.equal(c.get(caseId).transferResolutionReason,'No capacity');
 assert.equal(c.get(caseId).handlerId,p.id);
 request();cmd(receiver,'CaseTransferAccepted',{handlerId:receiver.id},caseId);
 assert.equal(c.get(caseId).branch,'Manila');
 assert.throws(()=>cmd(admin,'CaseTransferCancelled',{reason:'Too late'},caseId),/No active pending/);
 }finally{c.close();}
});

test('sales CSV imports assign ownership and allow immediate case opening',async()=>{
 const {createApp}=await import('../src/app.js');const {c,admin,cmd,person}=fixture();
 const sales=person('sales','Sales'),processor=person('processor','Processing');
 c.write(()=>c.commit([c.event(sales.id,'TestPasswordChanged',admin.id,{mustChangePassword:false})]));
 const server=createApp(c).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const url=`http://127.0.0.1:${(server.address() as {port:number}).port}/api`;
 try{
 const headers:Record<string,string>={'Content-Type':'application/json','X-Requested-With':'ECC-CRM'};
 const login=await fetch(url+'/login',{method:'POST',headers,body:JSON.stringify({email:sales.email,password:'workflow-regression-123'})});headers.Cookie=login.headers.get('set-cookie')!.split(';')[0];
 const csv='name,nationalId,passport,birthDate,email,phone,branch\nImported,N1,P1,1990-01-01,,,Dubai\n';
 for(const confirm of [false,true]){
 const response=await fetch(url+'/imports',{method:'POST',headers,body:JSON.stringify({kind:'client',csv,confirm})});assert.equal(response.status,200);const body=await response.json();
 if(!confirm){assert.equal(body.rows[0].ownerId,sales.id);assert.equal(c.rows.filter(r=>r.kind==='client').length,0);}else assert.equal(body.imported,1);
 }
 const client=c.rows.find(r=>r.kind==='client')!;assert.equal(client.ownerId,sales.id);
 const response=await fetch(url+'/commands',{method:'POST',headers,body:JSON.stringify({type:'CaseOpened',data:{clientId:client.id,service:'Canada immigration',destination:'Canada',handlerId:processor.id}})});
 assert.equal(response.status,200);
 }finally{await new Promise<void>(r=>server.close(()=>r()));c.close();}
});

test('closure revokes unsigned agreements and mail while preserving signed evidence and blocking legacy links',async()=>{
 const {createApp}=await import('../src/app.js');const {hash,token}=await import('../src/store.js');
 const {c,admin,cmd,client}=fixture();c.config.publicUrl='http://example.test';
 const clientId=client();cmd(admin,'ClientUpdated',{name:'N1',nationalId:'N1',passport:'P1',birthDate:'1990-01-01',email:'client@example.test'},clientId);
 const caseId=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada'}).id;
 const template=cmd(admin,'TemplateSaved',{name:'Agreement',service:'Canada immigration',templateType:'Agreement',body:'Terms for {{clientName}}',active:true}).id;
 const agreement=()=>cmd(admin,'AgreementCreated',{caseId,templateId:template}).id;
 const signedId=agreement(),sentId=agreement(),draftId=agreement();
 const server=createApp(c).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const url=`http://127.0.0.1:${(server.address() as {port:number}).port}/api`;
 try{
 const headers:Record<string,string>={'Content-Type':'application/json','X-Requested-With':'ECC-CRM'};
 const login=await fetch(url+'/login',{method:'POST',headers,body:JSON.stringify({email:admin.email,password:'workflow-regression-123'})});headers.Cookie=login.headers.get('set-cookie')!.split(';')[0];
 const post=(path:string,body:Row)=>fetch(url+path,{method:'POST',headers,body:JSON.stringify(body)});
 const invite=async(id:string)=>{const response=await post('/agreements/'+id+'/invite',{version:c.get(id).version});assert.equal(response.status,200);return (await response.json()).url.split('/').at(-1);};
 const signedToken=await invite(signedId),sentToken=await invite(sentId);
 const payload=(id:string)=>({consent:true,signerName:'N1',contentHash:c.get(id).contentHash,signatureData:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhZkAAAAASUVORK5CYII='});
 assert.equal((await post('/signing/'+signedToken,payload(signedId))).status,200);
 const evidence=c.get(signedId).signatureData;
 cmd(admin,'CaseClosed',{reason:'Withdrawn'},caseId);
 assert.equal(c.get(sentId).status,'Voided');assert.equal(c.get(draftId).status,'Voided');
 assert.equal(c.get(signedId).status,'Signed');assert.equal(c.get(signedId).signatureData,evidence);
 assert.equal(c.all("SELECT * FROM tokens WHERE record_id=? AND purpose='signing'",sentId).length,0);
 assert.equal(c.all('SELECT status FROM mail_outbox WHERE dedupe_key LIKE ?',`agreement:${sentId}:%`)[0].status,'Cancelled');
 assert.equal((await fetch(url+'/signing/'+sentToken)).status,404);
 assert.equal((await post('/signing/'+sentToken,payload(sentId))).status,404);
 assert.equal((await post('/agreements/'+draftId+'/invite',{version:c.get(draftId).version})).status,422);
 assert.equal((await fetch(url+'/signing/'+signedToken)).status,200);
 // A pre-fix closed case may still contain a Sent agreement and an unrevoked token.
 const legacy=token();c.write(()=>{c.commit([c.event(sentId,'TestLegacyAgreement',admin.id,{status:'Sent'})]);c.run('INSERT INTO tokens(token_hash,purpose,record_id,expires_at) VALUES(?,?,?,?)',hash(legacy),'signing',sentId,Date.now()+60000);});
 assert.equal((await post('/signing/'+legacy,payload(sentId))).status,422);
 }finally{await new Promise<void>(r=>server.close(()=>r()));c.close();}
});

test('identity changes refresh pending applicant snapshots, reset review and preserve lodged evidence',()=>{
 const {c,admin,cmd,person,client,ready}=fixture();try{
 const p=person('processor','Processing'),reviewer=person('reviewer','Supervisor'),clientId=client();
 const open=()=>{const id=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;cmd(p,'CaseHandoverAccepted',{},id);ready(id);cmd(p,'CaseProcessingStarted',{},id);cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Reviewed'},id);return id;};
 const pending=open(),historical=open();cmd(p,'CaseLodged',{reference:'HISTORY',lodgedOn:c.today()},historical);
 const history=structuredClone(c.get(historical).applicants),version=c.get(historical).version;
 c.write(()=>c.commit([c.event(pending,'TestPassportChecklist',admin.id,{checklist:[{code:'passport',label:'Passport',required:true,received:true}]})]));
 const identity={name:'Corrected Name',passport:'NEW-PASSPORT',nationalId:'NEW-NATIONAL',birthDate:'1991-02-03'};
 cmd(p,'ClientUpdated',identity,clientId);
 assert.equal(c.get(pending).reviewStatus,'Pending');assert.equal(c.get(pending).status,'Documents pending');
 assert.equal(c.get(pending).checklist[0].received,false);
 assert.equal(c.get(pending).applicants[0].passport,identity.passport);assert.equal(c.get(pending).applicants[0].name,identity.name);
 assert.equal(c.get(pending).applicants[0].birthDate,identity.birthDate);
 assert.deepEqual(c.get(historical).applicants,history);assert.equal(c.get(historical).version,version);
 assert.throws(()=>cmd(p,'CaseLodged',{reference:'BLOCKED',lodgedOn:c.today()},pending),/ready case/);
 assert.throws(()=>cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'No new evidence'},pending),/Complete required documents/);
 // Document upload/verification is covered by the HTTP journey; model new verified evidence here.
 ready(pending);cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'New identity and evidence checked'},pending);
 cmd(p,'CaseLodged',{reference:'CORRECTED',lodgedOn:c.today()},pending);
 assert.equal(c.get(pending).applicants[0].passport,identity.passport);
 }finally{c.close();}
});

test('dependent identity edits invalidate review only for pre-lodgement cases containing that applicant',()=>{
 const {c,admin,cmd,client,ready}=fixture();try{
 const clientId=client();const data={clientId,name:'Child',relationship:'Child',passport:'CHILD-P1',nationalId:'CHILD-N1',birthDate:'2015-01-01'};
 const dep=cmd(admin,'DependentSaved',data).id;
 const included=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada',includeDependents:true}).id;
 const excluded=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada'}).id;
 ready(included);const untouched=c.get(excluded).version;
 cmd(admin,'DependentSaved',{...data,passport:'CHILD-P2',name:'Corrected Child'},dep);
 assert.equal(c.get(included).reviewStatus,'Pending');assert.equal(c.get(included).applicants[1].passport,'CHILD-P2');
 assert.equal(c.get(included).applicants[1].name,'Corrected Child');assert.equal(c.get(excluded).version,untouched);
 }finally{c.close();}
});

test('notes preserve follow-up dates unless explicitly cleared or rescheduled',async()=>{
 const {remind}=await import('../src/workers.js');const {c,admin,cmd}=fixture();try{
 const lead=cmd(admin,'LeadCaptured',{name:'Lead',contact:'contact',destination:'Canada',source:'Phone',branch:'Dubai'}).id;
 const log=(data:Row)=>cmd(admin,'FollowUpLogged',{kind:'Note',notes:'Context',...data},lead);
 log({nextDate:'2020-01-01'});log({});assert.equal(c.get(lead).nextDate,'2020-01-01');
 log({nextDate:''});assert.equal(c.get(lead).nextDate,'2020-01-01');
 remind(c);assert.ok(c.rows.some(r=>r.kind==='notification'&&r.recordId===lead));
 log({nextDate:'2030-01-01'});assert.equal(c.get(lead).nextDate,'2030-01-01');
 log({clearNextDate:true});assert.equal(c.get(lead).nextDate,'');
 log({});assert.equal(c.get(lead).nextDate,'');
 }finally{c.close();}
});

test('client requests remind their handler and escalate overdue work within the branch without duplicates',async()=>{
 const {remind}=await import('../src/workers.js');const {c,admin,cmd,person,client}=fixture();try{
 const p=person('processor','Processing'),supervisor=person('supervisor','Supervisor'),foreign=person('foreign','Supervisor','Manila');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;cmd(p,'CaseHandoverAccepted',{},caseId);
 const request=(dueDate:string)=>cmd(p,'InformationRequested',{caseId,name:'Details',body:'Please respond',dueDate}).id;
 const overdue=request('2020-01-01'),today=request(c.today()),future=request('2099-01-01'),responded=request('2020-01-01'),closed=request('2020-01-01');
 cmd(p,'RequestResponded',{response:'Here'},responded);cmd(p,'RequestClosed',{},closed);
 remind(c);
 const notices=(id:string)=>c.rows.filter(r=>r.kind==='notification'&&r.recordId===id);
 assert.deepEqual(new Set(notices(overdue).map(r=>r.recipientId)),new Set([p.id,supervisor.id,admin.id]));
 assert.deepEqual(notices(today).map(r=>r.recipientId),[p.id]);
 for(const id of [future,responded,closed])assert.equal(notices(id).length,0);
 assert.ok(!notices(overdue).some(r=>r.recipientId===foreign.id));
 const count=c.rows.filter(r=>r.kind==='notification').length;remind(c);assert.equal(c.rows.filter(r=>r.kind==='notification').length,count);
 cmd(p,'CaseClosed',{reason:'Withdrawn'},caseId);remind(c);assert.equal(c.rows.filter(r=>r.kind==='notification').length,count);
 }finally{c.close();}
});

test('unpaid invoices on closed cases still alert Finance; paid and voided invoices do not',async()=>{
 const {remind}=await import('../src/workers.js');const {c,admin,cmd,person,client}=fixture();try{
 const finance=person('finance','Finance'),foreign=person('foreign','Finance','Manila');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada'}).id;
 const invoice=(name:string)=>cmd(finance,'InvoiceCreated',{caseId,name,currency:'PHP',amount:'100',dueDate:'2020-01-01'}).id;
 const unpaid=invoice('Unpaid'),paid=invoice('Paid'),voided=invoice('Voided');
 cmd(finance,'PaymentRecorded',{amount:'100',reference:'PAY',paidOn:'2020-01-01',method:'Cash'},paid);cmd(finance,'InvoiceVoided',{reason:'Cancelled'},voided);
 cmd(admin,'CaseClosed',{reason:'Processing complete'},caseId);remind(c);
 const notices=c.rows.filter(r=>r.kind==='notification');
 assert.deepEqual(new Set(notices.filter(r=>r.recordId===unpaid).map(r=>r.recipientId)),new Set([finance.id,admin.id]));
 assert.ok(!notices.some(r=>r.recordId===paid||r.recordId===voided||r.recipientId===foreign.id));
 remind(c);assert.equal(c.rows.filter(r=>r.kind==='notification').length,notices.length);
 }finally{c.close();}
});

test('creation commands cannot overwrite existing cases or messages',()=>{
 const {c,admin,cmd,client}=fixture();try{
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada'}).id;
 const original=structuredClone(c.get(caseId)),count=c.history.length;
 for(const type of ['MessageSent','InformationRequested','AgreementCreated','PortalUserInvited'])assert.throws(()=>cmd(admin,type,{caseId,body:'Overwrite',name:'Request',dueDate:c.today()},caseId),/Create requires/);
 assert.deepEqual(c.get(caseId),original);assert.equal(c.history.length,count);
 const message=cmd(admin,'MessageSent',{caseId,body:'New message'}).id;
 assert.notEqual(message,caseId);assert.equal(c.get(message).kind,'message');
 assert.throws(()=>cmd(admin,'MessageSent',{caseId,body:'Overwrite message'},message),/Create requires/);
 assert.equal(c.get(message).body,'New message');
 }finally{c.close();}
});

test('portal rejects message creation with a case ID and preserves the case',async()=>{
 const {createApp}=await import('../src/app.js');const {c,admin,cmd,client}=fixture();c.config.publicUrl='http://example.test';
 const clientId=client();cmd(admin,'ClientUpdated',{name:'N1',nationalId:'N1',passport:'P1',birthDate:'1990-01-01',email:'client@example.test'},clientId);
 const portal=cmd(admin,'PortalUserInvited',{clientId}).id;
 c.write(()=>c.changePassword(c.get(portal),'portal-regression-123'));
 const caseId=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada'}).id,original=structuredClone(c.get(caseId));
 const server=createApp(c).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const url=`http://127.0.0.1:${(server.address() as {port:number}).port}/api`;
 try{
 const headers:Record<string,string>={'Content-Type':'application/json','X-Requested-With':'ECC-CRM'};
 const login=await fetch(url+'/login',{method:'POST',headers,body:JSON.stringify({email:'client@example.test',password:'portal-regression-123'})});assert.equal(login.status,200);headers.Cookie=login.headers.get('set-cookie')!.split(';')[0];
 const post=(body:Row)=>fetch(url+'/portal/commands',{method:'POST',headers,body:JSON.stringify(body)});
 const rejected=await post({type:'MessageSent',id:caseId,version:original.version,data:{caseId,body:'Malformed'}});assert.equal(rejected.status,422);
 assert.deepEqual(c.get(caseId),original);
 const accepted=await post({type:'MessageSent',data:{caseId,body:'Normal message'}});assert.equal(accepted.status,200);
 assert.equal(c.get((await accepted.json()).id).kind,'message');assert.deepEqual(c.get(caseId),original);
 }finally{await new Promise<void>(r=>server.close(()=>r()));c.close();}
});

test('profile updates through either edit path require reapproval while preserving lodged cases',()=>{
 const {c,admin,cmd,person,client,ready}=fixture();try{
 const p=person('processor','Processing'),reviewer=person('reviewer','Supervisor'),clientId=client();
 const open=()=>{const id=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;cmd(p,'CaseHandoverAccepted',{},id);ready(id);cmd(p,'CaseProcessingStarted',{},id);cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Reviewed'},id);return id;};
 const pending=open(),lodged=open();cmd(p,'CaseLodged',{reference:'HISTORY',lodgedOn:c.today()},lodged);const historical=structuredClone(c.get(lodged));
 const profile={citizenship:'Changed',employment:[{company:'New employer'}],languageScores:[{test:'IELTS',overall:'8'}]};
 cmd(p,'ProfileUpdated',{profile},clientId);assert.equal(c.get(pending).reviewStatus,'Pending');
 assert.throws(()=>cmd(p,'CaseLodged',{reference:'EARLY',lodgedOn:c.today()},pending),/approve lodgement/);
 cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'New profile reviewed'},pending);
 cmd(p,'ProfileUpdated',{profile},clientId);assert.equal(c.get(pending).reviewStatus,'Approved');
 // Updating identity and profile together must produce one consistent case event.
 cmd(p,'ClientUpdated',{name:'Changed name',nationalId:'N1',passport:'P1',birthDate:'1990-01-01',profile:{...profile,citizenship:'Changed again'}},clientId);
 assert.equal(c.get(pending).reviewStatus,'Pending');assert.equal(c.get(pending).applicants[0].name,'Changed name');
 assert.deepEqual(c.get(lodged),historical);
 cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Combined changes reviewed'},pending);cmd(p,'CaseLodged',{reference:'APP',lodgedOn:c.today()},pending);
 }finally{c.close();}
});

test('appointment validation rejects impossible dates and timezone gaps without writing records',()=>{
 const {c,admin,cmd,client}=fixture();try{
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada'}).id;
 const appointment=(startsAt:string)=>cmd(admin,'TaskSaved',{caseId,name:'Appointment',taskType:'Appointment',appointmentType:'Interview',startsAt});
 const count=c.history.length;
 for(const value of ['2026-02-30T10:30','2026-02-29T10:30','2026-04-31T10:30','2026-12-01T24:00','2026-12-01T10:60','bad','2026-12-01T10:30Z'])assert.throws(()=>appointment(value),/valid.*date|valid appointment/);
 assert.equal(c.history.length,count);
 const leap=appointment('2028-02-29T10:30').id;assert.equal(c.get(leap).startsAt,'2028-02-29T02:30:00.000Z');assert.equal(c.get(leap).dueDate,'2028-02-29');
 c.config.zone='America/New_York';assert.throws(()=>appointment('2026-03-08T02:30'),/does not exist/);
 const valid=appointment('2026-03-08T03:30').id;assert.equal(c.get(valid).startsAt,'2026-03-08T07:30:00.000Z');
 }finally{c.close();}
});

test('converting appointments to tasks clears appointment metadata and supports conversion back',()=>{
 const {c,admin,cmd,client}=fixture();try{
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada'}).id;
 const task=cmd(admin,'TaskSaved',{caseId,name:'Appointment',taskType:'Appointment',appointmentType:'Interview',startsAt:'2026-12-01T10:30',location:'Old location'}).id;
 cmd(admin,'TaskSaved',{name:'Regular task',taskType:'Task',dueDate:'2026-12-05'},task);
 assert.equal(c.get(task).dueDate,'2026-12-05');
 for(const key of ['startsAt','appointmentType','location'])assert.equal(c.get(task)[key],'');
 cmd(admin,'TaskSaved',{name:'New appointment',taskType:'Appointment',appointmentType:'Medical',startsAt:'2026-12-10T11:00',location:'New location'},task);
 assert.equal(c.get(task).startsAt,'2026-12-10T03:00:00.000Z');assert.equal(c.get(task).dueDate,'2026-12-10');assert.equal(c.get(task).location,'New location');
 }finally{c.close();}
});

test('supervisors can revoke verification within their branch while other roles cannot',()=>{
 const {c,admin,cmd,person,client}=fixture();try{
 const supervisor=person('supervisor','Supervisor'),foreign=person('foreign','Supervisor','Manila'),p=person('processor','Processing');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;cmd(p,'CaseHandoverAccepted',{},caseId);
 c.write(()=>{c.commit([c.event('proof','TestDocument',admin.id,{kind:'document',branch:'Dubai',caseId,state:'Verified',name:'Passport'})]);c.commit([c.event(caseId,'TestChecklist',admin.id,{checklist:[{code:'passport',required:true,received:true,documentId:'proof'}],status:'Ready to lodge',reviewStatus:'Approved'})]);});
 assert.equal(canWork({user:supervisor,records:c.rows} as any,'DocumentVerificationRevoked',c.get('proof') as any),true);
 assert.throws(()=>cmd(p,'DocumentVerificationRevoked',{reason:'Wrong file'},'proof'),/role/);
 assert.throws(()=>cmd(foreign,'DocumentVerificationRevoked',{reason:'Wrong file'},'proof'),/access/);
 cmd(supervisor,'DocumentVerificationRevoked',{reason:'Wrong file'},'proof');
 assert.equal(c.get('proof').state,'Revoked');assert.equal(c.get(caseId).reviewStatus,'Pending');assert.equal(c.get(caseId).checklist[0].received,false);
 }finally{c.close();}
});

test('dependent promotion links an independent client without changing existing applicant snapshots',()=>{
 const {c,admin,cmd,person}=fixture();try{
 const sales=person('sales','Sales'),other=person('other','Sales'),supervisor=person('supervisor','Supervisor'),processor=person('processor','Processing');
 const parent=cmd(sales,'ClientRegistered',{name:'Parent',nationalId:'PARENT-N',passport:'PARENT-P',birthDate:'1980-01-01'}).id;
 const child=cmd(sales,'DependentSaved',{clientId:parent,name:'Adult child',passport:'CHILD-P',nationalId:'CHILD-N',birthDate:'2000-01-01',relationship:'Child',citizenship:'Test citizenship',active:true}).id;
 const familyCase=cmd(sales,'CaseOpened',{clientId:parent,service:'Canada immigration',destination:'Canada',handlerId:processor.id,includeDependents:true}).id;
 const historical=structuredClone(c.get(familyCase));
 assert.throws(()=>cmd(other,'DependentPromoted',{ownerId:other.id},child),/salesperson/);
 assert.throws(()=>cmd(processor,'DependentPromoted',{ownerId:sales.id},child),/role/);
 assert.throws(()=>cmd(sales,'DependentPromoted',{ownerId:processor.id},child),/required role/);
 const independent=cmd(sales,'DependentPromoted',{ownerId:sales.id,email:'adult@example.test'},child).id;
 assert.equal(c.get(independent).kind,'client');assert.equal(c.get(independent).passport,'CHILD-P');assert.equal(c.get(independent).sourceDependentId,child);
 assert.equal(c.get(independent).profile.citizenship,'Test citizenship');assert.equal(c.get(child).promotedClientId,independent);assert.equal(c.get(child).active,false);
 assert.deepEqual(c.get(familyCase),historical);
 assert.throws(()=>cmd(supervisor,'DependentPromoted',{ownerId:sales.id},child),/already has/);
 assert.throws(()=>cmd(sales,'DependentSaved',{name:'Changed'},child),/linked client/);
 cmd(sales,'ClientUpdated',{name:'Adult child',nationalId:'CHILD-N',passport:'CHILD-P',birthDate:'2000-01-01',email:'adult@example.test'},independent);
 cmd(sales,'CaseOpened',{clientId:independent,service:'Canada immigration',destination:'Canada',handlerId:processor.id});
 assert.throws(()=>cmd(sales,'ClientRegistered',{name:'Duplicate',nationalId:'OTHER-N',passport:'CHILD-P',birthDate:'2000-01-01'}),/passport/);
 }finally{c.close();}
});

test('promotion validates missing identity and duplicate identity without creating partial links',()=>{
 const {c,admin,cmd,client}=fixture();try{
 const parent=client(),child=cmd(admin,'DependentSaved',{clientId:parent,name:'Child',passport:'CHILD',birthDate:'2000-01-01',relationship:'Child'}).id;
 const count=c.rows.filter(r=>r.kind==='client').length;
 assert.throws(()=>cmd(admin,'DependentPromoted',{},child),/nationalId/);
 assert.throws(()=>cmd(admin,'DependentPromoted',{nationalId:'N1'},child),/National ID/);
 assert.equal(c.get(child).promotedClientId,undefined);assert.equal(c.rows.filter(r=>r.kind==='client').length,count);
 cmd(admin,'DependentPromoted',{nationalId:'CHILD-N'},child);
 }finally{c.close();}
});

test('worker cancels resolved reminders before sending and still delivers relevant reminders',async(t)=>{
 const nodemailer=(await import('nodemailer')).default;
 const {remind,startWorkers}=await import('../src/workers.js');
 const {c,admin,cmd,person,client}=fixture();let stop:(()=>void)|undefined;
 try{
 const finance=person('finance','Finance');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada'}).id;
 const invoice=cmd(finance,'InvoiceCreated',{caseId,name:'Resolved fee',currency:'PHP',amount:'100',dueDate:'2020-01-01'}).id;
 const lead=cmd(admin,'LeadCaptured',{name:'Cancelled callback',contact:'contact',destination:'Canada',source:'Phone',branch:'Dubai'}).id;
 cmd(admin,'FollowUpLogged',{kind:'Call',notes:'Call',nextDate:'2020-01-01'},lead);
 const task=cmd(admin,'TaskSaved',{caseId,name:'Completed task',taskType:'Task',dueDate:'2020-01-01'}).id;
 const request=cmd(admin,'InformationRequested',{caseId,name:'Answered request',body:'Please respond',dueDate:'2020-01-01'}).id;
 remind(c);
 cmd(finance,'PaymentRecorded',{amount:'100',reference:'PAID',paidOn:c.today(),method:'Cash'},invoice);
 cmd(admin,'FollowUpLogged',{kind:'Note',notes:'No callback needed',clearNextDate:true},lead);
 cmd(admin,'TaskStatusChanged',{status:'Completed'},task);cmd(admin,'RequestResponded',{response:'Here'},request);
 const valid=cmd(finance,'InvoiceCreated',{caseId,name:'Still owed',currency:'PHP',amount:'50',dueDate:'2020-01-01'}).id;remind(c);
 const sent:string[]=[];
 t.mock.method(nodemailer,'createTransport',()=>({sendMail:async(mail:Row)=>{sent.push(mail.subject);},close:()=>{}}));
 c.config.mailEnabled=true;c.config.remindersEnabled=false;c.config.workerInterval=10;
 stop=startWorkers(c);
 // Wait for the bounded worker batches; mocked transport never contacts SMTP.
 for(let i=0;i<100&&c.all("SELECT id FROM mail_outbox WHERE status IN ('Pending','Sending')").length;i++)await new Promise(r=>setTimeout(r,10));
 assert.ok(sent.length>0);assert.ok(sent.every(subject=>subject==='Payment due: Still owed'));
 const stale=c.rows.filter(r=>r.kind==='notification'&&[invoice,lead,task,request].includes(r.recordId));
 for(const n of stale)assert.equal(c.all('SELECT status FROM mail_outbox WHERE dedupe_key=?',n.dedupeKey)[0].status,'Cancelled');
 assert.equal(c.rows.filter(r=>r.kind==='notification'&&r.recordId===valid).length,2);
 }finally{stop?.();c.close();}
});

test('reminder validation rejects rescheduled, reassigned and superseded alerts',async()=>{
 const {remind,reminderCurrent}=await import('../src/workers.js');const {c,admin,cmd,person,client}=fixture();try{
 const p=person('processor','Processing'),next=person('next','Processing');
 const caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;cmd(p,'CaseHandoverAccepted',{},caseId);
 const task=cmd(p,'TaskSaved',{caseId,name:'Reassigned',taskType:'Task',dueDate:'2020-01-01'}).id;
 const lead=cmd(admin,'LeadCaptured',{name:'Rescheduled',contact:'contact',destination:'Canada',source:'Phone',branch:'Dubai'}).id;cmd(admin,'FollowUpLogged',{kind:'Call',notes:'Call',nextDate:'2020-01-01'},lead);
 remind(c);
 const mailFor=(id:string)=>{const n=c.rows.find(r=>r.kind==='notification'&&r.recordId===id)!;return c.all('SELECT * FROM mail_outbox WHERE dedupe_key=?',n.dedupeKey)[0];};
 const taskMail=mailFor(task),leadMail=mailFor(lead);assert.equal(reminderCurrent(c,taskMail),true);
 cmd(p,'TaskSaved',{name:'Reassigned',taskType:'Task',dueDate:'2020-01-01',assigneeId:next.id},task);assert.equal(reminderCurrent(c,taskMail),false);
 cmd(admin,'FollowUpLogged',{kind:'Note',notes:'Later',nextDate:'2099-01-01'},lead);assert.equal(reminderCurrent(c,leadMail),false);
 }finally{c.close();}
});

test('promoted identity edits update pending family cases and preserve lodged family snapshots',()=>{
 const {c,admin,cmd,person,client}=fixture();try{
 const p=person('processor','Processing'),reviewer=person('reviewer','Supervisor'),parent=client();
 const child=cmd(admin,'DependentSaved',{clientId:parent,name:'Child',nationalId:'CHILD-N',passport:'CHILD-P1',birthDate:'2000-01-01',relationship:'Child'}).id;
 const family=()=>{const id=cmd(admin,'CaseOpened',{clientId:parent,service:'Canada immigration',destination:'Canada',handlerId:p.id,includeDependents:true}).id;cmd(p,'CaseHandoverAccepted',{},id);c.write(()=>c.commit([c.event(id,'TestComplete',admin.id,{checklist:[{code:`dep-${child}-passport`,label:'Child — Passport',required:true,received:true}],status:'Ready to lodge'})]));cmd(p,'CaseProcessingStarted',{},id);cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Reviewed'},id);return id;};
 const pending=family(),lodged=family();cmd(p,'CaseLodged',{reference:'HISTORY',lodgedOn:c.today()},lodged);const historical=structuredClone(c.get(lodged));
 const independent=cmd(admin,'DependentPromoted',{ownerId:admin.id},child).id;
 cmd(admin,'ClientUpdated',{name:'Corrected Child',nationalId:'CHILD-N',passport:'CHILD-P2',birthDate:'2000-01-01'},independent);
 assert.equal(c.get(child).passport,'CHILD-P2');assert.equal(c.get(child).name,'Corrected Child');
 assert.equal(c.get(pending).applicants[1].passport,'CHILD-P2');assert.equal(c.get(pending).applicants[1].name,'Corrected Child');
 assert.equal(c.get(pending).checklist[0].received,false);assert.equal(c.get(pending).reviewStatus,'Pending');assert.equal(c.get(pending).status,'Documents pending');
 assert.deepEqual(c.get(lodged),historical);
 assert.throws(()=>cmd(p,'CaseLodged',{reference:'STALE',lodgedOn:c.today()},pending),/ready case/);
 }finally{c.close();}
});

test('activating a replacement checklist supersedes the old one and affects only new cases',()=>{
 const {c,admin,cmd,client}=fixture();try{
 c.bootstrap();const clientId=client(),oldCase=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada'}).id;
 const old=structuredClone(c.get(oldCase));
 const save=(name:string,code:string,active=true)=>cmd(admin,'TemplateSaved',{name,service:'Canada immigration',templateType:'Checklist',active,items:[{code,label:code,required:true}]}).id;
 const replacement=save('Replacement','replacement-proof');
 assert.equal(c.rows.filter(r=>r.kind==='template'&&r.templateType==='Checklist'&&r.service==='Canada immigration'&&r.active).length,1);
 const newCase=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada'}).id;
 assert.equal(c.get(newCase).checklist[0].code,'replacement-proof');assert.deepEqual(c.get(oldCase),old);
 save('Draft','draft-proof',false);assert.equal(c.get(replacement).active,true);
 // Model a legacy database with competing active checklists, then verify startup repair.
 c.write(()=>c.commit([c.event('legacy-checklist','TestLegacyTemplate',admin.id,{kind:'template',templateType:'Checklist',name:'Legacy newer',service:'Canada immigration',active:true,items:[{code:'legacy-proof',label:'Legacy proof',required:true}]})]));
 c.bootstrap();assert.equal(c.get(replacement).active,false);assert.equal(c.get('legacy-checklist').active,true);
 const count=c.history.length;c.bootstrap();assert.equal(c.history.length,count);
 }finally{c.close();}
});

test('case applicant corrections manage checklist requirements, require reasons and preserve evidence',()=>{
 const {c,admin,cmd,person,client,ready}=fixture();try{
 const p=person('processor','Processing'),other=person('other','Processing'),reviewer=person('reviewer','Supervisor'),parent=client();
 const child=cmd(admin,'DependentSaved',{clientId:parent,name:'Child',nationalId:'CHILD-N',passport:'CHILD-P',birthDate:'2000-01-01',relationship:'Child'}).id;
 const foreign=cmd(admin,'DependentSaved',{clientId:client('OTHER-P','OTHER-N'),name:'Other child',passport:'FOREIGN',birthDate:'2000-01-01',relationship:'Child'}).id;
 const caseId=cmd(admin,'CaseOpened',{clientId:parent,service:'Canada immigration',destination:'Canada',handlerId:p.id}).id;
 assert.throws(()=>cmd(p,'CaseApplicantAdded',{dependentId:child,reason:'Correction'},caseId),/Accept/);
 cmd(p,'CaseHandoverAccepted',{},caseId);ready(caseId);cmd(p,'CaseProcessingStarted',{},caseId);cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Reviewed'},caseId);
 assert.throws(()=>cmd(other,'CaseApplicantAdded',{dependentId:child,reason:'Correction'},caseId),/assigned/);
 assert.throws(()=>cmd(p,'CaseApplicantAdded',{dependentId:child},caseId),/reason/);
 assert.throws(()=>cmd(p,'CaseApplicantAdded',{dependentId:foreign,reason:'Correction'},caseId),/family/);
 cmd(p,'CaseApplicantAdded',{dependentId:child,reason:'Include child'},caseId);
 assert.equal(c.get(caseId).applicants.length,2);assert.equal(c.get(caseId).reviewStatus,'Pending');
 assert.equal(c.get(caseId).checklist[0].code,`dep-${child}-passport`);assert.equal(c.get(caseId).checklist[0].received,false);
 assert.throws(()=>cmd(p,'CaseApplicantAdded',{dependentId:child,reason:'Again'},caseId),/already included/);
 assert.throws(()=>cmd(p,'CaseApplicantRemoved',{applicantId:parent,reason:'Wrong'},caseId),/principal/);
 c.write(()=>c.commit([c.event('retained-proof','TestDocument',admin.id,{kind:'document',caseId,branch:'Dubai',state:'Verified',docType:`dep-${child}-passport`})]));
 cmd(p,'CaseApplicantRemoved',{applicantId:child,reason:'Child is applying independently'},caseId);
 assert.equal(c.get(caseId).applicants.length,1);assert.equal(c.get(caseId).checklist.length,0);assert.equal(c.get('retained-proof').state,'Verified');
 assert.equal(c.get(caseId).status,'Documents pending');
 cmd(p,'CaseReviewRequested',{notes:'Correction checked'},caseId);cmd(reviewer,'LodgementReviewed',{decision:'Approved',notes:'Reviewed again'},caseId);cmd(p,'CaseLodged',{reference:'CORRECTED',lodgedOn:c.today()},caseId);
 assert.throws(()=>cmd(p,'CaseApplicantAdded',{dependentId:child,reason:'Too late'},caseId),/before lodgement/);
 assert.throws(()=>cmd(p,'CaseApplicantRemoved',{applicantId:child,reason:'Too late'},caseId),/before lodgement/);
 }finally{c.close();}
});

test('applicant corrections invalidate unsigned agreements and tokens while retaining signed evidence',async()=>{
 const {hash}=await import('../src/store.js');const {c,admin,cmd,client}=fixture();try{
 const clientId=client(),child=cmd(admin,'DependentSaved',{clientId,name:'Child',passport:'CHILD-P',birthDate:'2000-01-01',relationship:'Child'}).id;
 const caseId=cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada',includeDependents:true}).id;
 const template=cmd(admin,'TemplateSaved',{name:'Family agreement',templateType:'Agreement',service:'Canada immigration',active:true,body:'Applicants: {{dependents}}'}).id;
 const agreement=()=>cmd(admin,'AgreementCreated',{caseId,templateId:template}).id;
 const draft=agreement(),sent=agreement(),signed=agreement();
 c.write(()=>{c.commit([c.event(sent,'TestSent',admin.id,{status:'Sent'}),c.event(signed,'TestSigned',admin.id,{status:'Signed',signatureData:'immutable evidence'})]);c.run('INSERT INTO tokens(token_hash,purpose,record_id,expires_at) VALUES(?,?,?,?)',hash('old-signing-token'),'signing',sent,Date.now()+60000);c.queue(`agreement:${sent}:invitation`,'Dubai','client@example.test','Signing invitation','Old link');});
 cmd(admin,'CaseApplicantRemoved',{applicantId:child,reason:'Child not applying'},caseId);
 for(const id of [draft,sent])assert.equal(c.get(id).status,'Voided');
 assert.equal(c.get(signed).status,'Signed');assert.equal(c.get(signed).signatureData,'immutable evidence');
 assert.equal(c.all("SELECT * FROM tokens WHERE record_id=? AND purpose='signing'",sent).length,0);
 assert.equal(c.all('SELECT status FROM mail_outbox WHERE dedupe_key=?',`agreement:${sent}:invitation`)[0].status,'Cancelled');
 const replacement=agreement();assert.equal(c.get(replacement).body.includes('Child'),false);
 cmd(admin,'CaseApplicantAdded',{dependentId:child,reason:'Now applying'},caseId);assert.equal(c.get(replacement).status,'Voided');
 const identityDraft=agreement();cmd(admin,'ClientUpdated',{name:'Corrected principal',passport:'P1',nationalId:'N1',birthDate:'1990-01-01'},clientId);assert.equal(c.get(identityDraft).status,'Voided');
 }finally{c.close();}
});

test('processors need an open accepted case to edit client identities, profiles and dependents',()=>{
 const {c,admin,cmd,person,client}=fixture();try{
 const old=person('old','Processing'),next=person('next','Processing'),clientId=client();
 const dependent=cmd(admin,'DependentSaved',{clientId,name:'Child',passport:'CHILD',birthDate:'2010-01-01',relationship:'Child'}).id;
 const open=(handler:Row)=>cmd(admin,'CaseOpened',{clientId,service:'Canada immigration',destination:'Canada',handlerId:handler.id}).id;
 const previous=open(old);cmd(old,'CaseHandoverAccepted',{},previous);cmd(old,'ProfileUpdated',{profile:{city:'Allowed'}},clientId);cmd(old,'CaseClosed',{reason:'Done'},previous);
 const active=open(next);
 const ui=(user:Row)=>({user,records:c.rows} as any);
 assert.equal(canWork(ui(old),'ClientUpdated',c.get(clientId) as any),false);
 assert.equal(canWork(ui(old),'DependentSaved',c.get(dependent) as any),false);
 for(const type of ['ClientUpdated','ProfileUpdated','PhotoUploaded'])assert.throws(()=>c.authorize(type,old,c.get(clientId)),/assigned processor/);
 assert.throws(()=>cmd(old,'ProfileUpdated',{profile:{city:'Forbidden'}},clientId),/assigned processor/);
 assert.throws(()=>cmd(old,'DependentSaved',{name:'Forbidden'},dependent),/assigned processor/);
 assert.throws(()=>cmd(next,'ProfileUpdated',{profile:{city:'Not accepted'}},clientId),/assigned processor/);
 cmd(next,'CaseHandoverAccepted',{},active);cmd(next,'ProfileUpdated',{profile:{city:'New handler'}},clientId);
 assert.equal(c.get(clientId).profile.city,'New handler');assert.equal(canWork(ui(next),'ProfileUpdated',c.get(clientId) as any),true);
 assert.equal(c.canAccess(c.get(clientId),old),true);
 }finally{c.close();}
});

test('refund reopening starts a new collection cycle and stale cycle emails stay cancelled',async()=>{
 const {remind,reminderCurrent}=await import('../src/workers.js');const {c,admin,cmd,person,client}=fixture();try{
 const finance=person('finance','Finance'),caseId=cmd(admin,'CaseOpened',{clientId:client(),service:'Canada immigration',destination:'Canada'}).id;
 const invoice=cmd(finance,'InvoiceCreated',{caseId,name:'Fee',currency:'PHP',amount:'100',dueDate:'2020-01-01'}).id;
 const notices=()=>c.rows.filter(r=>r.kind==='notification'&&r.recordId===invoice);
 remind(c);const first=notices();assert.equal(first.length,2);
 const oldMail=c.all('SELECT * FROM mail_outbox WHERE dedupe_key=?',first[0].dedupeKey)[0];
 for(const n of first)cmd(admin,'NotificationRead',{},n.id);
 const pay=(reference:string,amount:string)=>{cmd(finance,'PaymentRecorded',{amount,reference,method:'Cash',paidOn:c.today()},invoice);return c.rows.find(r=>r.kind==='payment'&&r.reference===reference)!;};
 const payment=pay('FIRST','100');cmd(finance,'PaymentRefunded',{amount:'50',reason:'Correction',refundReference:'R1',refundedOn:c.today()},payment.id);
 assert.equal(c.get(invoice).collectionCycle,1);assert.equal(reminderCurrent(c,oldMail),false);
 remind(c);assert.equal(notices().filter(n=>n.status==='Unread').length,2);assert.equal(notices().length,4);
 remind(c);assert.equal(notices().length,4);
 // Another refund while already unpaid belongs to the same collection cycle.
 cmd(finance,'PaymentRefunded',{amount:'10',reason:'Correction',refundReference:'R2',refundedOn:c.today()},payment.id);assert.equal(c.get(invoice).collectionCycle,1);remind(c);assert.equal(notices().length,4);
 const replacement=pay('SECOND','60');cmd(finance,'PaymentRefunded',{amount:'10',reason:'Reopened again',refundReference:'R3',refundedOn:c.today()},replacement.id);
 assert.equal(c.get(invoice).collectionCycle,2);remind(c);assert.equal(notices().length,6);
 }finally{c.close();}
});
