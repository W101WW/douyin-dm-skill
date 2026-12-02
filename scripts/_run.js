// node _run.js <jsfile> [--url substr] [--idx n] [--timeout ms]
const fs = require('fs');
const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;
function parseArgs(argv){const o={_:[]};for(let i=0;i<argv.length;i++){const a=argv[i];if(a.startsWith('--')){const k=a.slice(2);const v=argv[i+1]&&!argv[i+1].startsWith('--')?argv[++i]:true;o[k]=v;}else o._.push(a);}return o;}
(async()=>{
  const o = parseArgs(process.argv.slice(2));
  const file = o._[0];
  const expr = fs.readFileSync(file,'utf8');
  const list = await (await fetch(`${BASE}/json/list`)).json();
  const pages = list.filter(t=>t.type==='page'&&t.webSocketDebuggerUrl);
  let p = null;
  if(o.url) p = pages.find(x=>x.url.includes(o.url));
  if(!p && o.idx!==undefined) p = pages[Number(o.idx)];
  if(!p) p = pages[0];
  if(!p){console.log('ERR: no page');process.exit(1);}
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  const pending = new Map(); let id=0;
  const send=(method,params={})=>new Promise((res,rej)=>{const mid=++id;pending.set(mid,{res,rej});ws.send(JSON.stringify({id:mid,method,params}));});
  ws.onmessage=(ev)=>{let m;try{m=JSON.parse(ev.data);}catch{return;}if(m.id&&pending.has(m.id)){const{res,rej}=pending.get(m.id);pending.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result);}};
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=()=>rej(new Error('ws error'));});
  const r = await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true,userGesture:true});
  ws.close();
  if(r.exceptionDetails) console.log('EXCEPTION: '+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description||r.exceptionDetails));
  else { const v=r.result.value; console.log(typeof v==='string'?v:JSON.stringify(v,null,1)); }
  process.exit(0);
})().catch(e=>{console.log('ERR: '+e.message);process.exit(1);});
