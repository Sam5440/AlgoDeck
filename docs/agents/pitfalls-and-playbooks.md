# 已知陷阱清单、E2E 回归速查与常见任务手册

> 所属总纲：[AGENTS.md](../../AGENTS.md)

本文承接原 `AGENTS.md` §6（全部 25 条陷阱，严格保留原编号）、原 §4 的 Playwright E2E 回归清单与 §7 常见任务手册。

## 6. 已知陷阱清单（历史教训，勿重蹈）

以下每条都真实付出过修复成本（对应 git log 或仓库内报告文档）：

1. **SW 无条件 SWR 回旧 HTML = 用户看到整套旧版界面**（2026-11-14 版本门卫修复）。
   任何「HTML 可以先回缓存」的新想法都要先回答：部署换版后旧页怎么自愈？
2. **SW 里写模板字符串** → 外层字面量提前终止 → 构建产物语法错误。守卫测试会拦，
   但别靠它兜底。
3. **旧 HTML 引用的旧 chunk 被 prune 掉** → 离线刷新 504 → hydration 白屏。所以有
   `asset_refs__` 保护集；动淘汰逻辑（`pruneCache`）必须理解 keepPaths 前缀保护与
   RSC 优先逐出。
4. **RSC 请求失败返回 503 HTML** → Next 客户端路由解析 flight 失败 → 白屏无出口。
   必须走 307 回退整页导航（`rscHandler`）。
5. **hydration mismatch**：任何 `Date`/时区/`navigator` 相关的 SSR 输出都要固定时区
   或客户端守卫。`/ci` 页踩过两次（`resolvedOptions` 与 `toLocaleString` 在
   SSR/客户端不同）。
6. **窄屏 flex 不换行**：`flex-1`（basis:0%）在 flex-wrap 下恒不换行，标题被压到 0
   宽溢出盖按钮（编译-13）。需要换行的弹性盒用 `flex-1 basis-56` 这类真实 basis。
7. **元数据缓存桶被 `caches.open()` 意外创建**：页面统计前先 `caches.has()`（审查
   P3-15）。所有「只读检查」的 Storage API 都要注意副作用创建。
8. **`navigator.serviceWorker.ready` 只在挂载时读一次**：SW 晚激活则按钮永久禁用
   （PWA-15）。状态消费要用事件/轮询刷新。
9. **离线同步必须 `await` 进 extendable event 生命周期**：脱离 waitUntil 的任务在 SW
   回收时被杀（实测 616 页 0 入库）。
10. **设置读取必须逐字段归一化**：localStorage 是用户数据，可能是旧版本/半截/被插件
    篡改的 JSON。任何新字段走「DEFAULT 兜底 + 显式类型检查」。
11. **AI Key 永不进仓库**：`.env.example` 曾真实泄露（已轮换）。示例文件只放占位符；
    用户侧 AI Key 只存 localStorage，经 `/api/ai/proxy` 转发，服务端无状态。
12. **`/api/*` 与 SW**：fetch handler 对 `/api/` 直接放行不缓存（MT/AI 必须走网络），
    新增 API 路由自动享受该规则，别在 SW 里给它加缓存分支。
13. **仓库里的大 JSON 是不可再生的历史快照之外的一切来源**：`data/` 下任何文件不要
    手改；修复数据用对应脚本的 backfill/repair 模式。
14. **Vercel 上 `os.tmpdir()` 与项目目录跨设备**：`rename` 必 EXDEV（`copy` 不受限）。
    安装/构建类脚本的 staging 一律建在**项目盘内**再落位（`scripts/fetch-runtime.mjs`
    已如此），别写跨盘 rename。
15. **测试文件命名会被 npm test 的 glob 误收**：类测试命名（`*.test.*`/`*.spec.*`/
    `*-test.*`）只允许出现在 `test/`，且 `test/` 内必须是 `.test.mjs`；E2E / Playwright
    脚本的文件名**不得含 test/spec 字样**（`e2e/` 目录名也是刻意起的）。三守卫见
    `test/guard-test-discovery.test.mjs`——违反它 CI 连红过 4 次。
