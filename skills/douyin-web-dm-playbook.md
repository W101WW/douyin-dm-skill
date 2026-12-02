# 抖音网页端操作手册（私信 / 点赞 / 评论 / 找人）

2026-11-17 首次打通，2026-11-18 补齐点赞、评论、找主页，并复盘了三次翻车。

用途：不开客户端、不抢前台，用 Edge 的 CDP 在网页版做抖音上的事。
已实测：给自己的号发私信并读到回复；给任意用户发私信；批量点赞；给作品写评论；从私信会话反查对方主页。

---

## 一、固定参数（直接用，不要再试错）

- Edge：C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe
- 启动：
  Start-Process "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" -ArgumentList '--remote-debugging-port=9222','--user-data-dir=C:\edge-debug','--no-first-run','--no-default-browser-check'
  （C:\edge-debug 里已有抖音登录态，别换目录，换了要重新扫码）
- 调试端口：9222，探活 http://127.0.0.1:9222/json/list
- 私信页：https://www.douyin.com/chat?isPopup=1（/messages 是 404）
- 本机视口：1528 × 779，devicePixelRatio = 1.25

## 二、工具

D:\Aurabot\qq-chats\tools\cdp.js
node：C:\Users\WWW\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe

- node cdp.js pages                                列标签页
- node cdp.js eval "<js>" [--idx n] [--url substr] 页面里跑 JS，返回 JSON
- node cdp.js cdp <Method> @<params.json>          任意 CDP 命令（Input.* / Page.*）
- node cdp.js shot <out.png> [--idx n]             截当前视口

## 三、四条铁律（全部是翻车换来的）

1. 坐标只认 getBoundingClientRect()。那是 CSS 像素，能直接喂给 Input.dispatchMouseEvent。
   绝对不要对着截图数像素：shot 图宽 1910，CSS 只有 1528，差一个 devicePixelRatio（1.25）。
   要按图算就是「截图坐标 ÷ 1.25」。

2. 能发真鼠标就用真鼠标。Input.dispatchMouseEvent(mousePressed → mouseReleased) 最稳。
   el.click() 一律无效；手工 dispatch 五个 PointerEvent/MouseEvent 在某些面板（比如会话行、右上角图标）有效，
   但在评论 tab、输入条这类 React 组件上经常没反应，拿不准就直接上真鼠标。

3. 发送成功只认三件事：编辑器 innerText 变空、对话/评论列表出现自己的内容、时间戳显示「刚刚」。
   输入框里还有字 = 没发出去。CDP 返回 {} 只代表命令送达，不代表业务成功。

4. 每步做完先读一次状态，再决定下一步；不要连点两次同一个按钮祈祷它生效。

5. **每次连上先 Page.bringToFront，每次 Page.navigate 之后再 bringToFront 一次。**
   标签不在前台时，Chrome 会把 CDP 的鼠标事件整个丢掉——不是被页面拦，是压根没派发，
   页面上任何监听器都收不到（用 addEventListener 打日志验证过，__log 是空数组）。
   表现就是：点了没反应、状态不变、网络里连请求都没有。
   这一条坑了我一整个晚上，别再把「点不动」错判成风控。
   判断方法：注入监听器打日志，空的 → 前台问题；有事件但不生效 → 才是业务问题。

   下面这些「以为能后台跑」的办法全部实测无效（2026-11-18 逐个试过），别浪费时间：
   - 窗口最小化（ShowWindow SW_MINIMIZE）：document.hidden=true，点击全丢
   - 窗口挪到屏幕外（SetWindowPos 到 -3000）：一样 hidden=true
   - 挪到另一个虚拟桌面（Win+Ctrl+Shift+→）：一样 hidden=true
   - 给窗口加 WS_EX_LAYERED + 全透明：直接把 Edge 搞挂，CDP 端口断连，得重启
   结论：只有窗口真实停在用户当前桌面、并且没被别的窗口盖住，CDP 鼠标事件才会送达。
   想"不挡人"只能把窗口缩成角落小块（缩完视口跟着变，坐标必须重新取 rect）。

## 四、找人（拿 sec_uid / 进主页）

搜索结果页、/friend 页经常渲染成空壳，别在那耗。

正解：打开私信页 → 点开和对方的会话 → 找 div.RightPanelHeaderuser（实测 rect 约 320,0,110,59）
→ 对它发完整指针序列 → 新标签打开对方主页，地址栏里的 sec_uid 就是要的东西。

