// node _click.js x y [--url substr] [--idx n]
const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;
function parseArgs(argv){const o={_:[]};for(let i=0;i<argv.length;i++){const a=argv[i];if(a.startsWith('--')){const k=a.slice(2);const v=argv[i+1]&&!argv[i+1].startsWith('--')?argv[++i]:true;o[k]=v;}else o._.push(a);}return o;}
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const o = parseArgs(process.argv.slice(2));
  const x = Number(o._[0]), y = Number(o._[1]);
  const list = await (await fetch(`${BASE}/json/list`)).json();
  const pages = list.filter(t=>t.type==='page'&&t.webSocketDebuggerUrl);
  let p=null;
  if(o.url) p=pages.find(v=>v.url.includes(o.url));
  if(!p && o.idx!==undefined) p=pages[Number(o.idx)];
  if(!p) p=pages[0];
  if(!p){console.log('ERR: no page');process.exit(1);}
  const ws=new WebSocket(p.webSocketDebuggerUrl);
  const pending=new Map(); let id=0;
  const send=(method,params={})=>new Promise((res,rej)=>{const mid=++id;pending.set(mid,{res,rej});ws.send(JSON.stringify({id:mid,method,params}));});
  ws.onmessage=(ev)=>{let m;try{m=JSON.parse(ev.data);}catch{return;}if(m.id&&pending.has(m.id)){const{res,rej}=pending.get(m.id);pending.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result);}};
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=()=>rej(new Error('ws error'));});
  await send('Page.bringToFront');
  await sleep(400);
  const mouse=(type,xx,yy)=>send('Input.dispatchMouseEvent',{type,x:xx,y:yy,button:type==='mouseMoved'?'none':'left',clickCount:1});
  await mouse('mouseMoved',x,y); await sleep(80);
  await mouse('mousePressed',x,y); await sleep(60);
  await mouse('mouseReleased',x,y);
  await sleep(800);
  ws.close();
  console.log(JSON.stringify({clicked:[x,y],url:p.url}));
  process.exit(0);
})().catch(e=>{console.log('ERR: '+e.message);process.exit(1);});