16. **Vercel Ignored Build Step 与数据提交的 `[skip ci]` 撞车 = 生产永不更新**
    （2026-11-16）。`[skip ci]` 只是给 GitHub Actions 看的；Vercel 项目面板曾配置
    `git log -1 --pretty=%s | grep -q '\[skip ci\]' && exit 0 || exit 1`，于是每小时
    数据提交全部 `Canceled by Ignored Build Step`，站点停在最后一个非数据提交的 build
    （实测停了 29 小时：牛客 Round 170 六道题早在仓库里，生产 `/contests/nowcoder/143406`
    仍 404）。现由 `vercel.json` 的 `ignoreCommand`（仅 `[vercel skip]` 跳过）接管。
    **排查「数据在仓库里但页面 404」先比对 `/ac-build.json` 的 build SHA 与 main 头**；
    `vercel ls` 里 Status=Canceled 的生产部署就是被忽略步跳过的。
17. **题号里的 URL 查询串会变成文件名里的 `?`**（2026-11-17）。CF 的题面链接形如
    `/gym/106728/problem/E?statementsLocale=ru`（切换题面语言），旧版
    `fetch-cf-gyms.mjs` 的 `parseGymPage` 只按 `/problem/` 切一刀就把后半段整段当题号
    → 同一题出现两个 index（`E` 与 `E?statementsLocale=ru`）→ 落成
    `data/cf-gyms/problems/106728e?statementslocale=ru.json`。`?` 是 Windows 保留字符，
    这类文件在 Windows 上永远 checkout 不出来，而 `lib/data.js` 的 id 白名单又拒绝它
    → 索引里挂着、点进去 404。**教训：任何「从 URL 推导出来的字符串」在变成 id /
    文件名之前必须过 `lib/problem-id.mjs` 的 `sanitizeProblemId`**；查询与写入共用同一条
    规则（`problemFileName`），否则改名后查询规则不同步就会全站 404。存量修复脚本
    `scripts/normalize-problem-ids.mjs`（幂等，可反复跑），回归测试
    `test/problem-id.test.mjs`。

18. **错误边界只会 `reset()` = 用户被迫自己清缓存**（2026-11-17 排查）。部署换版后
    SW 缓存里可能留着旧构建的整页 HTML / RSC 载荷，浏览器抛出的消息因引擎而异
    （webpack 模块表错配的 `Cannot read properties of undefined (reading 'call')`、
    Safari 的 `Importing a module script failed.`、旧 chunk 被 CDN 404 成 HTML 的
    `MIME type of "text/html"`），旧版 `CHUNK_FAIL_RE` 一条都认不出来 → 落到通用
    文案「渲染此页面时发生了意外错误。」，而按钮走 `reset()`（原地重渲同一棵坏树）
    → 刷不掉旧缓存，用户只能自己去「清缓存 + 硬刷」。现在：归类集中在
    `lib/error-classify.mjs`（有单测）、主动作是整页刷新、构建号不一致时自动丢本页
    缓存重载。**教训：任何「换版后旧缓存」引发的错误，恢复动作必须是重载/清缓存，
    不能是原地重试；错误文案的识别规则要跟着浏览器真实消息走，并写成测试。**
    排查同类问题先看错误页折叠的「排障信息」（错误原文 + 本页/线上构建号）。

19. **「MathJax 渲染过的页面」是抓取解析的暗礁**（2026-11-17，142 道题面受影响）。
    CF 的题面 HTML 里既有 `$$$…$$$` 源码标记，也可能已被 MathJax 换成「预览 + 字形树 +
    MathML + `<script type="math/tex">`」四件套。旧解析器两件事同时做错：丢掉 script 节点
    （TeX 原文没了）、把字形树与 MathML 当正文（重复两份）。**教训：解析外部 HTML 时先问
    「这个元素是内容还是它的渲染副产物」，再决定 `node.type` 的过滤范围；htmlparser2 对
    script/style 有独立 type，别只认 `tag`。** 影响面是全域的（`sanitizeText` 都未必能救），
    所以存量只能靠重抓修；重抓脚本把校验写成硬门（见 §3.8）。
20. **题名是纯文本出口**（2026-11-17）：`document.title`、题目切换 `<select>`、面包屑、
    列表卡片、复制题目都用裸 `title`/`titleZh`，而题名（尤其 AI 译名）里常带 `$k$`
    ——不做处理就会显示 LaTeX 源码（`codeforces/1282b2` 的「一份的钱买 $k$ 份」曾被用户
    看到）。统一在数据出口拍平：`lib/problem-title.mjs` 的 `plainTitle()`/`plainTitled()`，
    在 `lib/data.js` 的 `getProblem` 与 `scripts/build-index.mjs` 两处生效。**新增任何
    「题名出口」别自己写正则，走这个模块；题面正文的公式不受影响。**
