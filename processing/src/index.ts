import{SubmissionQueue}from'./queue.js';import{createProcessingApp}from'./app.js';
process.umask(0o077);if(!process.env.INTAKE_API_KEY||!process.env.PROCESSING_ADMIN_KEY)throw Error('Set INTAKE_API_KEY and PROCESSING_ADMIN_KEY before starting Application Processing.');
const q=new SubmissionQueue({database:process.env.PROCESSING_DB_PATH??'../data/processing.sqlite',crmUrl:process.env.CRM_API_URL??'http://127.0.0.1:8080',apiKey:process.env.INTAKE_API_KEY,adminKey:process.env.PROCESSING_ADMIN_KEY});
const timer=setInterval(()=>void q.drain().catch(console.error),1000);void q.drain().catch(console.error);
const server=createProcessingApp(q).listen(Number(process.env.PROCESSING_PORT??8090),process.env.HOST??'127.0.0.1',()=>console.log('Application Processing listening on '+(process.env.PROCESSING_PORT??8090)));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{clearInterval(timer);server.close(()=>{void q.drain().finally(()=>{q.close();process.exit(0);});});});
