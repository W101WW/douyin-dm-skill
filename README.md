# 抖音私信调研 skill（网页版 CDP 方案）

不开客户端、不抢前台，用 Edge 的 CDP 在抖音网页版做：找人 → 发私信 → 发问卷 → 闲谈式深访 → 评论区投放 → 盯回复。

这是从实战里磨出来的一套脚本 + 话术手册，脚本全部本机实测跑通过。

## 目录

- `skills/douyin-web-dm-playbook.md` — 操作手册：浏览器怎么起、坐标/点击/发送怎么弄、找人、点赞、评论、发私信、表情、风控、翻车复盘
- `scripts/` — 13 个 Node 脚本

## 环境

- Edge 浏览器（或 Chromium 内核浏览器），带调试端口 9222
- Node 18+（用了内置 fetch / WebSocket）

### 配置（可选，不配也能跑）

脚本里的本机相关路径都走环境变量，默认值是脚本同目录，clone 下来直接用：

| 环境变量 | 作用 | 默认值 |
|---|---|---|
| `DOUYIN_EDGE_PATH` | Edge 可执行文件 | Windows 常见安装路径 |
| `DOUYIN_EDGE_PROFILE` | 调试用浏览器 profile 目录 | `<脚本目录>/edge-profile` |
| `DOUYIN_PUSH_DIR` | 监视器输出目录 | `<脚本目录>/push` |

第一次要在 `DOUYIN_EDGE_PROFILE` 指向的 profile 里扫码登录抖音；之后登录态一直复用。

启动 Edge（按系统改路径）：

```
# Windows PowerShell
Start-Process "<你的 msedge.exe 路径>" `
  -ArgumentList '--remote-debugging-port=9222','--user-data-dir=.\edge-profile','--no-first-run','--no-default-browser-check'
```

私信页：`https://www.douyin.com/chat?isPopup=1`

## 脚本用途

| 脚本 | 作用 |
|---|---|
| `cdp.js` | 通用 CDP：列标签、跑 JS、发任意 CDP 命令、截图 |
| `dy.js` | 抖音数据读取（主页作品、点赞列表等） |
| `say.js` | 在当前私信会话发一条文字（最常用） |
| `_dm2.js` | 安全版发私信：按昵称精确匹配会话 + 发前发后双重核对 + 顺手关注 |
| `_cmt4.js` | 视频评论：真鼠标点编辑器 + CDP 真输入 + 回读核验 + 收藏 |
| `watch-daemon.js` | 自愈版私信监视：端口/页面掉了自己恢复，有人回话就退出 |
| `watch-dm2.js` / `push-dm.js` | 只读监视 / 常驻守护，检测会话变化 |
| `_open.js` `_run.js` `_click.js` `_nav.js` `_reload.js` | 开标签、跑脚本文件、真鼠标点、激活标签、重载 |

用法见各文件头部注释；复杂 JS 一律写文件用 `_run.js` 跑，别用命令行内联。

## 四条铁律（血泪）

1. 坐标只认 `getBoundingClientRect()`，别对着截图数像素（截图比 CSS 大 1.25 倍）。
2. 能发真鼠标就发真鼠标，`el.click()` 一律无效。
3. 发送成功只认三件事：编辑器清空、列表出现自己的内容、时间戳「刚刚」。
4. 每次连上先 `Page.bringToFront`；标签不在前台，CDP 鼠标事件会被整个丢掉。

详细见 `skills/douyin-web-dm-playbook.md`。

## 隐私

发布前已把真实 sec_uid、问卷链接、手机号等换成占位符，本机绝对路径清成环境变量 + 相对默认值。仓库里不含任何 cookie、登录态或聊天记录。