21. **存量题面有三种数学脏形态，靠渲染层兜底 + 抓取端根治，别只修一头**（2026-11-17）：
    ① 定界符彻底丢失、只剩裸 TeX（约 1400 题面）；② 定界符内侧带空白（`$ 1 \le n \$`）；
    ③ MathJax 竞态导致的字形重复。渲染层（`renderRich` 的宽松/抢救/折叠四段，见 §3.5）
    兜① ②③，抓取端（§3.8 的 html2md 修复 + 重抓脚本）治根。改任一侧都要跑
    `scripts/audit-statement-render.mjs` 对比全库数字（只降不升），否则很容易修好 A 类
    又回归 B 类（本轮第一版就出现过 404 个回归：CJK 守卫把中文标点当正文证据）。
22. **CF Gym 时间不能用页面兜底日期，也不能忽略 UTC 偏移**（2026-11-19）：隐藏 gym
    详情页曾从整个 `body` 找日期，把页脚 `Server time`（即抓取时间）当成 `startTime`；
    列表页则丢掉 `UTC+8` 后缀再按 UTC 解析，造成固定时差。开始时间只从列表开始时间列 /
    `table.infos` 解析并换算偏移，官方 `contest.list` 的 `startTimeSeconds` 有值时必须覆盖
    旧值；无权威时间的隐藏 gym 留 `null`，按 id 排在有时间的比赛之后。纯函数与回归测试在
    `lib/cf-gym-time.mjs` / `test/cf-gym-time.test.mjs`。
23. **表格里 `max-w-0` + `truncate` 会把标题压成 0 宽并让相邻列文字互相覆盖**（2026-11-22，
    `/history` 错位）：auto 表格布局不会按 `max-w-0` 收缩内容，flex 项又会把可收缩的
    `truncate` 标题压到零宽，于是平台题号溢出到「首次访问」列。表格改用 `table-fixed`
    并在首个 `th` 上写明确列宽（日期列 `w-[9.5rem]`、停留 `w-[4.5rem]`、判题 `w-[5rem]`），
    标题容器加 `min-w-0 flex-1`；移动端搜索框与清空按钮单独成行（`w-full sm:w-auto`），
    避免搜索框被两个下拉框挤成一条缝。改动列表类页面后用 Playwright 在 320/390/768/1440px
    量一遍 `scrollWidth === viewport` 与首行单元格宽度。
24. **`ci-logs` 孤儿分支每次归档都会触发一次失败的 Vercel 预览部署**（2026-11-23）：
    `archive-logs.yml` 把作业日志推到只有 `jobs/*.log` 的孤儿分支 `ci-logs`，Vercel for
    GitHub 对任何分支的 push 都会建预览部署，于是每次归档都报
    `[NEXT_NO_VERSION] No Next.js version detected`（2 秒失败）。提交信息里的
    `[vercel skip]` 完全无效——`ignoreCommand` 写在 main 的 `vercel.json` 里，而这个分支
    没有该文件（**提交信息里的跳过标记只在「该提交自己的 vercel.json 定义了
    对应 ignoreCommand」时才起作用**）。修复：main 的 `vercel.json` 加
    `"git": {"deploymentEnabled": {"ci-logs": false}}`（部署创建前就跳过），同时
    `archive-logs.yml` 往分支根写一份 `vercel.json`
    （`ignoreCommand: "exit 0"`）作为兜底（已创建的部署在 Ignored Build Step 阶段取消，
    状态是 Canceled 而非 Error）。**新增「只存数据/日志的分支」时照抄这条，别指望提交
    信息标记或面板设置兜底。**

25. **「译完 === 原文」的空转翻译**（2026-12-07）：翻译队列只看 `statementMd &&
    !statementZhMd`，抓取时没标成 zh 的中文题（牛客 12 道、cf-gyms 110 道）就被 AI
    再翻一遍，模型往往把原文抄回来 —— 页面挂着「AI 翻译」来源芯片却没有译文。同类还有
    「纯图片/公式题」：模型无内容可翻，返回同一张图。修法是翻译前置判定 + 稳定标记
    （`官方原文` / `无需翻译`），见 §3.8。**教训：队列的准入条件不能只看「缺字段」，
    要先问「这段原文真的需要翻译吗」；判不出来就写成显式状态，别让它每轮重试。**

## E2E 与模块回归速查（原 §4 及各专题汇总）

以下为原 §4 的 Playwright 浏览器回归说明（默认访问 `http://127.0.0.1:3000`，可用 `BASE_URL` 指定本地端口）：

