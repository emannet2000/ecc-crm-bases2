import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Crm} from '../src/crm.js';
import {matching,state} from '../src/queries.js';
import {remind} from '../src/workers.js';
import {createApp} from '../src/app.js';
import type {Row} from '../src/store.js';

test('team ownership, handovers, finance, independent review and receiving branch acceptance',()=>{
 const c=new Crm(':memory:',{adminPassword:'team-test-password-123'});
 try{
 const admin=c.rows.find(r=>r.kind==='user')!;
 const cmd=(a:Row,type:string,data:Row={},key?:string)=>c.command({type,data,id:key,version:key?c.get(key).version:undefined},a);
 const person=(name:string,role:string,branch='Dubai')=>c.get(cmd(admin,'UserCreated',{name,email:name+'@example.test',role,branch,password:'team-test-password-123'}).id);
 const sales=person('sales','Sales'),otherSales=person('sales2','Sales'),processor=person('processor','Processing'),otherProcessor=person('processor2','Staff'),finance=person('finance','Finance'),supervisor=person('supervisor','Supervisor'),receiver=person('receiver','Supervisor','Manila');
 const lead=cmd(sales,'LeadCaptured',{name:'Team Client',contact:'team@example.test',destination:'Canada',source:'Phone'}).id;
 assert.equal(c.get(lead).ownerId,sales.id);
 assert.throws(()=>cmd(otherSales,'LeadQualified',{reason:'Mine'},lead),/belongs/);
 assert.throws(()=>cmd(processor,'LeadQualified',{reason:'Mine'},lead),/role/);
 cmd(sales,'LeadQualified',{reason:'Eligible'},lead);
 const client=cmd(sales,'LeadConverted',{name:'Team Client',nationalId:'TEAM-1',passport:'TEAM-P1',birthDate:'1990-01-01'},lead).id;
 assert.throws(()=>cmd(sales,'CaseOpened',{clientId:client,service:'Canada immigration',destination:'Canada'}),/responsible/);
 assert.throws(()=>cmd(sales,'CaseOpened',{clientId:client,service:'Canada immigration',destination:'Canada',handlerId:finance.id}),/required role/);
 const caseId=cmd(sales,'CaseOpened',{clientId:client,service:'Canada immigration',destination:'Canada',handlerId:processor.id}).id;
 assert.equal(c.get(caseId).handoverStatus,'Pending');
 assert.throws(()=>cmd(processor,'PathwayDetailsUpdated',{details:{}},caseId),/Accept/);
 assert.throws(()=>cmd(otherProcessor,'CaseHandoverAccepted',{},caseId),/assigned/);
 cmd(processor,'CaseHandoverAccepted',{},caseId);
 cmd(processor,'PathwayDetailsUpdated',{details:{notes:'Accepted'}},caseId);
 assert.throws(()=>cmd(otherProcessor,'PathwayDetailsUpdated',{details:{}},caseId),/assigned/);
 const before=c.history.length;
 assert.throws(()=>cmd(sales,'InvoiceCreated',{caseId}),/role/);
 assert.equal(c.history.length,before);
 const invoice=cmd(finance,'InvoiceCreated',{caseId,name:'Initial payment',currency:'CAD',amount:'100',dueDate:'2020-01-01'}).id;
 assert.throws(()=>cmd(processor,'PaymentRecorded',{amount:'100'},invoice),/role/);
 const plan=cmd(finance,'PaymentPlanCreated',{caseId,name:'Required fees',currency:'CAD',instalments:[{name:'Required',amount:'10',dueDate:'2020-01-01',requiredToStart:true,requiredBeforeLodge:true}]}).id;
 const fee=c.get(plan).instalments[0].invoiceId;
 // Model completed documents without file fixtures; document verification itself has separate HTTP coverage.
 c.write(()=>c.commit([c.event(caseId,'TestDocumentsCompleted',admin.id,{checklist:[],status:'Ready to lodge'})]));
 assert.throws(()=>cmd(processor,'CaseProcessingStarted',{},caseId),/unpaid/);
 cmd(finance,'PaymentRecorded',{amount:'10',method:'Cash',reference:'TEAM-FEE',paidOn:'2020-01-01'},fee);
 cmd(processor,'CaseProcessingStarted',{},caseId);
 assert.throws(()=>cmd(processor,'LodgementReviewed',{decision:'Approved',notes:'Self approval'},caseId),/role/);
 cmd(supervisor,'LodgementReviewed',{decision:'Approved',notes:'Reviewed independently'},caseId);
 assert.throws(()=>cmd(supervisor,'CaseLodged',{reference:'TEAM',lodgedOn:'2020-01-01'},caseId),/reviewer cannot lodge/);
 cmd(processor,'CaseLodged',{reference:'TEAM',lodgedOn:'2020-01-01'},caseId);
 const task=cmd(processor,'TaskSaved',{caseId,name:'Follow decision',taskType:'Task',dueDate:'2020-01-01'}).id;
 assert.equal(c.get(task).assigneeId,processor.id);
 assert.throws(()=>cmd(otherProcessor,'TaskStatusChanged',{status:'Completed'},task),/assigned/);
 assert.ok(matching(c,{kind:'case',mine:'true'},processor).some(r=>r.id===caseId));
 assert.equal(matching(c,{kind:'case',mine:'true'},otherProcessor).length,0);
 assert.ok(matching(c,{kind:'client',mine:'true'},processor).some(r=>r.id===client));
 assert.equal(state(c,{kind:'case',mine:'true'},otherProcessor).metrics.activeCases,0);
 remind(c);
 cmd(supervisor,'CaseTransferRequested',{targetBranch:'Manila',reason:'Receiving office'},caseId);
 assert.throws(()=>cmd(supervisor,'CaseTransferAccepted',{handlerId:receiver.id},caseId),/different receiving/);
 assert.ok(state(c,{kind:'case',recordId:caseId},receiver).records.some(r=>r.id===client));
 assert.throws(()=>cmd(receiver,'PathwayDetailsUpdated',{details:{}},caseId),/branch transfer/);
 cmd(receiver,'CaseTransferAccepted',{handlerId:receiver.id},caseId);
 assert.equal(c.get(caseId).handoverStatus,'Pending');
 cmd(receiver,'CaseHandoverAccepted',{},caseId);
 assert.equal(c.get(task).branch,'Manila');
 assert.equal(c.get(task).assigneeId,receiver.id);
 assert.throws(()=>cmd(processor,'DecisionRecorded',{},caseId),/access/);
 // Intake leads are deliberately unassigned until a salesperson claims them.
 const unassigned='intake-lead';c.write(()=>c.commit([c.event(unassigned,'LeadCaptured','intake',{kind:'lead',name:'Intake',branch:'Dubai',status:'New',nextDate:'2020-01-01',followUps:[]})]));
 cmd(otherSales,'LeadAssigned',{},unassigned);
 assert.throws(()=>cmd(sales,'LeadAssigned',{},unassigned),/belongs/);
 remind(c);
 assert.ok(c.rows.some(r=>r.kind==='notification'&&r.recordId===unassigned&&r.recipientId===otherSales.id));
 assert.ok(c.rows.some(r=>r.kind==='notification'&&r.recordId===invoice&&r.recipientId===finance.id));
 }finally{c.close();}
});

