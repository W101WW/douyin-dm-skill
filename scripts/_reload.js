const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const key = process.argv[2];
  const list = await (await fetch(`${BASE}/json/list`)).json();
  const p = list.find(t=>t.url.includes(key));
  const ws=new WebSocket(p.webSocketDebuggerUrl);
  const pending=new Map(); let id=0;
  const send=(m,pa={})=>new Promise((res,rej)=>{const mid=++id;pending.set(mid,{res,rej});ws.send(JSON.stringify({id:mid,method:m,params:pa}));});
  ws.onmessage=(ev)=>{let m;try{m=JSON.parse(ev.data);}catch{return;}if(m.id&&pending.has(m.id)){const{res,rej}=pending.get(m.id);pending.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result);}};
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=()=>rej(new Error('ws error'));});
  const val=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.result?r.result.value:undefined;};
  await send('Page.bringToFront');
  await send('Page.reload',{ignoreCache:false});
  for(let i=0;i<20;i++){
    await sleep(1500);
    const st = await val(`JSON.stringify({r:document.readyState, c:!!document.querySelector('[class*=comment-input-container]'), items:document.querySelectorAll('[data-e2e=comment-item]').length, h:document.body.scrollHeight})`);
    console.log(i, st);
    if(st && st.includes('"c":true')) break;
  }
  ws.close(); process.exit(0);
})().catch(e=>{console.log('ERR '+e.message);process.exit(1);});