- Playwright 单独运行。先启动本地服务，按改动选跑 `node e2e/problems-browser.js`（题库）或 `node e2e/mobile-layout.js`（移动端）。两者默认访问 `http://127.0.0.1:3000`，可用 `BASE_URL` 指定本地端口。
- 比赛分页/查询改动运行 `node e2e/contests-browser.js`；浏览历史交互改动运行 `node e2e/history-browser.js`；二者也支持 `BASE_URL`。
- `node e2e/compiler-motion.js` 覆盖题面 IDE 与模拟赛编译器的宽度恢复、横竖屏、键盘和减少动态效果。`node e2e/ide-ci.js` 用当前快照复核 IDE 底部 CI 面板。两者支持 `BASE_URL`。
- `node e2e/problem-motion.js` 检查方向、慢请求、长题单和返回动效。`node e2e/problem-ide-switch.js` 与 `node e2e/sim-switch-motion.js` 检查编辑器实例、首帧宽度、请求和草稿。`node e2e/private-switch.js` 使用纯虚构密文验证切题与存储隔离。均用 `BASE_URL` 指向本地生产构建。
- `node e2e/site-shell.js` 检查主题引导、IDE 配色联动、预取和导航进度。`node e2e/contest-mobile.js` 检查模拟赛管理、长别名和私有化说明键盘操作。用 `BASE_URL` 指向本地生产构建。
- `node e2e/studio-layout.js` 覆盖默认 Studio 工作台：经典布局提示次数上限、标签折行与折叠、模块互换与标签拖拽、Error Lens、主题切换、折叠屏与手机无溢出。Studio 已是默认布局，仍针对旧版题目页/IDE 分栏断言的脚本先用 `e2e/_classic-layout.js` 的 `classicLayoutInit()` 把 `uiLayout` 固定为 `classic`。

### 各专题文档引用的 E2E 与关键定向测试

| 范围 | 命令 | 对应文档 |
| --- | --- | --- |
| 原站内嵌与提交 | `node e2e/origin-embed.js`、`node e2e/origin-submissions.js`、`node e2e/origin-nowcoder.js` | [routes-and-data.md](routes-and-data.md) |
| 译文样式与模拟赛 | `node e2e/translation-style.js`、`node e2e/simulator-flow.js`、`node --test test/sim-contest.test.mjs`、`node --test test/translation-style.test.mjs` | [routes-and-data.md](routes-and-data.md) |
| Studio 工作台与标签行 | `node e2e/studio-layout.js`、`node --test test/studio-layout.test.mjs test/studio-tab-rows.test.mjs test/studio-classic-tip.test.mjs` | [compiler-and-ide.md](compiler-and-ide.md) |
| 使用教程中心 | `node e2e/guide.js`、`node --test test/guide-docs.test.mjs` | [routes-and-data.md](routes-and-data.md) |
| 首页布局与移动端 | `node e2e/home-layout-visual.js`、`node e2e/home-widget-grid.js`、`node e2e/home-presets-visual.js`、`node e2e/mobile-layout.js`、`node --test test/home-grid.test.mjs` | [routes-and-data.md](routes-and-data.md) |
| Service Worker | `node --test test/sw-runtime.test.mjs test/sw-build-guard.test.mjs` | [pwa-and-rendering.md](pwa-and-rendering.md) |
| 题面渲染与非传统题 | `node scripts/audit-statement-render.mjs`、`node e2e/sample-checker.js` | [pwa-and-rendering.md](pwa-and-rendering.md) |
| 整场导出 | `node e2e/contest-export.js`、`node --test test/contest-export.test.mjs test/contest-pdf-layout.test.mjs test/pdf-images.test.mjs` | [pwa-and-rendering.md](pwa-and-rendering.md) |
| 编译器与并行/缓存 | `node e2e/compiler-restart.js`、`node e2e/compiler-parallel.js`、`node e2e/compiler-settings.js`、`node e2e/compiler-cache.js`、`node --test test/task-scheduler.test.mjs test/compiler-worker-client.test.mjs test/compiler-pch.test.mjs` | [compiler-and-ide.md](compiler-and-ide.md) |
| 语言服务与分析 | `node e2e/language-services.js`、`node e2e/language-python.js`、`node e2e/language-offline.js`、`node e2e/compiler-analysis.js` | [compiler-and-ide.md](compiler-and-ide.md) |
| IDE 工作区与文件操作 | `node e2e/ide-file-operations.js`、`node e2e/navigation-workspace.js`、`node e2e/ide-workspace-v3.js`、`node --test test/ide-problem.test.mjs test/compiler-completions.test.mjs` | [compiler-and-ide.md](compiler-and-ide.md) |
| AI 浮窗、Agent 与 DeepSeek | `node e2e/chat-window-resize.js`、`node e2e/chat-sidebars.js`、`node e2e/chat-code-fold.js`、`node e2e/chat-background.js`、`node e2e/chat-workspace.js`、`node e2e/chat-deepseek-fallback.js`、`node e2e/origin-deepseek.js`、`node --test test/origin-deepseek.test.mjs test/deepseek-web.test.mjs test/deepseek-login-prompt.test.mjs test/chat-code-fold.test.mjs test/chat-presets.test.mjs test/ai-agent-runner.test.mjs test/chat-requests.test.mjs` | [ai-and-deepseek.md](ai-and-deepseek.md) |
| 日历快照 | `node e2e/calendar.js`、`node --test test/clist-snapshot.test.mjs` | [ai-and-deepseek.md](ai-and-deepseek.md) |

