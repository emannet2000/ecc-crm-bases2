// UI-only smoke checks. API responses below are fixtures, not the running backend.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../frontend/node_modules/playwright');
const stamp='2026-11-09T05:00:00Z';
const user={id:'admin',kind:'user',name:'Demo Administrator',branch:'Dubai',role:'Admin',active:true,version:1,createdAt:stamp,updatedAt:stamp,detailLoaded:true};
const client={id:'client-1',kind:'client',name:'Fictional Client',email:'fictional@example.test',branch:'Dubai',nationalId:'TEST-ID',passport:'TEST-P',birthDate:'1995-01-01',version:1,createdAt:stamp,updatedAt:stamp,detailLoaded:true};
const caseRecord={id:'case-1',kind:'case',name:client.name,branch:'Dubai',service:'Spain caregiver',destination:'Spain',clientId:client.id,status:'Documents pending',checklist:[{code:'passport',label:'Passport',required:true,received:false}],version:1,createdAt:stamp,updatedAt:stamp,detailLoaded:true};
const lead={id:'lead-1',kind:'lead',name:'Fictional Lead',contact:'lead@example.test',branch:'Dubai',destination:'Canada',source:'Online',status:'New',version:1,createdAt:stamp,updatedAt:stamp,detailLoaded:true,followUps:[]};
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 if(process.env.STATIC_DIST){const fs=require('node:fs/promises');const root=path.resolve(process.env.STATIC_DIST);await page.route('http://ecc.local/**',async route=>{const pathname=new URL(route.request().url()).pathname;const target=path.join(root,pathname==='/'?'index.html':pathname);const ext=path.extname(target);await route.fulfill({body:await fs.readFile(target),contentType:ext==='.js'?'application/javascript':ext==='.css'?'text/css':ext==='.png'?'image/png':'text/html'});});}
 const errors=[];const commands=[];let signedIn=false;let records=[user,client,caseRecord,lead];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url());let data={};let status=200;
  if(url.pathname==='/api/state') {if(!signedIn){status=401;data={message:'Please sign in.'}}else data={user,records,audit:[],handlers:[{id:'admin',name:user.name,branch:'Dubai'}],branches:['Dubai','Manila'],services:['International student','Canada immigration','Spain caregiver']}}
  else if(url.pathname==='/api/login'){assert.equal(req.headers()['x-requested-with'],'ECC-CRM');signedIn=true;data=user}
  else if(url.pathname==='/api/logout'){signedIn=false;data={ok:true}}
  else if(url.pathname==='/api/commands'){const cmd=req.postDataJSON();commands.push(cmd);if(cmd.type==='LeadCaptured')records.push({...lead,...cmd.data,id:'lead-2'});data={id:'lead-2'}}
  else if(url.pathname==='/api/imports'){const body=req.postDataJSON();data=body.confirm?{imported:1,errors:[]}:{valid:1,total:1,rows:[{row:2,name:'Import Test',branch:'Dubai',nationalId:'CSV-ID'}],errors:[]}}
  else {status=404;data={message:'No mock for endpoint'}}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto(process.env.BASE_URL||(process.env.STATIC_DIST?'http://ecc.local':'http://127.0.0.1:4173'));
 await page.getByLabel('Email address').fill('admin@example.test');await page.getByLabel('Password',{exact:true}).fill('fictional-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('heading',{name:'Your work today'}).waitFor();
 await page.screenshot({path:path.join(__dirname,'overview-desktop.png'),fullPage:true});
 await page.getByRole('navigation').getByRole('button',{name:'New Prospect',exact:true}).click();
 await page.getByRole('heading',{name:'Register a prospect'}).waitFor();await page.getByLabel('Full name').fill('UI Created Lead');await page.getByLabel('Email or phone').fill('ui@example.test');await page.getByLabel('Destination').fill('Canada');await page.getByLabel('How did they contact ECC?').selectOption('Online');await page.getByRole('button',{name:'Save prospect',exact:true}).click();await page.getByRole('heading',{name:'People'}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'Close dialog'}).click();
 assert.equal(commands[0].type,'LeadCaptured');assert.equal(commands[0].data.name,'UI Created Lead');assert.equal(commands[0].data.branch,'Dubai');
 await page.getByRole('navigation').getByRole('button',{name:'People',exact:true}).click();await page.getByRole('button',{name:'Prospects',exact:true}).click();await page.getByLabel('Search records').fill('UI Created');assert.equal(await page.locator('tbody tr').count(),1);
 await page.getByRole('navigation').getByRole('button',{name:'Applications',exact:true}).click();await page.getByRole('button',{name:'Cases',exact:true}).click();await page.getByRole('button',{name:'Open Fictional Client',exact:true}).click();await page.getByRole('heading',{name:'Document checklist 0/1'}).waitFor();assert.equal(await page.getByRole('button',{name:'Lodge application'}).count(),0);
 await page.getByRole('button',{name:'Upload document',exact:true}).click();await page.getByRole('heading',{name:'Upload a case document'}).waitFor();await page.getByRole('dialog').last().getByRole('button',{name:'Close dialog'}).click();await page.getByRole('dialog').getByRole('button',{name:'Close dialog'}).click();
 await page.getByRole('navigation').getByRole('button',{name:'People',exact:true}).click();await page.getByRole('button',{name:'Clients',exact:true}).click();await page.getByRole('button',{name:'Import',exact:true}).click();await page.getByLabel('CSV file').setInputFiles({name:'test.csv',mimeType:'text/csv',buffer:Buffer.from('name,nationalId,passport,birthDate,email,phone,branch\nImport Test,CSV-ID,CSV-P,1995-01-01,import@example.test,123,Dubai\n')});await page.getByRole('button',{name:'Validate & preview'}).click();await page.getByText('1 valid of 1 rows').waitFor();await page.getByRole('button',{name:'Confirm selected rows'}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
 await page.getByRole('navigation').getByRole('button',{name:'Finance',exact:true}).click();await page.getByRole('button',{name:'Agreements',exact:true}).click();await page.getByRole('heading',{name:'Client agreements'}).waitFor();
 await page.getByRole('navigation').getByRole('button',{name:'Administration',exact:true}).click();await page.getByRole('button',{name:'Team',exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Open menu'}).click();await page.getByRole('navigation').getByRole('button',{name:'Home',exact:true}).click();await page.getByRole('heading',{name:'Your work today'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(__dirname,'overview-mobile.png'),fullPage:true});
 assert.deepEqual(errors,[]);
 await browser.close();console.log('PASS: mock-API UI login, dashboard, lead creation/search, case checklist, upload dialog, CSV preview/confirmation, responsive layout; no browser errors.');
})().catch(e=>{console.error(e);process.exit(1)});
