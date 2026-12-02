// node _cmt4.js <url片段> "<评论文字>" [--dry] [--no-fav]
// 已验证的评论流程：滚到输入条 → dispatch 展开 → 真鼠标点编辑器 → CDP Input.insertText → Enter → 回读核验（必须非空）→ 收藏视频
const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const key = process.argv[2];
  const text = process.argv[3];
  const dry = process.argv.includes('--dry');
  const noFav = process.argv.includes('--no-fav');
  if(!key||!text){console.log(JSON.stringify({ok:false,err:'usage: _cmt4.js <url片段> "<文字>" [--dry] [--no-fav]'}));process.exit(1);}
  const list = await (await fetch(`${BASE}/json/list`)).json();
  const p = list.find(t=>t.url.includes(key));
  if(!p){console.log(JSON.stringify({ok:false,err:'no tab'}));process.exit(1);}
  const ws=new WebSocket(p.webSocketDebuggerUrl);
  const pending=new Map(); let id=0;
  const send=(m,pa={})=>new Promise((res,rej)=>{const mid=++id;pending.set(mid,{res,rej});ws.send(JSON.stringify({id:mid,method:m,params:pa}));});
  ws.onmessage=(ev)=>{let m;try{m=JSON.parse(ev.data);}catch{return;}if(m.id&&pending.has(m.id)){const{res,rej}=pending.get(m.id);pending.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result);}};
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=()=>rej(new Error('ws error'));});
  const val=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.result?r.result.value:undefined;};
  const mouse=async(x,y)=>{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});};
  const enter=async()=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});await sleep(80);await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});};
  const want = text.replace(/\s+/g,'');

  await send('Page.bringToFront'); await sleep(500);
  if(await val('document.hidden')){console.log(JSON.stringify({ok:false,err:'tab hidden'}));process.exit(2);}

  // 0. 记下当前视频，并暂停播放，防止自动连播把页面切走（收藏/评论会落到别的视频上）
  const startUrl = await val('location.href');
  await val(`(()=>{const v=document.querySelector('video');if(v){v.pause();}return 1;})()`);

  // 1. 把输入条滚进视口
  await val(`(async()=>{const c=[...document.querySelectorAll('div')].find(e=>(e.className||'').toString().includes('route-scroll-cont'));if(!c)return 'noc';const box=document.querySelector('[class*=comment-input-inner-container]');if(box){const r=box.getBoundingClientRect();c.scrollTop=Math.max(0,c.scrollTop+r.y-400);}else{c.scrollTop=400;}await new Promise(r=>setTimeout(r,900));return 'ok';})()`);
  await sleep(700);

  // 2. dispatch 展开输入框
  const opened = await val(`(async()=>{const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));if(document.querySelector('.public-DraftEditor-content'))return 'already';const c=document.querySelector('[class*=comment-input-inner-container]');if(!c)return 'nocontainer';const r=c.getBoundingClientRect();['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t=>{const E=t.startsWith('pointer')?PointerEvent:MouseEvent;c.dispatchEvent(new E(t,{bubbles:true,cancelable:true,clientX:r.x+r.width*0.3,clientY:r.y+r.height/2,pointerId:1}));});await sleep(1600);return document.querySelector('.public-DraftEditor-content')?'opened':'noeditor';})()`);
  if(opened==='nocontainer'||opened==='noeditor'){console.log(JSON.stringify({ok:false,stage:'open',raw:opened}));process.exit(1);}

  // 3. 真鼠标点编辑器
  const er = await val(`(()=>{const ed=document.querySelector('.public-DraftEditor-content');const r=ed.getBoundingClientRect();return JSON.stringify({x:Math.round(r.x+60),y:Math.round(r.y+r.height/2),len:ed.innerText.trim().length});})()`);
  const e=JSON.parse(er);
  await mouse(e.x,e.y); await sleep(500);
  if(!(await val(`(()=>{const ed=document.querySelector('.public-DraftEditor-content');return document.activeElement===ed;})()`))){
    await val(`(()=>{document.querySelector('.public-DraftEditor-content').focus();return 1;})()`); await sleep(300);
  }
  // 清掉可能残留的草稿
  if(e.len>0){ await val(`(()=>{const ed=document.querySelector('.public-DraftEditor-content');ed.focus();document.execCommand('selectAll');document.execCommand('delete');return 1;})()`); await sleep(300); }

  // 4. CDP 真输入
  await send('Input.insertText',{text});
  await sleep(800);
  const typed = ((await val(`(()=>{const ed=document.querySelector('.public-DraftEditor-content');return ed?ed.innerText.trim():'';})()`))||'');
  if(!typed.replace(/\s+/g,'').includes(want.slice(0,6))){
    console.log(JSON.stringify({ok:false,stage:'type',typed}));process.exit(3);
  }
  if(dry){console.log(JSON.stringify({ok:true,dry:true,typed}));process.exit(0);}

  // 5. Enter 发送
  await enter();
  await sleep(2800);

  // 6. 回读核验：必须找到我这条，且正文非空
  const check = await val(`(()=>{const it=[...document.querySelectorAll('[data-e2e=comment-item]')];const h=it.find(e=>{const t=(e.innerText||'').replace(/\\s+/g,'');return t.includes(${JSON.stringify(want)})&&t.includes('汇');});if(!h)return JSON.stringify({found:false});const t=h.innerText.replace(/\\s+/g,' ');return JSON.stringify({found:true,txt:t.slice(0,120),nonEmpty:t.replace(/\\s+/g,'').length>30});})()`);
  const c2 = JSON.parse(check||'{}');
  const left = await val(`(()=>{const ed=document.querySelector('.public-DraftEditor-content');return ed?ed.innerText.trim().length:-1;})()`);

  // 7. 收藏视频：底部动作条第 3 个按钮（点赞/评论/收藏/分享），用 data-e2e-state 判定
  let fav = 'skipped';
  if(!noFav){
    const st0 = await val(`(()=>{const e=document.querySelector('[data-e2e=video-player-collect]');return e?e.getAttribute('data-e2e-state'):'none';})()`);
    if(st0==='video-player-is-collected'){ fav='already'; }
    else {
      const url0 = await val('location.href');
      const fr = await val(`(()=>{const d=document.querySelector('[data-e2e=detail-video-info]');if(!d)return null;const rows=[...d.querySelectorAll('[class*=o2tLobnl]')];if(rows.length<3)return null;const icon=rows[2].querySelector('div');if(!icon)return null;const r=icon.getBoundingClientRect();return JSON.stringify({x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)});})()`);
      if(!fr){ fav='nobtn'; }
      else {
        const fpt=JSON.parse(fr);
        await mouse(fpt.x,fpt.y); await sleep(1800);
        const st1 = await val(`(()=>{const e=document.querySelector('[data-e2e=video-player-collect]');return e?e.getAttribute('data-e2e-state'):'none';})()`);
        const url1 = await val('location.href');
        if(url1!==url0) fav='switched'; // 页面切了视频，收藏的未必是这一条
        else fav = (st1==='video-player-is-collected')?'collected':'failed';
      }
    }
  }

  const endUrl = await val('location.href');
  console.log(JSON.stringify({ok:!!(c2.found && c2.nonEmpty)&&endUrl===startUrl,leftInBox:left,found:c2.found,nonEmpty:c2.nonEmpty,txt:c2.txt,fav,typed,urlChanged:endUrl!==startUrl}));
  ws.close(); process.exit(c2.found&&c2.nonEmpty?0:4);
})().catch(e=>{console.log(JSON.stringify({ok:false,err:'EXC '+e.message}));process.exit(1);});