已知：
- 自己的号：填自己的 sec_uid（在私信里点开自己会话 → 主页地址栏里拿）
- 对方/测试号：填你用来对练的那个号的 sec_uid
  （发布前已把真实 sec_uid 换成占位，别把真人账号 ID 提交到公开仓库）

作品列表：作品 tab 下 [data-e2e=user-post-list] 里的 li，a 的 href 就是作品链接（note 或 video）。

## 五、点赞

- 按钮 [data-e2e=video-player-digg]；已赞的 class 会带 Fw5w6T_O，看这个判断别再点。
- 逐条打开作品链接，点一下，读计数 +1 再下一条。
- 这条没什么坑，快。

## 六、评论（坑最多）

顺序不能乱：

1. 打开作品页，等 8~12 秒。
2. 点右侧「评论(N)」tab。它是 div/span 里 innerText 完全等于「评论(数字)」且无子元素的那个，
   实测坐标约 (1294,211)。必须用真鼠标点，dispatchEvent 大概率不切。
3. 切过去后底部才会出现「留下你的精彩评论吧」的输入条。
   如果没出现，对页面执行 window.scrollTo(0,9999) 再等 2 秒，输入条就出来了（第六条约就是这么出来的）。
4. 点输入条：CSS (1248,714) 附近，用真鼠标。
5. 点对了的标志：document.querySelector('[contenteditable=true]') 出现，
   activeElement 是 notranslate public-DraftEditor-content。没这个标志就是没点到，别急着输入。
6. Input.insertText 写内容。
7. 按 Enter 提交：
   {"type":"keyDown","key":"Enter","code":"Enter","windowsVirtualKeyCode":13,"nativeVirtualKeyCode":13,"text":"\r","unmodifiedText":"\r"}
   然后 keyUp。评论区 Enter 就是发送，不用找按钮。
8. 验证：「评论(0)」变「评论(1)」且列表里能看到自己的内容和「刚刚」。

注意：.comment-input-container 这个选择器有时能拿到 (1174,695,302,44)，有时是 0×0 的隐藏副本。
拿到 0 就别信它，直接用上面第 4 步的坐标 + 第 5 步的开关判断。

## 七、发私信

两种入口，都是弹窗：
- 对方主页右上角「私信」按钮（innerText 完全等于「私信」的最后一个可见元素，实测 (1454,175)）
- 私信页里点开会话

弹窗容器 [data-e2e=im-dialog]，里面：
- 编辑器 div[contenteditable=true]，class 含 zone-container editor-kit-container
- 发送条 div[class*=messageMsgInputinputAction]，注意里面是**两个** svg：
  左边 (1431,731) 是表情，右边 (1471,731) 才是发送。
  点容器中心 (1451,731) 正好落在两个图标中间的空隙 —— 这就是「文字留在草稿里没发出去」的元凶。

流程：点编辑器 → 确认 activeElement → insertText → 点 (1471,731) → 验证编辑器清空 + 出现「刚刚」。

陌生人限制：会提示「对方回复你或互关之前，可发送一条文字消息」，只有一次机会，内容想清楚再发。

### 发抖音表情（2026-11-18 摸清）

点发送条左边的表情 svg（chat 页在 (1436,741)，主页弹窗在 (1431,731)），弹出面板：
- 容器 div.componentsemojiemojiPanel，每格是 div.emojiEmojiItememojiItem，里面 img.commonMyImageimgReal。
- **点一下 = 直接发一条表情消息出去，不是插进当前文字里。** 所以「在文字后面加个表情」做不到，
  表情和文字是两条独立消息。手滑点中就会真的发出去（我就误发过一个「猜拳」）。
- 想给文字配表情，就用 unicode（比如 😊 直接 insertText 进去，能正常显示和发送）。
- 选格坐标别对着截图数：截图 y=731 的格子，CSS 只有 585。用 elementFromPoint 探一下，命中的是
  DIV.emojiEmojiItememojiItem 才算点对；命中 emojiEmojisModalTabtabList 说明点到下方 tab 上了。
- 面板格子坐标示例（CSS，1528 视口）：第一行 y=596，第二行 y=687；x 从 1204 起每 67 一格，依次是
  续火花 比心 在干嘛 笑死 麻了 / 躺平 摇骰子 猜拳 开心 嗨。
