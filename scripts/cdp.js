// Minimal CDP client for Edge --remote-debugging-port=9222
// usage:
//   node cdp.js pages
//   node cdp.js eval "<js expr>" [--url substr] [--idx n] [--timeout ms]
const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;

function parseArgs(argv) {
  const out = { _: [], opts: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out.opts[k] = v;
    } else out._.push(a);
  }
  return out;
}

async function getPages() {
  const r = await fetch(`${BASE}/json/list`);
  const list = await r.json();
  return list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
}

function pickPage(pages, opts) {
  if (opts.url) {
    const p = pages.find((x) => x.url.includes(opts.url));
    if (p) return p;
  }
  if (opts.idx !== undefined) return pages[Number(opts.idx)];
  return pages[0];
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const listeners = [];
    let id = 0;
    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      } else if (msg.method) {
        listeners.forEach((fn) => fn(msg));
      }
    };
    ws.onopen = () =>
      resolve({
        send(method, params = {}) {
          const mid = ++id;
          return new Promise((res, rej) => {
            pending.set(mid, { res, rej });
            ws.send(JSON.stringify({ id: mid, method, params }));
          });
        },
        close: () => {
          try {
            ws.close();
          } catch {}
        },
        onEvent(fn) {
          listeners.push(fn);
        },
      });
    ws.onerror = () => reject(new Error('ws error'));
    ws.onclose = () => reject(new Error('ws closed before open'));
  });
}

async function main() {
  const { _, opts } = parseArgs(process.argv.slice(2));
  const cmd = _[0];
  const pages = await getPages();
  if (cmd === 'pages') {
    console.log(JSON.stringify(pages.map((p, i) => ({ i, title: p.title, url: p.url })), null, 2));
    return;
  }
  if (cmd === 'cdp') {
    const page = pickPage(pages, opts);
    if (!page) throw new Error('no page target');
    const method = _[1];
    const raw = _[2];
    let params = {};
    if (typeof raw === 'string' && raw.startsWith('@')) {
      params = JSON.parse(require('fs').readFileSync(raw.slice(1), 'utf8'));
    } else if (typeof raw === 'string' && raw.length) {
      params = JSON.parse(raw);
    }
    const c = await connect(page.webSocketDebuggerUrl);
    const r = await c.send(method, params);
    c.close();
    console.log(JSON.stringify(r).slice(0, 2000));
    return;
  }
  if (cmd === 'shot') {
    const page = pickPage(pages, opts);
    if (!page) throw new Error('no page target');
    const out = _[1] || 'shot.png';
    const c = await connect(page.webSocketDebuggerUrl);
    const r = await c.send('Page.captureScreenshot', { format: 'png' });
    c.close();
    require('fs').writeFileSync(out, Buffer.from(r.data, 'base64'));
    console.log('saved ' + out);
    return;
  }
  if (cmd !== 'eval') throw new Error('unknown cmd: ' + cmd);
  const page = pickPage(pages, opts);
  if (!page) throw new Error('no page target');
  const expr = _[1];
  const timeout = Number(opts.timeout || 30000);
  const c = await connect(page.webSocketDebuggerUrl);
  const r = await Promise.race([
    c.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout ' + timeout + 'ms')), timeout)),
  ]);
  c.close();
  if (r.exceptionDetails) {
    console.log('EXCEPTION: ' + JSON.stringify(r.exceptionDetails, null, 2));
  } else {
    const v = r.result.value;
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.log('ERR: ' + e.message);
    process.exit(1);
  });
