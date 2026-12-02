// 自愈版私信监视器：Edge/端口掉了自己重启，chat 页没了自己重开，只读会话正文，有人回话就退出叫醒我。
// node tools/watch-daemon.js [--interval 5000] [--timeout 86400000]
const http = require('http');
const { spawn } = require('child_process');
const args = process.argv.slice(2);
function arg(n, d) { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; }
const INTERVAL = Number(arg('interval', 5000));
const TIMEOUT = Number(arg('timeout', 86400000));
const PORT = 9222;
const path = require('path');
const EDGE = process.env.DOUYIN_EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PROFILE = process.env.DOUYIN_EDGE_PROFILE || path.join(__dirname, 'edge-profile');
const EDGE_ARGS = ['--remote-debugging-port=9222', `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check'];
const CHAT = 'https://www.douyin.com/chat?isPopup=1';

function req(method, path, body) {
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, timeout: 4000, headers: body ? { 'Content-Type': 'application/json' } : {} }, (resp) => {
      let b = ''; resp.on('data', (d) => (b += d)); resp.on('end', () => { try { res(JSON.parse(b)); } catch { res(b); } });
    });
    r.on('error', rej); r.on('timeout', () => r.destroy(new Error('timeout')));
    if (body) r.write(typeof body === 'string' ? body : JSON.stringify(body));
    r.end();
  });
}
async function portOK() { try { await req('GET', '/json/version'); return true; } catch { return false; } }
async function restartEdge() {
  console.error('edge down -> restarting');
  try { spawn(EDGE, EDGE_ARGS, { detached: true, stdio: 'ignore' }).unref(); } catch (e) { console.error('spawn ERR ' + e.message); }
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 1000)); if (await portOK()) { console.error('edge up'); return true; } }
  return false;
}
async function ensureChat() {
  const list = await req('GET', '/json/list');
  if (list.some(t => t.type === 'page' && t.url.includes('/chat'))) return true;
  await req('PUT', '/json/new?' + encodeURIComponent(CHAT));
  console.error('chat page opened');
  return true;
}
function cdp(wsUrl, expression) {
  const WebSocket = globalThis.WebSocket;
  return new Promise((res, rej) => {
    const ws = new WebSocket(wsUrl), id = Math.floor(Math.random() * 1e9);
    const t = setTimeout(() => { try { ws.close(); } catch {} rej(new Error('cdp timeout')); }, 6000);
    ws.onopen = () => ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: false } }));
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.id !== id) return; clearTimeout(t); try { ws.close(); } catch {} m.error ? rej(new Error(m.error.message)) : res(m.result); };
    ws.onerror = () => { clearTimeout(t); rej(new Error('ws error')); };
  });
}
const READ = `(() => {
  const strip=(s)=>(s||'').replace(/\\s+/g,' ').replace(/(\\d+分钟前|\\d+小时前|刚刚|昨天\\s*\\d{1,2}:\\d{2}|前天|\\d{1,2}:\\d{2})/g,'').replace(/\\s+/g,' ').trim();
  const items=[...document.querySelectorAll('[class*=ConversationItemwrapper]')].map(el=>strip(el.innerText)).filter(s=>s&&!/火花|对方回复或关注你之前|分享\\[视频\\]/.test(s));
  return JSON.stringify(items);
})()`;
function fp(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h + ':' + s.length; }
(async () => {
  const started = Date.now(); let last = null, round = 0, fails = 0;
  while (Date.now() - started < TIMEOUT) {
    round++;
    try {
      if (!(await portOK())) { if (!(await restartEdge())) { await new Promise(r => setTimeout(r, 5000)); continue; } last = null; }
      await ensureChat();
      const list = await req('GET', '/json/list');
      const chat = list.find(t => t.type === 'page' && t.url.includes('/chat'));
      if (!chat) { last = null; await new Promise(r => setTimeout(r, INTERVAL)); continue; }
      const r = await cdp(chat.webSocketDebuggerUrl, READ);
      const items = JSON.parse((r && r.result && r.result.value) || '[]');
      if (!items.length) { last = null; await new Promise(res => setTimeout(res, INTERVAL)); continue; }
      const sig = fp(items.join('||'));
      fails = 0;
      if (last === null) last = sig;
      else if (sig !== last) { console.log(JSON.stringify({ event: 'changed', round, at: new Date().toISOString(), items: items.slice(0, 6) })); process.exit(0); }
      if (round % 60 === 0) console.error(`heartbeat round=${round}`);
    } catch (e) {
      fails++; console.error(`round ${round} ERR ${e.message}`);
      if (fails >= 4) { last = null; fails = 0; } // 连续失败，重置基线并尝试重启
    }
    await new Promise(r => setTimeout(r, INTERVAL));
  }
  console.log(JSON.stringify({ event: 'timeout', rounds: round, at: new Date().toISOString() }));
})();