- 抖音自带表情码表在 aweme/v1/web/emoji/list（接口形式，没实测）。

## 八、风控

评论这类写操作会弹短信验证码：
- 弹窗标题「接收短信验证码」，正文是「…当前手机号1XX******XX收到的短信验证码」
- 点「获取验证码」后按钮变 59s 倒计时，才算真的发了短信
- 输入框 CSS (724,352)，「验证」按钮 (854,488)
- 过了一次之后，后续几条不再弹

**规矩：一看到验证码就立刻停下来找 101 要，不要自己乱试，也不要直接放弃任务。**

## 九、翻车复盘（2026-11-18 三件事）

4. 点赞是「前端假象」（2026-11-18 晚补记）。
   点完当下赞数确实 +1、按钮变已赞，但刷新页面就回到原值（60→61→刷新又 60）。
   说明前端做了乐观更新，服务端没有接受这次点赞。
   教训：**写完必须刷新页面复核**，只看到数字当场变化不算成功。
   评论那边显示「评论(1)」但列表刷不出来，同样要用刷新后的数字为准。
   补充实测（2026-11-18）：双击视频区域也一样不生效，赞数始终 60；
   而评论是**真的落地**（刷新后「评论(1)」还在，101 手机上也能看到）。
   → 所以不是点法问题，是这个号在网页端的点赞请求被服务端忽略；评论正常。

5. 点赞的最终结论（2026-11-18 抓包核对过）。
   POST /aweme/v1/web/commit/item/digg/ 返回 {"status_code":0,"is_digg":1}，服务端嘴上说成功；
   但强刷（Page.reload ignoreCache）后赞数回原值，101 手机上也不显示。
   接口成功 + 对外不计数，基本可判定是这个号的点赞权重问题（新号点赞不计入），
   不是点击手法、也不是登录态。评论、私信不受影响，都真实生效。
   → 点赞这项先放着，别反复试（反复点只会更像机器）。
   附：点赞按钮 [data-e2e=video-player-digg] 的 DOM 要 3~4 秒后才挂到页面（之前探测 0~4.2 秒都查不到），
   元素出现后还可能再抖一会儿，读状态前至少稳 1.5 秒；否则会把「已赞」误判成「未赞」，一点就变成取消赞。

1. 评论只写了一条就停。
   第一条按 Enter 弹出验证码，我把它当成「任务被阻断」上报，剩下两条直接晾着。
   正确做法：验证码是一次性卡点，拿到码过掉之后，把剩余条目一次连着做完，中途不汇报、不停。

2. 私信卡在草稿里，还上报「已发送」。
   点在了发送条两个图标的中间空隙，编辑器没清空，我只看到 innerText 里有自己的话就当成发出去了。
   正确做法：只认编辑器清空 + 出现「刚刚」两个信号，缺一个就是没发。

3. 太慢（三件事磨了一个多小时）。
   - 反复截图数坐标：一次就够，坐标一律走 getBoundingClientRect。
   - 反复探测选择器：应该一开始就用一个 eval 把页面里所有可疑元素（contenteditable、textarea、
     输入容器、各个按钮）连同 rect 一次性 dump 出来，而不是一个个试。
   - reload 之后重复等待：等 8~12 秒一次，别反复刷新。
   - 结论：动手前先花 30 秒写一个「状态快照」eval，比盲目点点点快十倍。

## 十、使用须知

- 出现验证码、扫码、二次确认这类人工环节：立刻给 101 发消息说明卡在哪、需要他做什么，拿到结果再继续。
- 遇到不懂的机制（面板不出现、按钮没反应、接口不灵）：先上网查有没有现成做法和已知坑，
  再回来试，不要靠蛮力盲试。
- 写操作前想清楚内容，尤其是只能发一条的私信。
- 所有截图和临时 json 用完就删，别在 tools 目录留垃圾。

## 十一、和模块方案的关系

网页端这套是「我手动做」；模块里的 checkOtherDms 是「她定时自己回」。
模块那边改的是 lib/site.mjs 的 conversations() + lib/duty.mjs 的 checkOtherDms，和这套 CDP 方法互不相干，别混用。

## 十二、其他抖音 skill 仓库的调研（2026-11-18）

目录 C:\Users\WWW\Desktop\douyin-automation-github，14 个仓库全看过一遍。

