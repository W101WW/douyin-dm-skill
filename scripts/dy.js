// dy.js — 抖音网页端高层动作封装（一条命令做完一件事）
// 依赖 Edge: msedge --remote-debugging-port=9222 --user-data-dir=<你的 profile 目录>
//
// 用法:
//   node tools/dy.js snap
//   node tools/dy.js posts <sec_uid>
//   node tools/dy.js like <url>
//   node tools/dy.js comment <url> "<文本>"
//   node tools/dy.js dm <sec_uid> "<文本>"
const PORT = process.env.CDP_PORT || 9222;
const BASE = `http://127.0.0.1:${PORT}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPages() {
  const r = await fetch(`${BASE}/json/list`);
  const list = await r.json();
  return list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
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
      });
    ws.onerror = () => reject(new Error('ws error'));
    ws.onclose = () => reject(new Error('ws closed before open'));
  });
}

class P {
  constructor(c) {
    this.c = c;
  }
  async js(expr) {
    const r = await this.c.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (r.exceptionDetails) {
      const d =
        (r.exceptionDetails.exception && r.exceptionDetails.exception.description) ||
        JSON.stringify(r.exceptionDetails);
      throw new Error('JS: ' + String(d).split('\n')[0]);
    }
    return r.result.value;
  }
  async nav(url) {
    await this.c.send('Page.navigate', { url });
    // 不等 complete，等 DOM 能查就行，剩下靠具体元素轮询
    await this.waitFor('document.readyState !== "loading"', 20000, 150);
    // 导航后页面可能被挤到后台，重新提到前台，否则后续鼠标点击会被丢弃
    try {
      await this.c.send('Page.bringToFront');
    } catch {}
  }
  // 轮询到条件为真立刻返回，不傻等
  async waitFor(expr, timeout = 15000, interval = 250) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try {
        if (await this.js(expr)) return true;
      } catch {}
      await sleep(interval);
    }
    return false;
  }
  async rect(expr) {
    return await this.js(
      `(()=>{try{const el=${expr};if(!el)return null;const r=el.getBoundingClientRect();if(r.width===0&&r.height===0)return null;return {x:r.x+r.width/2,y:r.y+r.height/2,w:Math.round(r.width),h:Math.round(r.height)};}catch(e){return null;}})()`
    );
  }
  async click(x, y) {
    await this.c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await sleep(60);
    await this.c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(70);
    await this.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async clickEl(expr, { required = true, label = '' } = {}) {
    const r = await this.rect(expr);
    if (!r) {
      if (required) throw new Error('点不到元素 ' + (label || expr));
      return false;
    }
    await this.click(r.x, r.y);
    return true;
  }
  async type(text) {
    await this.c.send('Input.insertText', { text });
  }
  async enter() {
    await this.c.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
      text: '\r',
      unmodifiedText: '\r',
    });
    await this.c.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    });
  }
}

// ── 元素表达式片段 ────────────────────────────────────────────────
const EXP = {
  commentTab: `[...document.querySelectorAll('div,span')].filter(e=>{const t=(e.innerText||'').trim();return /^评论\\(\\d+\\)$/.test(t)&&e.children.length===0&&e.offsetWidth>0;})[0]`,
  commentCount: `(()=>{const m=(document.body.innerText||'').match(/评论\\((\\d+)\\)/);return m?Number(m[1]):-1;})()`,
  editor: `document.querySelector('[contenteditable="true"]')`,
  inputContainer: `document.querySelector('.comment-input-container') || document.querySelector('.comment-input-inner-container')`,
  digg: `document.querySelector('[data-e2e="video-player-digg"]')`,
  // 已赞的 class 里会多出 Fw5w6T_O；但状态是异步拉回来的，必须等稳定再判断
  diggLiked: `(()=>{const d=document.querySelector('[data-e2e="video-player-digg"]');if(!d)return null;return /Fw5w6T_O/.test(d.className.toString());})()`,
  dmBtn: `[...document.querySelectorAll('div,button,span')].filter(e=>(e.innerText||'').trim()==='私信'&&e.offsetWidth>0).pop()`,
  dmDialog: `document.querySelector('[data-e2e="im-dialog"]')`,
  dmEditor: `(()=>{const d=document.querySelector('[data-e2e="im-dialog"]');return d?d.querySelector('[contenteditable="true"]'):null;})()`,
  // 发送条里最后一个 svg 才是发送（前一个是表情）
  dmSend: `(()=>{const d=document.querySelector('[data-e2e="im-dialog"]');if(!d)return null;const bar=[...d.querySelectorAll('div')].filter(e=>/messageMsgInputinputAction/.test(e.className.toString()))[0];if(!bar)return null;const svgs=bar.querySelectorAll('svg');return svgs[svgs.length-1]||null;})()`,
  postList: `[...document.querySelectorAll('[data-e2e="user-post-list"] li a[href]')].map(a=>a.href)`,
};

// ── 动作 ──────────────────────────────────────────────────────────

async function doComment(p, url, text) {
  await p.nav(url);
  if (!(await p.waitFor(`!!(${EXP.commentTab})`, 20000))) throw new Error('评论区 tab 没出现');
  const before = await p.js(EXP.commentCount);
  await p.clickEl(EXP.commentTab, { label: '评论 tab' });
  // 输入条有时要先滚到底才渲染
  await p.waitFor(`${EXP.inputContainer} || ${EXP.editor}`, 4000);
  if (!(await p.rect(EXP.inputContainer)) && !(await p.rect(EXP.editor))) {
    await p.js('window.scrollTo(0, 9999)');
    await p.waitFor(`${EXP.inputContainer} || ${EXP.editor}`, 6000);
  }
  const box = (await p.rect(EXP.inputContainer)) || (await p.rect(EXP.editor));
  if (!box) throw new Error('找不到评论输入框');
  await p.click(box.x, box.y);
  const focused = await p.waitFor(
    `document.activeElement && /public-DraftEditor-content/.test(document.activeElement.className.toString())`,
    6000
  );
  if (!focused) throw new Error('输入框没拿到焦点（Draft.js 没起来）');
  await p.type(text);
  await sleep(400);
  await p.enter();
  const ok = await p.waitFor(`${EXP.commentCount} > ${before < 0 ? 0 : before}`, 12000);
  const after = await p.js(EXP.commentCount);
  return { ok, before, after };
}

async function doLike(p, url) {
  await p.nav(url);
  if (!(await p.waitFor(`!!(${EXP.digg})`, 20000))) throw new Error('点赞按钮没出现');
  // 等状态从服务端同步回来：至少 1.2 秒，且连续三次读到相同值才算稳
  let prev = null;
  let same = 0;
  let liked = null;
  const t0 = Date.now();
  for (let i = 0; i < 24; i++) {
    liked = await p.js(EXP.diggLiked);
    if (liked !== null && liked === prev) same++;
    else same = 0;
    prev = liked;
    if (same >= 2 && Date.now() - t0 > 3000) break;
    await sleep(350);
  }
  if (liked === null) throw new Error('点赞状态读不出来（aria-label 没渲染）');
  if (liked === true) return { ok: true, already: true };
  await p.clickEl(EXP.digg, { label: '点赞按钮' });
  const ok = await p.waitFor(`${EXP.diggLiked} === true`, 8000);
  return { ok, already: false };
}

async function doDm(p, secuid, text) {
  await p.nav('https://www.douyin.com/user/' + secuid);
  if (!(await p.waitFor(`!!(${EXP.dmBtn})`, 20000))) throw new Error('主页没出现私信按钮');
  await p.clickEl(EXP.dmBtn, { label: '私信按钮' });
  if (!(await p.waitFor(`!!(${EXP.dmEditor})`, 10000))) throw new Error('私信弹窗没出来');
  await p.clickEl(EXP.dmEditor, { label: '私信输入框' });
  await p.waitFor(
    `document.activeElement && /public-DraftEditor/.test(document.activeElement.className.toString())`,
    6000
  );
  await p.type(text);
  await sleep(400);
  const before = await p.js(`(()=>{const d=${EXP.dmDialog};return (d.innerText||'').length;})()`);
  await p.clickEl(EXP.dmSend, { label: '发送按钮' });
  // 只认两个信号：编辑器清空 + 对话区变长
  const cleared = await p.waitFor(
    `(()=>{const d=${EXP.dmDialog};const e=d.querySelector('[contenteditable="true"]');return e?e.innerText.replace(/\\u200b/g,'').trim()==='':false;})()`,
    8000
  );
  const after = await p.js(`(()=>{const d=${EXP.dmDialog};return (d.innerText||'').length;})()`);
  return { ok: cleared && after >= before, cleared, grew: after >= before };
}

async function doPosts(p, secuid) {
  await p.nav('https://www.douyin.com/user/' + secuid);
  await p.waitFor(`(${EXP.postList}).length > 0`, 20000);
  await p.js('window.scrollTo(0, 900)');
  await sleep(1200);
  await p.js('window.scrollTo(0, 99999)');
  await sleep(1500);
  const links = await p.js(EXP.postList);
  return [...new Set(links)];
}

async function doSnap(p) {
  return await p.js(`(()=>{
    const ed=[...document.querySelectorAll('[contenteditable="true"],textarea')].map(e=>{const r=e.getBoundingClientRect();return {tag:e.tagName,cls:e.className.toString().slice(0,40),x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),w:Math.round(r.width)};});
    return JSON.stringify({url:location.href, ed, cmt:(document.body.innerText||'').match(/评论\\((\\d+)\\)/)?.[1]??null},null,1);
  })()`);
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const pages = await getPages();
  if (!pages.length) throw new Error('没有可连的页面，先确认 Edge 开了 9222');
  const c = await connect(pages[0].webSocketDebuggerUrl);
  const p = new P(c);
  await c.send('Page.enable');
  // 关键：页面不在前台时 Chrome 会丢弃 CDP 的鼠标事件（事件压根不派发）
  await c.send('Page.bringToFront');
  await sleep(300);
  let out;
  try {
    if (cmd === 'snap') out = await doSnap(p);
    else if (cmd === 'posts') out = await doPosts(p, argv[1]);
    else if (cmd === 'like') out = await doLike(p, argv[1]);
    else if (cmd === 'comment') out = await doComment(p, argv[1], argv[2] || '');
    else if (cmd === 'dm') out = await doDm(p, argv[1], argv[2] || '');
    else throw new Error('unknown cmd: ' + cmd);
  } finally {
    c.close();
  }
  console.log(JSON.stringify(out));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.log('ERR: ' + e.message);
    process.exit(1);
  });
