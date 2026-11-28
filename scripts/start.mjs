import{spawn}from'node:child_process';import{fileURLToPath}from'node:url';
const services=['server','processing'];let stopping=false;const children=services.map(name=>spawn(process.execPath,['dist/index.js'],{cwd:fileURLToPath(new URL('../'+name+'/',import.meta.url)),env:process.env,stdio:'inherit'}));
function stop(){if(stopping)return;stopping=true;for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,stop);for(const child of children){child.on('error',err=>{console.error(err);process.exitCode=1;stop();});child.on('exit',code=>{if(!stopping){process.exitCode=code||1;stop();}});}