test('HTTP denies financial and document writes by other staff and revokes sessions after role changes',async()=>{
 const c=new Crm(':memory:',{adminPassword:'team-test-password-123'}),admin=c.rows.find(r=>r.kind==='user')!;
 const userId=c.command({type:'UserCreated',data:{name:'Processor',email:'processor@example.test',role:'Processing',branch:'Dubai',password:'team-test-password-123'}},admin).id;
 c.write(()=>c.commit([c.event(userId,'PasswordChanged',userId,{mustChangePassword:false})]));
 const clientId=c.command({type:'ClientRegistered',data:{name:'Client',nationalId:'HTTP-N',passport:'HTTP-P',birthDate:'1990-01-01',branch:'Dubai'}},admin).id;
 const caseId=c.command({type:'CaseOpened',data:{clientId,service:'Canada immigration',destination:'Canada'}},admin).id;
 const server=createApp(c).listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const url=`http://127.0.0.1:${(server.address() as {port:number}).port}/api`;
 try{
 const login=await fetch(url+'/login',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'ECC-CRM'},body:JSON.stringify({email:'processor@example.test',password:'team-test-password-123'})});
 const cookie=login.headers.get('set-cookie')!.split(';')[0];
 const response=await fetch(url+'/commands',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'ECC-CRM',Cookie:cookie},body:JSON.stringify({type:'InvoiceCreated',data:{caseId}})});assert.equal(response.status,403);
 const form=new FormData();form.append('caseId',caseId);form.append('version',String(c.get(caseId).version));form.append('docType','passport');form.append('file',new Blob(['%PDF-1.4\n']), 'proof.pdf');
 assert.equal((await fetch(url+'/documents',{method:'POST',headers:{'X-Requested-With':'ECC-CRM',Cookie:cookie},body:form})).status,403);
 c.command({type:'UserUpdated',id:userId,version:c.get(userId).version,data:{name:'Processor',email:'processor@example.test',role:'Sales',branch:'Dubai'}},admin);
 assert.equal((await fetch(url+'/state',{headers:{Cookie:cookie}})).status,401);
 }finally{await new Promise<void>(r=>server.close(()=>r()));c.close();}
});
