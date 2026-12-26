# 私有化平台（加密题面）

> 所属总纲：[AGENTS.md](../../AGENTS.md)

本文承接原 `AGENTS.md` §3.6b 与原 §2 中的私有化命令。

## 常用命令（原 §2）

```bash
# 私有化平台（加密题面，见 §3.6b）
node scripts/private-vault.mjs list                      # 已入库场次与密文体积
node scripts/private-vault.mjs verify                    # 校验结构，提供 VAULT_PASSWORD 时也校验解密
```

## 3.6b 私有化平台（加密题面）

`platform = private`（展示名「私有化」）的题目**只以密文进仓库**：构建期、服务端、
CDN、PR diff 都只见到 PBKDF2 + AES-256-GCM 密文，明文只在访客浏览器里输入密码后
才出现。没有服务端数据库，也没有「找回密码」接口。

- **文件布局**：`data/private/vault.json` 是明文索引（id / 场次名 / 体积 / 时间），
  `data/private/vault/<id>.json` 是单场密文信封。索引里保留场次名是刻意的——访客
  解锁前得先认出「这是哪一场」；题名、题面、样例、图片全部在密文里。
- **格式**（`lib/private-vault.mjs`，Node/浏览器同构纯模块）：信封
  `{format:'ac-private-vault',version,id,label,createdAt,bytes,kdf:{name:'PBKDF2',
  hash:'SHA-256',iterations:310000,salt},cipher:{name:'AES-GCM',iv,tagLength:128},
  ciphertext}`；载荷 `{format:'ac-private-contest',version:1,id,label,title,titleZh,
  source,startTime,durationSeconds,note,problems[]}`。`validateVaultPayload` 是加解密
  两侧的同一道闸：坏 format、重复题 id、空 `statementMd`、`statementPdf` 一律拒绝。
- **入库**：`node scripts/private-vault.mjs pack --from-html <题册> --id <id>`（解析
  `<article class="problem">` 题册，图片压到 ≤1100px webp）或 `--from-json <载荷>`；
  打包可交互输入密码，自动校验可通过 `VAULT_PASSWORD` 注入。避免把密码写入命令历史、日志或仓库。
- **前端**：`/contests/private` 是入口（场次列表 + 「添加提示词」+「加密脚本用法」，
  文案在 `lib/private-guide.mjs`，别在组件里另写一份）；`/contests/private/<id>` 解锁
  后看题单，`/contests/private/<id>/problems/<题号>` 渲染题面。密文由
  `/private/vault/<id>.json` 提供（`force-static` + CDN 缓存；不放 `/api` 下是为了让
  SW 页面缓存覆盖，离线也能解锁已下载过的场次）。
- **明文只在内存中**（`lib/private-store.js`）：解密结果（题名/题面/样例/图片）永远
  不进 localStorage / sessionStorage / IndexedDB。**任何新入口都要守住这条**。
- 私有题的 `ideWorkspacePlan` 只创建 `private-<比赛编号>/<题号>.cpp|.py`，首次创建可读取旧目录同题代码。禁止自动生成 `.md`、持久化样例和绑定清单，禁止向单题 API 请求或自动附带到 AI 对话。旧文件由用户管理。
- **免密 30 天与带密码链接**（2026-11-28，用户显式要求的便利功能，覆盖旧版「密码一律
  不落盘」）：密码在用户勾选「记住 30 天」或打开带密码链接时写进
  `localStorage['ac-private-unlock-v1']`（`lib/private-unlock-store.js`，数据类键，
  已登记进 `lib/settings-io.js` 的忽略名单，不进设置导出），记录形如
  `{ [id]: { password, savedAt, expiresAt } }`，过期项读取时顺手清理，单机最多 50 场。
  URL 分享用 `/contests/private/<id>#p=v1.<base64url(密码)>`（`lib/private-unlock.mjs`）：
  用 hash 是为了不随请求发给服务器、不进 Referer；**密码只是编码不是加密**，
  拿到链接即可解锁。`useAutoUnlock` 的优先级是「URL 密码 → 本机记住的密码 → 解锁卡」，
  同一场只自动尝试一次，失败即清掉失效记录；URL 里的 `#p=` 在尝试结束后用
  `history.replaceState` 抹掉（成功失败都抹，避免截图/复制地址泄漏）。
  解锁页保留「复制带密码链接」与「重新上锁（清除本机记录）」两个出口，私有化首页有
  「清除本机记住的密码」。页面文案的安全边界写在 `lib/private-guide.mjs` 的
  `PRIVATE_SHARE_NOTES`，改机制时同步改它。
- **题面渲染必须传 `offlineOnly`**：`ProblemStatementViewer` → `StatementBody` 的
  `offlineOnly` 会关掉 MT 转发与用户 AI 接口，只显示载荷自带的中文。否则缺中文的段落
  会把明文发到 `/api/mt/*`，「明文不出前端」就成了空话。
- **IDE 不能走 `/api/problems`**：服务端没有私有化明文，请求必然 404。`ProblemIde`
  的 `problemData` → `IdePage` 的 `problemOverride` 直接把已解密对象塞进
  `problemCache`，自动建工作区/样例绑定都复用同一份。
- **不要**把 `private` 加进 `lib/platforms.js` 的 `PLATFORMS`（那是抓取管线 + 全量
  索引的五平台口径，会去遍历不存在的明文目录）；展示层用 `ALL_PLATFORMS` /
  `platformOf()`。新增读 `data/private/**` 的路由时同步补
  `next.config.mjs` 的 `outputFileTracingIncludes`。
- 题面分段（`lib/statement-segments.js`）：中英块数不等时先剔除「纯图片块」再配对
  （题册解析把插图单独成段、英文侧去重），否则整节会退化成一个段、其余段全丢译文。
