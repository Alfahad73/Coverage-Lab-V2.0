import {spawn} from 'node:child_process';
import {existsSync,writeFileSync,readFileSync,openSync,closeSync,unlinkSync,mkdirSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';

process.chdir(fileURLToPath(new URL('./coverage-lab/',import.meta.url)));
mkdirSync('data',{recursive:true});
const base='http://127.0.0.1:8505';
const lock='data/local-session.pid';
function isRunning(pid) {
  if(!Number.isInteger(pid)||pid<=0)return false;
  try {process.kill(pid,0);return true}catch{return false}
}
const owner=()=>existsSync(lock)?Number(readFileSync(lock,'utf8')):0;
const stopFile=pid=>'data/stop-'+pid;
const ready=async()=>{
  try{
    const r=await fetch(base+'/api/stations',{redirect:'error',signal:AbortSignal.timeout(1500)});
    if(r.status===401){const gate=await fetch(base+'/api/access/status',{redirect:'error',signal:AbortSignal.timeout(1500)});return gate.ok&&(await gate.json()).enabled===true}
    return r.ok && Array.isArray((await r.json()).stations);
  }catch{return false}
};
const command=process.argv[2];
if(command==='run'){
  writeFileSync(lock,String(process.pid),{flag:'wx'});
  const flag=stopFile(process.pid);
  if(existsSync(flag))unlinkSync(flag);
  process.on('exit',()=>{
    if(owner()===process.pid)unlinkSync(lock);
    if(existsSync(flag))unlinkSync(flag);
  });
  process.env.BIND='127.0.0.1';
  process.env.PORT='8505';
  process.env.DEMO='off';
  if(existsSync('.env'))process.loadEnvFile('.env');
  process.env.DATA_DIR ||= './data';
  await import('./coverage-lab/src/main.ts');
  const timer=setInterval(()=>{
    if(existsSync(flag)){
      clearInterval(timer);
      process.emit('SIGINT');
    }
  },750);
  timer.unref();
}else if(command==='start'){
  if(await ready()) {console.log('Coverage Lab is running at '+base);process.exit(0)}
  if(isRunning(owner()))throw Error('Local session already starting. Try again in a few seconds.');
  if(existsSync(lock))unlinkSync(lock);
  const probe=createServer();
  await new Promise((resolve,reject)=>probe.once('error',reject).listen(8505,'127.0.0.1',()=>probe.close(resolve)));
  const fd=openSync('data/session.log','w');
  const proc=spawn(process.execPath,[fileURLToPath(import.meta.url),'run'],{
    cwd:process.cwd(),stdio:['ignore',fd,fd],detached:true,windowsHide:true
  });
  proc.unref();
  closeSync(fd);
  for(let i=0;i<35;i++){
    await delay(350);
    if(proc.exitCode!==null)break;
    if(owner()===proc.pid && await ready()) {console.log('Coverage Lab started at '+base);process.exit(0)}
  }
  throw Error('Could not start. Check coverage-lab/data/session.log.');
}else if(command==='stop'){
  const pid=owner();
  if(!isRunning(pid)) {console.log('No active session started by this launcher.');process.exit(0)}
  writeFileSync(stopFile(pid),'stop');
  for(let i=0;i<90;i++){
    await delay(400);
    if(!isRunning(pid)){console.log('Recording stopped. History retained.');process.exit(0)}
  }
  throw Error('Check coverage-lab/data/session.log. The process has not exited.');
}else{ console.log('node control.mjs start | stop') }
