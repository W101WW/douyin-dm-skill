// 用法: node tools/say.js "要发的文字"
// 自动读编辑器/发送按钮坐标 -> 点击 -> insertText -> 点发送 -> 校验编辑器清空
const http = require('http');
const fs = require('fs');
const PORT = 9222;

function getJSON(path) {
  return new Promise((res, rej) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path, timeout: 4000 }, (r) => {
      let b = '';
      r.on('data', (d) => (b += d));
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    });
    req.on('error', rej);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

async function pickTarget() {
  const list = await getJSON('/json/list');
  const pages = list.filter((t) => t.type === 'page' && t.url.includes('douyin.com'));
  if (!pages.length) throw new Error('no douyin page');
  return pages.find((p) => p.url.includes('/chat')) || pages[0];
}

function cdpSend(wsUrl, method, params) {
  const WS = globalThis.WebSocket;
  return new Promise((res, rej) => {
    const ws = new WS(wsUrl);
    let id = 0;
    const pend = new Map();
    ws.onopen = () => {
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
      };
      const myId = ++id;
      pend.set(myId, (m) => { ws.close(); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); });
      ws.send(JSON.stringify({ id: myId, method, params: params || {} }));
    };
    ws.onerror = (e) => rej(new Error('ws error'));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const text = process.argv.slice(2).join(' ');
  if (!text) { console.error('no text'); process.exit(1); }
  const t = await pickTarget();
  const ws = t.webSocketDebuggerUrl;
  const ev = (expr) => cdpSend(ws, 'Runtime.evaluate', { expression: expr, returnByValue: true });
  const mouse = (type, x, y) => cdpSend(ws, 'Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });

  await cdpSend(ws, 'Page.bringToFront');
  await sleep(300);
  const geo = await ev(`(()=>{const ed=document.querySelector('[contenteditable=true]');
    const c=document.querySelector('div[class*=messageMsgInputinputAction]');
    if(!ed||!c) return 'NOUI';
    const er=ed.getBoundingClientRect(), svgs=[...c.querySelectorAll('svg')];
    if(!svgs.length) return 'NOSVG';
    const s=svgs[svgs.length-1].getBoundingClientRect();
    return JSON.stringify({ex:Math.round(er.x+er.width/2),ey:Math.round(er.y+er.height/2),sx:Math.round(s.x+s.width/2),sy:Math.round(s.y+s.height/2)});})()`);
  const g = geo.result && geo.result.value;
  if (!g || g === 'NOUI' || g === 'NOSVG') { console.log(JSON.stringify({ ok: false, err: g || 'novalue' })); process.exit(2); }
  const { ex, ey, sx, sy } = JSON.parse(g);

  await mouse('mouseMoved', ex, ey); await mouse('mousePressed', ex, ey); await mouse('mouseReleased', ex, ey);
  await sleep(300);
  await cdpSend(ws, 'Input.insertText', { text });
  await sleep(400);
  const before = await ev(`(document.querySelector('[contenteditable=true]').innerText||'').trim()`);
  const typed = before.result && before.result.value;
  if (!typed || typed.length < 2) { console.log(JSON.stringify({ ok: false, err: 'type failed', typed })); process.exit(3); }

  await mouse('mouseMoved', sx, sy); await mouse('mousePressed', sx, sy); await mouse('mouseReleased', sx, sy);
  await sleep(1500);
  const after = await ev(`(document.querySelector('[contenteditable=true]').innerText||'').trim().length`);
  const left = after.result && after.result.value;
  console.log(JSON.stringify({ ok: left === 1 || left === 0, sent: text, leftInBox: left }));
  process.exit(left === 1 || left === 0 ? 0 : 4);
})();
