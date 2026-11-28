// Workspace rendering checks; API authorization is covered in server/test/team.test.ts.
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('../frontend/node_modules/playwright');
(async()=>{
 let role='Sales',scope='';const stamp=new Date().toISOString();
 const base={version:1,branch:'Dubai',createdAt:stamp,updatedAt:stamp,detailLoaded:true};
 const client={...base,id:'client',kind:'client',name:'Team Client',ownerId:'sales'};
 const ca={...base,id:'case',kind:'case',name:'Team Case',clientId:'client',handlerId:'processing',handoverStatus:'Pending',status:'Documents pending',service:'Canada immigration',checklist:[],milestones:[]};
 const lead={...base,id:'lead',kind:'lead',name:'Intake Lead',status:'New',followUps:[]};
 const user=()=>({...base,id:role.toLowerCase(),kind:'user',name:role+' Person',email:role+'@example.test',role,active:true});
 const server=createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){
   res.setHeader('Content-Type','application/json');
   if(url.pathname==='/api/state'){
    scope=url.searchParams.get('mine');const records=[ca,client,lead,user()];
    res.end(JSON.stringify({user:user(),records,pageIds:records.filter(r=>r.kind===url.searchParams.get('kind')).map(r=>r.id),handlers:[{id:'processing',name:'Processing Person',branch:'Dubai'},{id:'sales',name:'Sales Person',branch:'Dubai'}],audit:[],branches:['Dubai','Manila'],services:['Canada immigration'],today:stamp.slice(0,10)}));
   }else if(url.pathname==='/api/options')res.end(JSON.stringify({records:[],total:0}));
   else res.end('{}');return;
  }
  const target=path.resolve(__dirname,'../frontend/dist',url.pathname==='/'?'index.html':url.pathname.slice(1));
  res.setHeader('Content-Type',target.endsWith('.js')?'application/javascript':target.endsWith('.css')?'text/css':target.endsWith('.png')?'image/png':'text/html');res.end(await readFile(target));
 }catch(e){res.statusCode=500;res.end(String(e));}}).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const url='http://127.0.0.1:'+server.address().port;
  await page.goto(url);await page.getByRole('heading',{name:'Your workspace, at a glance.'}).waitFor();await page.waitForFunction(()=>document.querySelector('[aria-label="Work queue"]').value==='mine');
  await page.getByRole('button',{name:'Leads',exact:true}).click();await page.getByRole('button',{name:'Intake Lead'}).click();await page.getByRole('button',{name:'Claim lead',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Qualify lead',exact:true}).isDisabled(),true);await page.getByRole('button',{name:'Close dialog',exact:true}).click();
  await page.getByRole('button',{name:'Cases',exact:true}).click();await page.getByRole('button',{name:'Team Case'}).click();assert.equal(await page.getByRole('button',{name:'Accept case handover',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Start processing',exact:true}).isDisabled(),true);
  role='Processing';await page.goto(url);await page.getByRole('button',{name:'Cases',exact:true}).click();await page.getByRole('button',{name:'Team Case'}).click();assert.equal(await page.getByRole('button',{name:'Accept case handover',exact:true}).isEnabled(),true);assert.equal(await page.getByRole('button',{name:'Create instalment plan',exact:true}).isDisabled(),true);
  role='Finance';await page.goto(url);await page.getByRole('button',{name:'Finance',exact:true}).click();assert.equal(await page.getByRole('button',{name:'New invoice',exact:true}).isEnabled(),true);
  role='Admin';await page.goto(url);await page.getByRole('button',{name:'Team',exact:true}).click();await page.getByRole('button',{name:'New member',exact:true}).click();const labels=await page.getByLabel('Role',{exact:true}).locator('option').allTextContents();for(const name of ['Sales','Processing','Finance','Supervisor','Admin'])assert.ok(labels.includes(name));
  assert.deepEqual(errors,[]);console.log('PASS: team role choices, personal queue, lead claiming, processor acceptance, role-aware finance actions; no browser errors.');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
