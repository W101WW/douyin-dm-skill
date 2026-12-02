// push-dm.js v3 —— 常驻守护：一条长连接、每秒读一次页面，变化立刻写文件
// 用法:
//   node tools/push-dm.js start     常驻（后台跑，Ctrl+C 停）
//   node tools/push-dm.js latest    读最近一条
//   node tools/push-dm.js tail 20   读最近 20 条
//   node tools/push-dm.js stop      停掉
// 不修改 watch-dm.js / say.js
const http = require('http');
const fs = require('fs');
const path = require('path');

const OUT = process.env.DOUYIN_PUSH_DIR || path.join(__dirname, 'push');
const FILE = path.join(OUT, 'inbox.jsonl');
const PIDFILE = path.join(OUT, 'daemon.pid');
const CDP_PORT = 9222;
const INTERVAL = Number(process.argv.includes('--interval') ? process.argv[process.argv.indexOf('--interval') + 1] : 1000);
const IDLE_MS = Number(process.argv.includes('--idle') ? process.argv[process.argv.indexOf('--idle') + 1] : 20 * 60 * 1000);

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const READ_JS = `JSON.stringify({hidden:document.hidden,lines:(document.body.innerText||'').split('\\n').slice(0,10),len:(document.body.innerText||'').length})`;

function cdpTargets() {
  return new Promise((res, rej) => {
    const req = http.get({ host: '127.0.0.1', port: CDP_PORT, path: '/json/list', timeout: 4000 }, (r) => {
      let b = '';
      r.on('data', (d) => (b += d));
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    });
    req.on('error', rej);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

function readLines(n) {
  if (!fs.existsSync(FILE)) return [];
  const all = fs.readFileSync(FILE, 'utf8').trim().split('\n').filter(Boolean);
  return all.slice(-n);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start() {
  fs.writeFileSync(PIDFILE, String(process.pid));
  const WS = globalThis.WebSocket;
  let ws = null, id = 0;
  const pend = new Map();

  const connect = async () => {
    const list = await cdpTargets();
    const pages = list.filter((t) => t.type === 'page' && t.url.includes('douyin.com'));
    if (!pages.length) throw new Error('no douyin page');
    const p = pages.find((x) => x.url.includes('/chat')) || pages[0];
    return new Promise((res, rej) => {
      const w = new WS(p.webSocketDebuggerUrl);
      w.onopen = () => {
        w.onmessage = (ev) => {
          const m = JSON.parse(ev.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        res(w);
      };
      w.onerror = () => rej(new Error('ws error'));
    });
  };

  const send = (method, params) => new Promise((res, rej) => {
    const myId = ++id;
    pend.set(myId, (m) => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
    ws.send(JSON.stringify({ id: myId, method, params: params || {} }));
  });

  ws = await connect();
  console.error('connected, watching every ' + INTERVAL + 'ms -> ' + FILE);

  let last = null;
  let rounds = 0;
  let lastChange = Date.now();
  for (;;) {
    rounds++;
    if (Date.now() - lastChange > IDLE_MS) {
      console.log(JSON.stringify({ event: 'idle-stop', idleMinutes: Math.round(IDLE_MS / 60000), at: new Date().toISOString() }));
      try { fs.unlinkSync(PIDFILE); } catch (e) {}
      process.exit(0);
    }
    try {
      const r = await send('Runtime.evaluate', { expression: READ_JS, returnByValue: true });
      const val = r && r.result && r.result.value;
      if (typeof val === 'string') {
        const data = JSON.parse(val);
        const fp = data.lines.slice(0, 6).join('|');
        if (last === null) { last = fp; }
        else if (fp !== last) {
          last = fp;
          lastChange = Date.now();
          const obj = { at: new Date().toISOString(), hidden: data.hidden, lines: data.lines };
          fs.appendFileSync(FILE, JSON.stringify(obj) + '\n');
          console.log(JSON.stringify({ event: 'pushed', at: obj.at, hidden: obj.hidden, lines: data.lines.slice(0, 6) }));
        }
      }
    } catch (e) {
      console.error('round ERR: ' + e.message);
      try { ws.close(); } catch (e2) {}
      await sleep(1000);
      try { ws = await connect(); last = null; console.error('reconnected'); } catch (e3) { console.error('reconnect failed: ' + e3.message); }
    }
    await sleep(INTERVAL);
  }
}

const cmd = process.argv[2] || 'start';
if (cmd === 'start') start().catch((e) => { console.error('FATAL ' + e.message); process.exit(2); });
else if (cmd === 'latest') console.log(readLines(1).join('\n') || '(empty)');
else if (cmd === 'tail') console.log(readLines(Number(process.argv[3] || 20)).join('\n'));
else if (cmd === 'stop') {
  try { const pid = Number(fs.readFileSync(PIDFILE, 'utf8')); process.kill(pid); console.log('killed ' + pid); }
  catch (e) { console.log('not running'); }
}
else console.log('usage: node tools/push-dm.js start|latest|tail N|stop');