## 7. 常见任务手册

### 加一个站点设置项

1. `components/settings.jsx`：`DEFAULT_SETTINGS` 加字段（带类型合理的默认值）；
2. `loadSettings()` 归一化分支（缺失→默认，类型错→默认）；
3. UI：设置页六分区之一（`components/settings/AppearanceSection.jsx` 等）或编译器
   分区（`components/compiler/CompilerSettingsSection.jsx`）；布局用
   `SectionCard`/`controls.jsx` 的「组 → 行」结构；
4. 若影响已有行为，在 `lib/settings-io.js` 确认该键已随 `stmt-settings-v1` 整体导出
   （默认是，除非你新开了独立键）；
5. 若是编译器偏好，还要考虑 `ysc-cp-settings-changed` 事件通知已打开的 CompilerDock。

### 加一个新页面

1. `app/<route>/page.jsx`（静态页优先；读 data 用 `lib/data.js`，注意
   `next.config.mjs` 的 `outputFileTracingIncludes`）;
2. 导航入口在 `components/SiteHeader.jsx`（顶栏自适应收纳，按优先级递减）；
3. 站内跳转进度条/悬停预取由 `NavigationProgress` 全局接管，无需页面内处理；
4. 错误兜底自动落到 `app/error.jsx`，确认该页的离线提示语义是否需要定制。

### 加一个新 OJ 平台

1. `lib/platforms.js` 注册元数据（徽章/标签/颜色，客户端安全纯数据）；
2. `scripts/lib/` 新增抓取模块（走 `http.mjs`；反爬用 Playwright），
   `scripts/fetch.mjs` 加 `runXxx()` 与 CLI 参数；
3. `data/<platform>/contests.json + problems/{id}.json` 结构对齐现有平台；
4. `scripts/build-index.mjs` / `lib/data.js` 覆盖新目录；`offline-manifest.json`
   路由、`ContestsBrowser` 类型筛选（`lib/contest-type.js`）、`fetch.yml` 流程同步；
5. 若题面为中文（如牛客），抓取时直接写 `statementZhMd`，来源芯片标「官方中文」；
6. **【强制同步】原站完整网页内嵌与一键提交扩展适配**：
   - 在 `lib/origin-platforms.mjs` 的 `ORIGIN_PLATFORMS` 注册原题/提交/记录 URL 解析器、域名、会话 Cookie 与语言关键词；
   - 在 `extensions/ac-bridge/src/config.js` 的 `PLATFORM_SPECS` 与 `DEFAULT_EXT_SETTINGS.cookiePlatforms` 注册新平台；
   - 在 `extensions/ac-bridge/src/adapters/` 新增适配器（`getLanguages` / `submit` / `pollVerdict`）并登记到 `adapters/index.js`；
   - 在 `extensions/ac-bridge/manifest.json`（`host_permissions` + `content_scripts[1].matches`）与 `extensions/ac-bridge/rules/frame-headers.json`（`requestDomains`）补齐域名；
   - 运行 `npm run ext:pack` 检查开发包，`npm run ext:pack:store` 生成商店包，并确认 `node --test test/origin-bridge.test.mjs` 的平台对齐守卫通过。

### 改 Service Worker / 离线策略

见 §3.4 的检查单。特别提醒：任何新缓存桶要加入 `ALL` 数组（activate 清理白名单），
否则每次部署 activate 会把它删掉。