真正和私信/评论/点赞相关、值得看的只有两个：
- cv-cat__catbus：走抖音 Web 接口 + 设备凭证
- Lozzi1910__Douyin-mcp：Playwright 操作网页版私信（搜索用户 / 读私信 / 发私信 / 会话列表）

其余都是发视频、下无水印、转文案、拉创作数据，跟本次任务无关：
365-W、yzfly（下载+转写）、Kuhakucai（创作数据）、lancelin111（创作者后台，首次上传要短信验证）、WJZ-P 与 BrianYiiiiiii（CDP 自动发布）、huangji6693-max、chubbyguan、xueyc1f、Evil0ctal、ZJU-REAL__Easel。

**最重要的一条结论：不要改走接口。**
catbus 的 docs/platforms/douyin.md:218-219 明确写：写操作（点赞/评论/私信/直播发言）需要 x-tt-session-dtrait 头，以及 bd-ticket-guard 的 ticket / ts_sign / client_cert / private_key，还必须和 cookie 是同一次登录；不带 dtrait 点赞直接 HTTP 403，之后登录态被踢、只能重新扫码。他们自己也写「点赞、收藏、评论、私信、直播发言都还没有真机验证通过，请谨慎在常用账号上尝试」。
→ 继续用页面点击这条路。为了快一点去碰接口，赔的是账号。

可留作参考的碎事实：
- 抖音视频 CDN 必须带 Referer: https://www.douyin.com/，否则 403。
- 私信长连接上游是 wss://frontier-im.douyin.com/ws/v2（catbus docs/upstream-map.md:65）。
- 抖音自带表情码表在 aweme/v1/web/emoji/list。

## 十三、怎么读会话（别把状态读漏）

判断「对方回没回」不能只看 innerText 的末尾，会漏。按这个顺序读：

1. 先读会话列表第一行的时间戳（`刚刚` / `HH:mm` / `昨天 HH:mm`）。不是 `刚刚` 就说明最后一条不是我刚发的，可能有新东西。
2. 再读会话区全文，逐行扫，不要只取 slice(-200)。对方的消息和我的消息在 innerText 里长得一样，靠位置区分：**同一时间戳下面第一段是对方的，右对齐的蓝色气泡是我的**。
3. 表情、图片、视频、语音在 innerText 里是 `[表情]` `[图片]` 这类占位符——**它们是消息，不是系统提示**。看到就当成"他回了我"。
4. 已读回执是气泡右下角一个很小的「已读」，DOM 里是单独一行文字，长度只有 2 个字。检查方法：`document.body.innerText.includes('已读')` 只能判断"有没有任何已读"，要判断"我最后那条读了没"，得取最后一个「已读」出现的位置，看它后面还有没有我的消息。
5. 最可靠的办法：截图。innerText 会丢样式信息，截图一眼能看出哪条是对方的、有没有新气泡。读不准的时候截图，别猜。

**教训（2026-11-18）**：对方发了个表情，我在 innerText 里看到 `[表情]` 当成系统提示跳过了，导致一直等他打字，白等了十分钟。已读两个字更小，靠 innerText 判断更容易错——**小字信息一律用截图核对**。
## 附录：没实测过、等 101 点头再试

这些是别人的做法，我没在自己账号上跑过，先不进正文。

1. Draft.js paste 注入（Lozzi core.py:41-77 的 DRAFTJS_PASTE_SCRIPT）
   先取 [data-contents="true"]，退而求其次 .DraftEditor-editor [contenteditable="true"]；
   设 innerText 后 dispatch new Event('input',{bubbles:true})，
   再构造 DataTransfer（text/plain + text/html）派发 ClipboardEvent('paste') 触发 onChange。
   我现在用 CDP Input.insertText，已经能跑通，这个只当备选。

2. 搜索用户走 URL 形式
   https://www.douyin.com/search/<关键词> → 切「用户」tab → 扫用户卡片或 a[href*='/user/']。
   我实测的是搜索框输入 + 回车，这个 URL 形式没试过。

3. 私信直接调接口
   catbus 的 msg send --to <用户> 或 --conversation 0:1:<uid>:<uid>，需要设备凭证，风险同上。

4. storage_state 持久化登录态（Lozzi browser.py）
   把 cookie 存成 json 复用，省得每次扫码。对我意义不大，Edge 的 C:\edge-debug profile 已经存着登录态。
