# 抖音模块改动日志（私信改为可回别人）

时间�?026-11-17 14:40
要求人：101（王梓奥�?目的：抖音私信功能原本写死「只回主�?uid」，改成也能回别人的私信�?
## 一、备份（回滚用这个）

（本地备份目录）\douyin-20261117-144038\
  duty.mjs   54816 字节（改前原样）
  site.mjs   37685 字节（改前原样）
  cache\duty.mjs, cache\site.mjs（当时运行副本）

## 二、改了哪两个文件

源目录：（本机）\.dsh\plugins-data\aurabot\modules\douyin\lib\

1) site.mjs
   - 新增 async function conversations()（约 517 行起�?     打开 https://www.douyin.com/chat?isPopup=1，扫左侧会话行（height 40~120、x<450），
     �?react fiber �?memoizedProps 里取 conversationId（形�?0:1:a:b），
     去掉自己 uid 后剩下的就是对方 uid，返�?[{ uid, convId, text }]�?     读不到就返回空数组，不猜、不发消息�?   - return 导出列表里加�?conversations�?
2) duty.mjs
   - 新增 async function checkOtherDms(from = '定时', max = 3)（约 866 行起�?     流程：ready() �?site.conversations() �?逐个会话 site.dms(uid) 读消�?�?     只挑「不是自己发�?+ 没见过的 + 30 分钟内的」→ hub.runSystemTurn('douyin-dm-other') 用她的口气生成回�?�?     site.sendDm 发出（最�?2 句，句间 1.2~3 秒随机）�?     保护：每条消息最多试 3 次；每次最多处�?3 个会话；主人那条仍走�?checkOwnerDms 的提示词�?   - tick() 里原来是 await checkOwnerDms('定时')，现在后面追�?await checkOtherDms('定时')�?   - return 导出列表里加�?checkOtherDms�?
运行副本（模块会把源解包到这里，必须同步，已同步）：
��������\.dsh\plugins-data\aurabot\modules\douyin\.aurabot-cache\1794897685307-011\lib\

## 三、怎么生效

模块要重新加载（重启 DSH，或在面板里重载这个模块）�?
## 四、怎么回滚

1. 把备份目录里�?site.mjs、duty.mjs 覆盖�?   （本机）\.dsh\plugins-data\aurabot\modules\douyin\lib\
2. 删掉 ��������\.dsh\plugins-data\aurabot\modules\douyin\.aurabot-cache 整个目录，让模块重新解包
3. 重启 DSH

## 五、风险与未验证点

- 模块升级/重装会覆盖这次改动（.aurabot-source.json 里有 sha256 记录）�?- conversations() 依赖抖音聊天�?DOM �?conversationId 的结构；改版后可能读不到 �?  此时返回空数组，只看不回来，不会误发给错的人�?- 给别人回私信有风控风险，所以限制：只回 30 分钟内的新消息、每次最�?3 个会话、每条最�?2 句�?  提示词里禁止承诺、报地址电话、劝加微信、报价�?- 没有实测�?01 说先不用打开软件试）。第一次跑起来要盯日志里的
  「打开别人的私信会话失败」「回别人的抖音私信出错」�?