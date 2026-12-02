// node _dm2.js --name "昵称" --sec <secUid> --text "文字" [--no-follow] [--keep]
// 安全版发私信：按昵称精确匹配会话 + 发前发后双重核对 + 顺手关注
const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;
function parseArgs(argv){const o={_:[]};for(let i=0;i<argv.length;i++){const a=argv[i];if(a.startsWith('--')){const k=a.slice(2);const v=argv[i+1]&&!argv[i+1].startsWith('--')?argv[++i]:true;o[k]=v;}else o._.push(a);}return o;}
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const norm=(s)=>(s||'').replace(/\s+/g,' ').trim();

(async()=>{
  const o = parseArgs(process.argv.slice(2));
  const name = o.name, sec = o.sec, text = o.text;
  if(!name || !sec || !text){console.log(JSON.stringify({ok:false,err:'missing --name/--sec/--text'}));process.exit(1);}
  const out = (x)=>{console.log(JSON.stringify(x));};

  // 1. 开目标主页
  const url = `https://www.douyin.com/user/${sec}`;
  const nr = await fetch(`${BASE}/json/new?${encodeURIComponent(url)}`, {method:'PUT'});
  const tab = await nr.json();
  const targetId = tab.id;
  await sleep(5000);

  const ws=new WebSocket(tab.webSocketDebuggerUrl);
  const pending=new Map(); let id=0;
  const send=(method,params={})=>new Promise((res,rej)=>{const mid=++id;pending.set(mid,{res,rej});ws.send(JSON.stringify({id:mid,method,params}));});
  ws.onmessage=(ev)=>{let m;try{m=JSON.parse(ev.data);}catch{return;}if(m.id&&pending.has(m.id)){const{res,rej}=pending.get(m.id);pending.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result);}};
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=()=>rej(new Error('ws error'));});
  const ev=(expr)=>send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});
  const val=async(expr)=>{const r=await ev(expr);return r.result?r.result.value:undefined;};
  const mouse=async(x,y)=>{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});};
  const closeTab=async()=>{try{await fetch(`${BASE}/json/close/${targetId}`);}catch{}};
  const done=(obj)=>{out(obj);try{ws.close();}catch{};process.exit(0);};

  await send('Page.bringToFront'); await sleep(500);

  // 2. 核主页昵称（以主页 h1 为准，昵称可能带 emoji，外部传的 name 只做宽松校验）
  const pageName = norm(await val(`(document.querySelector('h1')||{}).innerText||''`));
  if(!pageName){await closeTab();done({ok:false,stage:'page',err:'no h1 name'});}
  const strip = (s)=>(s||'').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}]/gu,'').replace(/[\u4e00-\u9fa5A-Za-z0-9]/g,'').length===0;
  // 去掉 emoji 后比对核心文字，避免昵称里的 emoji 造成误判
  const core = (s)=>(s||'').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{1F1E6}-\u{1F1FF}]/gu,'').replace(/\s+/g,'').trim();
  if(core(pageName)!==core(name)){await closeTab();done({ok:false,stage:'page',err:`name mismatch page=${pageName} want=${name}`});}

  // 3. 关注
  let followed = null;
  if(!o['no-follow']){
    const fb = await val(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>/^(关注|已关注|互相关注|回关)$/.test((e.innerText||'').trim())&&e.getBoundingClientRect().width>0);if(!b)return null;const r=b.getBoundingClientRect();return JSON.stringify({t:b.innerText.trim(),x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)});})()`);
    if(fb){
      const f = JSON.parse(fb);
      if(f.t === '关注'){
        await mouse(f.x,f.y); await sleep(1200);
        const after = norm(await val(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>/^(关注|已关注|互相关注|回关)$/.test((e.innerText||'').trim())&&e.getBoundingClientRect().width>0);return b?b.innerText.trim():'';})()`));
        followed = (after === '已关注' || after === '互相关注') ? 'ok' : `failed:${after}`;
      } else { followed = 'already'; }
    } else { followed = 'nobtn'; }
  }

  // 4. 点私信
  const db = await val(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>(e.innerText||'').trim()==='私信'&&e.getBoundingClientRect().width>60);if(!b)return null;const r=b.getBoundingClientRect();return JSON.stringify({x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)});})()`);
  if(!db){await closeTab();done({ok:false,stage:'dmbtn',err:'no 私信 button',followed});}
  const d = JSON.parse(db);
  await mouse(d.x,d.y);
  await sleep(2500);

  // 5. 等弹窗
  let hasDialog = false;
  for(let i=0;i<10;i++){
    hasDialog = await val(`!!document.querySelector('[data-e2e=im-dialog]')`);
    if(hasDialog) break;
    await sleep(600);
  }
  if(!hasDialog){await closeTab();done({ok:false,stage:'dialog',err:'no im-dialog',followed});}

  // 6. 弹窗默认可能停在别的会话（最近排序），一律从会话列表按昵称 core 精确点一次目标
  const coreDef = `const core=(s)=>(s||'').replace(/[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{FE0F}\\u{200D}\\u{20E3}\\u{2B00}-\\u{2BFF}\\u{2190}-\\u{21FF}\\u{1F1E6}-\\u{1F1FF}]/gu,'').replace(/\\s+/g,'').trim();`;
  const getHdr = `(()=>{${coreDef}const d=document.querySelector('[data-e2e=im-dialog]');const h=d&&d.querySelector('[class*=ChatHeaderinfoContainer]');const raw=h?h.innerText:'';const first=(raw||'').split('\\n')[0];return JSON.stringify({raw, core:core(first)});})()`;
  const wantCore = core(name);
  const itemJs = `(()=>{${coreDef}const d=document.querySelector('[data-e2e=im-dialog]');const items=[...d.querySelectorAll('[class*=ConversationItemwrapper]')];const want=${JSON.stringify(wantCore)};const hit=items.find(el=>{const t=el.querySelector('[class*=ConversationItemtitleWrapper]');const n=t?t.innerText:(el.innerText||'');return core(n)===want||core(n).startsWith(want);});if(!hit)return null;const r=hit.getBoundingClientRect();return JSON.stringify({x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),n:hit.innerText.slice(0,20)});})()`;
  let item=null;
  for(let i=0;i<6;i++){item=await val(itemJs);if(item)break;await sleep(500);}
  if(!item){await closeTab();done({ok:false,stage:'thread',err:'no matching conversation item',want:name,followed});}
  const it=JSON.parse(item);
  await mouse(it.x,it.y); await sleep(2200);

  // 7. 最终核右栏会话昵称：header 第一行 core 比对
  let hdrObj = {raw:'',core:''}, hdr='';
  for(let i=0;i<10;i++){
    hdrObj = JSON.parse(await val(getHdr)||'{"raw":"","core":""}');
    hdr = hdrObj.raw;
    if(hdrObj.core===wantCore) break;
    await sleep(500);
  }
  if(hdrObj.core!==wantCore){
    await closeTab();done({ok:false,stage:'header',err:`header mismatch header=${hdr} want=${name} clicked=${it.n}`,followed});
  }

  // 8. 找输入框和发送按钮
  const ui = await val(`(()=>{const d=document.querySelector('[data-e2e=im-dialog]');const ed=d.querySelector('[contenteditable=true]');const c=d.querySelector('div[class*=messageMsgInputinputAction]');if(!ed||!c)return null;const er=ed.getBoundingClientRect();const svgs=[...c.querySelectorAll('svg')];if(!svgs.length)return null;const s=svgs[svgs.length-1].getBoundingClientRect();return JSON.stringify({ex:Math.round(er.x+er.width/2),ey:Math.round(er.y+er.height/2),sx:Math.round(s.x+s.width/2),sy:Math.round(s.y+s.height/2)});})()`);
  if(!ui){await closeTab();done({ok:false,stage:'ui',err:'no editor/send',header:hdr,followed});}
  const u = JSON.parse(ui);

  // 9. 输入并发送
  await mouse(u.ex,u.ey); await sleep(400);
  await send('Input.insertText',{text});
  await sleep(500);
  const typed = norm(await val(`(()=>{const d=document.querySelector('[data-e2e=im-dialog]');const ed=d.querySelector('[contenteditable=true]');return ed?ed.innerText:'';})()`));
  if(!typed){await closeTab();done({ok:false,stage:'type',err:'type failed',header:hdr,followed});}

  await mouse(u.sx,u.sy);
  await sleep(2500);

  // 10. 核验：会话全文里是否出现我发的原文 + 系统提示
  const listTxt = norm(await val(`(()=>{const d=document.querySelector('[data-e2e=im-dialog]');const l=d.querySelector('[class*=messageMessageListlist]');return l?l.innerText:'';})()`));
  const left = await val(`(()=>{const d=document.querySelector('[data-e2e=im-dialog]');const ed=d.querySelector('[contenteditable=true]');return ed?ed.innerText.trim().length:-1;})()`);

  let blocked = null;
  if(listTxt.includes('陌生人不可私信')) blocked = 'stranger-blocked';
  else if(listTxt.includes('已达上限')) blocked = 'limit';

  const appear = listTxt.includes(norm(text));
  const sentOk = appear && !blocked;
  await sleep(200);
  await closeTab();
  done({ok:sentOk, appear, blocked, name:pageName, followed, header:hdr, leftInBox:left, text});
})().catch(e=>{console.log(JSON.stringify({ok:false,err:'EXC '+e.message}));process.exit(1);});
