// 抖音私信监视器 v2：只读不点。只看会话项里的"昵称+最后一句正文"，剔除时间戳/读屏标签等噪声。
// 有人真回话 → 某会话的最后一句正文变了 → 触发退出并打印。时间戳从"刚刚"变"8分钟前"不会触发。
// 用法: node tools/watch-dm2.js [--interval 5000] [--timeout 1200000] [--once] [--port 9222]
const http = require('http');
const args = process.argv.slice(2);
function arg(name, def) { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; }
const INTERVAL = Number(arg('interval', 5000));
const TIMEOUT = Number(arg('timeout', 1200000));
const ONCE = args.includes('--once');
const PORT = Number(arg('port', 9222));

function getJSON(path) {
  return new Promise((res, rej) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path, timeout: 4000 }, (r) => {
      let b = ''; r.on('data', (d) => (b += d));
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    });
    req.on('error', rej);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}
async function pickTarget() {
  const list = await getJSON('/json/list');
  const pages = list.filter((t) => t.type === 'page' && t.url.includes('douyin.com'));
  const chat = pages.find((p) => p.url.includes('/chat'));
  return chat || null; // 没有就返回 null，主循环等它回来，不退出
}
function cdpSend(wsUrl, method, params) {
  const WebSocket = globalThis.WebSocket;
  return new Promise((res, rej) => {
    const ws = new WebSocket(wsUrl);
    const id = Math.floor(Math.random() * 1e9);
    const t = setTimeout(() => { try { ws.close(); } catch {} rej(new Error('cdp timeout')); }, 8000);
    ws.onopen = () => ws.send(JSON.stringify({ id, method, params: params || {} }));
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.id !== id) return;
      clearTimeout(t); try { ws.close(); } catch {}
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    };
    ws.onerror = () => { clearTimeout(t); rej(new Error('ws error')); };
  });
}
// 读每个会话项的昵称 + 正文，剔除时间戳
const READ_JS = `(() => {
  const strip = (s) => (s||'').replace(/\\s+/g,' ')
    .replace(/(\\d+分钟前|\\d+小时前|刚刚|昨天\\s*\\d{1,2}:\\d{2}|前天|星期[一二三四五六日]|周[一二三四五六日]|\\d{1,2}月\\d{1,2}日|\\d{1,2}:\\d{2})/g,'')
    .replace(/\\s+/g,' ').trim();
  const items = [...document.querySelectorAll('[class*=ConversationItemwrapper]')]
    .map(el => strip(el.innerText)).filter(Boolean);
  return JSON.stringify({ hidden: document.hidden, items });
})()`;
function fingerprint(text) {
  const items = JSON.parse(text).items.join('||');
  let h = 0; for (let i = 0; i < items.length; i++) h = (h * 31 + items.charCodeAt(i)) | 0;
  return h + ':' + items.length;
}
(async () => {
  const started = Date.now(); let wsUrl = null, last = null;
  let round = 0;
  while (Date.now() - started < TIMEOUT) {
    round++;
    try {
      const target = await pickTarget();
      if (!target) {
        if (round % 12 === 0) console.error(`heartbeat round=${round} no-chat-page`);
        await new Promise((r) => setTimeout(r, INTERVAL));
        continue;
      }
      const useUrl = target.webSocketDebuggerUrl;
      if (useUrl !== wsUrl) { wsUrl = useUrl; last = null; } // 新页面/重载，重置基线
      const r = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: READ_JS, returnByValue: true, awaitPromise: false });
      const val = r && r.result && r.result.value;
      if (typeof val === 'string') {
        const fp = fingerprint(val), data = JSON.parse(val);
        // 空 items = 页面没加载好/标签被切走，忽略，不更新指纹也不报变化
        if (data.items.length === 0) {
          if (round % 12 === 0) console.error(`heartbeat round=${round} empty`);
        }
        else if (last === null) { last = fp; if (ONCE) { console.log(val); process.exit(0); } }
        else if (fp !== last) {
          console.log(JSON.stringify({ event: 'changed', round, at: new Date().toISOString(), hidden: data.hidden, items: data.items.slice(0, 6) }));
          process.exit(0);
        } else if (round % 12 === 0) console.error(`heartbeat round=${round} hidden=${data.hidden}`);
      }
    } catch (e) {
      console.error(`round ${round} ERR: ${e.message}`);
      wsUrl = null; last = null;
    }
    await new Promise((r) => setTimeout(r, INTERVAL));
  }
  console.log(JSON.stringify({ event: 'timeout', rounds: round, at: new Date().toISOString() }));
  process.exit(0);
})();
