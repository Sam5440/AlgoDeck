# 页面路由、原站内嵌、数据层与客户端状态

> 所属总纲：[AGENTS.md](../../AGENTS.md)

本文承接原 `AGENTS.md` §3.1、§3.2、§3.3 的全部细则。

## 3.1 页面路由（app/，App Router）

| 路由 | 类型 | 内容 | 关键组件 |
| --- | --- | --- | --- |
| `/` | 静态 | 可配置仪表盘，个人记录来自本机 | `getHomeData`、`HomeDashboard` |
| `/problems`、`/api/problems` | 静态首屏 + 动态查询 | 平台、难度、关键词筛选，每页 50 题 | `ProblemsBrowser`、`lib/problem-query.mjs` |
| `/problems/[platform]/[problemId]` | 按需 SSG | 题目详情（含底部原站完整网页内嵌与提交） | `ProblemViewShell`、`ProblemStatementViewer`、`OriginPanel`、`AiFab`、`ProblemIde` |
| `/contests` | 静态首屏 + 动态查询 | 比赛列表（类型/站点筛选、关键词搜索，50条/页；筛选项在 URL 中） | `ContestsBrowser`、`lib/contest-query.mjs` |
| `/contests/[platform]/[contestId]` | 按需 SSG | 比赛详情 + 题目清单 | `ContestDetailsView` |
| `/contests/private` | 静态 | 私有化平台入口（加密场次 + 添加提示词 + 加密用法） | `PrivateHub` |
| `/contests/private/[contestId]` | SSG | 私有化比赛：输密码解锁后的题目清单 | `PrivateContestView`、`VaultUnlock` |
| `/contests/private/[contestId]/problems/[index]` | 强制动态 | 私有化题面（浏览器内解密后渲染） | `PrivateProblemView` |
| `/contests/sim/[contestId]` | 强制动态 | 自定义模拟赛详情、题单与统计（题单分享数据在 `#data=` 里）；静态段优先于 `[platform]` | `SimulatorContestView`、`SimTimer` |
| `/contests/sim/[contestId]/problems/[number]` | 强制动态 | 模拟赛专属题面，按题单序号切题并共用比赛计时 | `SimulatorProblemView`、`ProblemViewShell` |
| `/calendar` | 静态 | 比赛日历（读取 CI 的 Clist 快照） | `CalendarView` |
| `/history` | 静态 | 浏览历史（本机 IndexedDB/localStorage） | `HistoryList` |
| `/ci` | ISR 5min | 仓库级 Actions 按页同步近 60 天所有工作流，展开时读取 jobs/steps；`data/ci-log.json` 只补充主抓取产出 | `CiDashboard`、`lib/ci-actions.mjs` |
| `/simulator` | 静态壳 + 客户端题目核验 | 本地比赛列表、搜索分页、新建编辑和批量导入导出 | `components/simulator/Simulator.jsx`、`lib/sim-contest.mjs` |
| `/api/simulator/problems` | 动态 | 核验模拟赛题单并读取题面的抓取、翻译和评级状态 | `lib/data.js`、`lib/sim-contest.mjs` |
| `/ide` | 静态 | IDE 工作台 | `IdePage` → `IdeShell`/`Workbench` |
| `/guide`、`/guide/[slug]` | 静态 / SSG | 站内分级图文使用教程中心（阅读进度仅存设备本地 `ac-guide-progress-v1`） | `GuideHub`、`GuideReader`、`lib/guide-docs.js`、`lib/guide-progress.mjs` |
| `/settings` | 静态 | 设置（6 分区单页切换） | `settings/` 各分区 |
| `/api/mt/[channel]` | 动态 | 浏览器 MT 转发（deepl/youdao/caiyun/iflyrec） | `lib/mt-protect.js` 防滥用 |
| `/api/ai/proxy` | 动态 | AI 接口转发（混合内容降级 + 域名白名单） | `lib/ai-proxy.mjs`、`AI_PROXY_ALLOWED_HOSTS` |
| `/api/img` | 动态 | 题面图片同源代理（PDF canvas；HTTPS + 图床域名白名单） | `lib/image-proxy.mjs`、`lib/secure-proxy.mjs` |
| `/private/vault/[file]` | 预渲染 | 私有化密文信封（AES-GCM，服务端不解密） | `lib/private-data.mjs` |
| `/sw.js`、`/ac-build.json`、`/offline-manifest.json` | 预渲染 | PWA 基础设施 | — |

**原站内嵌面板**（`components/origin/OriginPanel.jsx` + `extensions/ac-bridge/`）的五条硬约束
（2026-12-08）：

1. **默认不加载原站网页**：`DEFAULT_ORIGIN_EMBED.autoLoad = false`，只有用户点「一键提交」/
   「填码进原站」/「打开原题网页」时才渲染 iframe（此前每道题都拉整页，带宽与渲染成本高）。
   改面板交互时别把 reveal 逻辑去掉，`e2e/origin-embed.js` 会校验「默认无 iframe、点提交后出现」。
2. **薄原语扩展 + 网页端适配器（v2.0.0）**：扩展包（`extensions/ac-bridge/`）不包含任何 OJ 业务解析或远程代码执行，只提供受白名单约束的固定原语（`FETCH`、`FILL_FRAME`、`FRAME_SNAPSHOT`、`SYNC_COOKIES`、`CONFIGURE_FRAME`、`GET_AUTH_STATUS`）；全部五平台适配器与人机验证判定在网页端 `lib/origin-adapters/`（`captcha.mjs`、`atcoder.mjs`、`codeforces.mjs`、`nowcoder.mjs`、`luogu.mjs`）完成，后续平台规则变更无需更新扩展。`OriginPanel` 在一键提交条下方渲染 `PlatformSyncBar` 展示五平台登录 Cookie 同步状态与官网登录入口（按钮名「刷新登录状态」，切回页面自动重新检测）。**任何情况下都不自动绕过验证码**。
3. **CF Gym 与 Codeforces 共用域名**：`platformByHostname(host, url)` 按 `/gym/` 路径区分，
   内嵌帧匹配（填码 / 一键提交挑帧）依赖它——只按 hostname 判断会把 gym 帧误判成 codeforces。
4. **三端扩展版本严格对齐与商店合规**：`extensions/ac-bridge/manifest.json` 的 `version`、`extensions/ac-bridge/src/config.js` 的 `EXTENSION_VERSION` 与 `lib/origin-bridge.mjs` 的 `LATEST_EXTENSION_VERSION` 必须保持一致（由 `scripts/pack-extension.mjs` 与 `test/origin-bridge.test.mjs` 守卫）；注意 `chrome.cookies` 权限按 Cookie 实际域与是否 Secure 校验 `manifest.host_permissions`，因此五平台除 HTTPS 页面权限外还需登记 `collectAllOriginDomains().cookieHostPatterns`（含牛客 `nowcoder.com` 与洛谷 `luogu.com.cn` 父域及 `http://` Cookie 权限，`content_scripts` 与 `FETCH` 仍仅限 HTTPS 原站）；`npm run ext:pack:store` 会剥离 `localhost` 权限、将 `STORE_BUILD` 置为 `true` 并审计零 `eval`/远程脚本；公开隐私政策位于 `/privacy/extension`。题目页与模拟赛题面页中
   `OriginPanel` 位于「题目信息」卡片下方，「题目信息」用 `@container` 自适应双栏。
   按 Edge 政策 1.2.4，Edge 版由 Partner Center 和 Microsoft Edge 加载项商店分发更新，网站不提供站外更新机制。题目页面板标题行与设置页扩展分区始终并排显示「Edge 商店安装 / 更新」与「手动下载扩展包」，已连接版本低于 `LATEST_EXTENSION_VERSION` 时显示版本对比、更新提示与变更列表。手动下载包位于 `public/downloads/ac-bridge-extension.zip`，由 `npm run ext:pack:store` 与商店包同步生成，必须与 `LATEST_EXTENSION_VERSION` 一致（`test/origin-bridge.test.mjs` 守卫）。商店包内仍不得含开发文档、`update_url` 或站外更新机制。
   所有构建（含开发版与商店版）默认开启 OJ Cookie 跨站兼容（`cookieCompat: true`）、DeepSeek Cookie 读取（`deepseekCookieSync: true`）及 DeepSeek 后台静默读取（`deepseekBgTab: true`）；Edge 商店上架说明与 `/privacy/extension` 提供中文/English/日本語三语「安装即知情」声明，并在弹窗与选项页提供独立关闭开关。题目页的 `data-login-prompt` 仅在用户主动关闭登录兼容后才触发弹窗；仅扩展弹窗和选项页可保存设置，网页消息不能代替用户修改开关。`chrome.storage.session` 记录本次提示，`chrome.storage.local` 保存不再提醒偏好。

5. **提交与评测分离**：提交前核对目标题目，牛客需交叉检查比赛题单与题面标识。`FILL_FRAME` 必须传本题 `submitUrl`。仅可靠的原站编号可关联判题，未知结果禁止自动重投。`lib/origin-submissions.mjs` 按平台、题号、独立流水持久化到 `ac-origin-submission-v1:`（仅设备本地，不进设置导出，不存代码和认证信息）；刷新只续查本题待判记录。回归运行 `node e2e/origin-submissions.js` 和 `node e2e/origin-nowcoder.js`，均使用模拟回执。

根布局 `app/layout.jsx` 的 `<head>` 有三样东西：`<meta name="ac-build">`、主题引导内联脚本
`THEME_BOOTSTRAP`、**百度统计**。百度统计的脚本标签必须真的出现在 HTML 源码里（百度
「代码安装检查」抓的是源码，客户端动态插入的 tag 它看不到），所以是
`<script async src={BAIDU_HM_SRC}>` 而不是 `next/script`；`window._hmt` 队列在同一
`<head>` 里先初始化。站内是客户端路由，`<BaiduAnalytics />`
（`components/BaiduAnalytics.jsx`）补报 `_trackPageview`：**用 History API
（pushState/replaceState + popstate）而不是 `usePathname`/`useSearchParams`**——
布局里的组件在「只改查询串」的跳转（题库翻页、切平台）时拿不到新的 searchParams，
会整批漏报（2026-11-25 浏览器实测；`history.pushState.name` 为空是 Next 自己的匿名
包装链回我们的函数，属正常）。首屏不补报（否则与 hm.js 自动上报重复），上报路径由
`lib/baidu-analytics.mjs` 的 `trackPath` 生成并丢弃 hash（模拟赛 `#data=`
分享载荷不进统计）。换站点标识只改 `lib/baidu-analytics.mjs`。

`app/error.jsx` 与 `global-error.jsx` 是最后防线，不要移除。错误边界的三件事
（2026-11-17 起，见 §3.4）：

1. **归类**：消息经 `lib/error-classify.mjs`（纯函数，有单测）分成
   `stale`（旧构建残留：`ChunkLoadError` / `reading 'call'` / Safari 的
   `Importing a module script failed.` / 旧 chunk 被 404 成 HTML 的 MIME 报错…）、
   `server`（RSC 渲染期异常）、`unknown`，文案各自不同；
2. **自愈**：页面 HTML 里的 `<meta name="ac-build">`（`app/layout.jsx` 注入，值来自
   `lib/build-id.mjs`）与线上 `/ac-build.json` 不一致 → 删掉「本页」缓存条目并
   `location.reload()` 一次（`sessionStorage['ac-stale-reload']` 按构建号去重，
   与 `PwaRegister` 共用同一键）；
3. **出口与报错反馈**：主动作是「刷新页面」（旧版是 `reset()` 原地重渲同一棵坏树，对缓存引起
   的错误无效），另有「清理页面缓存并刷新」（只删 `ac-pages`/`ac-shell`，
   保留离线题库 `ac-assets` 与编译器运行时）。`app/error.jsx` 与 `app/global-error.jsx` 共用
   `lib/error-report.mjs`：直接展示完整报错信息（类型、消息、digest、完整堆栈、cause 链、
   构建号、环境与脱敏 URL，始终剥离 `#hash` 与敏感查询参数且绝不读取 `localStorage` 密钥），
   提供一键复制、自动下载 `.log` 报错日志文件（按签名在 `sessionStorage['ac-error-log-auto-downloaded-v1']`
   去重，避免重复刷屏；`stale` 换版自愈触发重载时不误下），并醒目提醒与一键跳转预填好的
   GitHub Issues 反馈页。单测见 `test/error-report.test.mjs`。

## 3.2 服务端数据层

- 非传统题的 `check(input, expected, actual)` 通过时返回 `true`，拒绝时返回 1–300 字的中文原因，源码包含中文注释。`JUDGE_SHOW_REASONS=0` 在构建时关闭原因显示。`checkedResult` 将检验通过的不同输出计为通过，同时保留 `textVerdict` 和原始差异用于展示。

- 公开题的 `judge` 保存题型、原文与样例指纹和非传统题检查器源码。索引只带 `judgeType`。抓取后优先处理新题和变更题，主抓取还会重试最近 30 场，每轮默认最多 60 题，`JUDGE_LIMIT=0` 可关闭自动生成。检查器只在 QuickJS 中运行，浏览器端由独立 Worker 加载外置 WASM（单文件版的二进制转义可能被生产压缩破坏）。变更后在生产构建上跑 `node e2e/sample-checker.js`。

- 公开题的切题条使用 `getContestNavigation`，从同一份摘要索引按平台与题号取数据，避免逐题读取整场题面。当前题的 `getProblemWithReuse` 结果也传给 `ProblemIde`，仅当平台和题号匹配时复用。
- `ProblemMetaCard` 的「出现时间」取原比赛 `startTime`（公开题 `contest`、模拟赛 `entry`、私有题解锁后的 `payload`），用 `formatDateTime` 显示北京时间。无可靠时间时显示「暂无记录」，不使用抓取、入库或模拟赛计时替代。
- 「提交 Issue」只预填「题目有误」草稿。`lib/problem-issue.mjs` 从公开原题构造链接，禁止附加模拟赛别名、题单或 URL 片段；私有题仅用路由参数构造无密码地址，不传解密数据。
- `lib/data.js` 按需读完整题面，`lib/problem-index.js` 读取 `data/index.json`。题库首屏与 API 共用 `queryProblems`。比赛首屏与 API 直接使用 `lib/contest-data.mjs` 的 `getContestPage`，避免函数包追踪全部题面。索引和各平台 `contests.json` 按 `mtimeMs:size` 缓存，比赛排序也按快照复用，不要原地修改缓存数组。
- 两个列表通过 `components/usePagedQuery.js` 统一处理 URL、取消请求与重试。只有键入关键词时防抖，原始输入与规范化查询键分离，相同键不得中断在途请求。页码钳制只替换当前历史条目。
- 同页点击顶栏「题库」或「比赛」时，Next.js 不会重新挂载列表，也不会触发 `popstate`。`SiteHeader` 的 `onNavigate` 通过 `resetCurrentList` 让已挂载的列表清空筛选并保留后退记录。回归见 `e2e/site-shell.js`。
- `scripts/build-index.mjs` 按 `lib/platforms.js` 的 `PLATFORMS` 汇总五个平台。`stats.byPlatform` 记录规模，`problems` 是全量摘要。`recentProblems` 按比赛时间排序，`recentFetchedProblems` 按抓取时间排序，最多 200 条。后者缺失时回退扫描题面，空数组表示没有记录。两条路径共用 `lib/recent-problems.mjs`，重建用 `npm run index`。
- 题目记录字段：`id/platform/index/title/titleZh/statementMd/statementZhMd/samples/
  timeLimitMs/memoryLimitMb/tags/difficulty/translateModel/reuseOf?`，以及样例说明
  译文的题级元数据 `noteTranslatedAt/noteTranslateModel`。
- `samples[]` 结构：`{input, output, note?, noteZh?}`。**AtCoder 的样例说明挂在
  「Sample Output N」小节末尾，抓取时被摘进 `samples[].note`，不在 `statementMd`
  里**——所以题面翻译管线覆盖不到它，必须走独立的「样例说明翻译」阶段（2026-11-17
  起：`scripts/fetch.mjs` runTranslate 第 3 段 / `scripts/translate-web.py --notes`），
  队列口径由 `lib/sample-notes.js` 统一（有实质 note、无 noteZh、`language !== 'zh'`）。
  渲染在 `components/SamplesSection.jsx`，随 `useProblemLang` 的 en/zh/both 模式切换。
  `reuseOf`（cf-gyms → codeforces 原题）在题目页渲染时合并原题面——见
  `lib/data.js` 的 `getProblemWithReuse()`，题目页、单题 API 和模拟赛核验共用此入口。
- `outputFileTracingIncludes`（next.config.mjs）按路由声明 data 文件依赖——**新增读
  data 的路由必须同步加**，否则 Vercel 函数里缺文件。
- `data/metadata.json` 在构建期由 `scripts/build-index.mjs` 从索引摘要生成。题目与比赛
  详情路由明确保留按需题面文件；schema v1 的动态模拟赛核验回退需要逐题文件。Next.js
  将部分静态预渲染路由的 trace 合并，因此不能把静态 HTML/JSON 路由 `.nft.json` 的题面数
  当成部署函数依赖；以实际预渲染 `.html`/`.body` 为产物边界。动态的 schema v2 模拟赛 API
  必须只追踪摘要。两种构建末尾都执行 `scripts/check-build-traces.mjs`，纯函数回归在
  `test/build-trace-check.test.mjs`；修改 `outputFileTracingIncludes` 时同时检查实际部署路由。

## 3.3 客户端状态与设置（最大的一致性约束）

主设置存储于 `localStorage['stmt-settings-v1']`，由
`components/settings.jsx` 统一管理：

- `DEFAULT_SETTINGS`（~L69）是唯一事实来源；读取时经**逐字段迁移/归一化**（旧键
  `stmt-lang`、旧 `ai`/`chat` 字段迁移进来）。**新增设置项必须同时改三处**：
  1. `DEFAULT_SETTINGS` 加默认值；
  2. `loadSettings()` 里的归一化逻辑（容忍缺失/旧格式，绝不信任存储内容）;
  3. 对应分区 UI（`components/settings/` 或 compiler 分区）。
- 消费方：`useSettings()` Context；题面语言用 `useProblemLang(platform)`（牛客有独立
  「默认翻译」开关）。
- 译文样式定义与校验在 `lib/translation-style.mjs`（纯模块），视觉库在
  `app/translation-style.css`；`TranslationBlock` 把统一设置应用于题目标题、译文
  及样例说明。译文效果保存在 `zhStyle.presets` 数组中，可组合下划线、边框/背景和
  文字效果；同一互斥组（如下划线类型）再次选择会替换旧效果，「无」清空全部效果。
  译文经 `renderRich(..., { translation: true })` 标记纯文本，代码、公式、图像与来源
  标签不会被样式覆盖；样式测试在 `test/translation-style.test.mjs`，浏览器回归在
  `e2e/translation-style.js`。
- 设置导出/导入由 `lib/settings-io.js` 管理。新增 localStorage 键时区分设置和设备数据，只有 `SETTING_KEYS` 中的设置参与导出。导出内容可能含 AI 配置，测试使用模拟存储，不把真实备份放进仓库或日志。
- 键位规划（勿新增前缀冲突）：
  - `stmt-settings-v1` 全部站点设置 / `stmt-custom-themes-v1` 自定义主题
  - `ysc-cp-settings-v1` 编译器偏好 / `ysc-cp-draft-<problem>-<lang>` 代码草稿
  - `ysc-vec-mdppy-i6` IDE 侧栏布局（含嵌入题目页的 `compact`）/ `ysc-tbs-kqmwjz-r9` IDE 已打开标签 / `ysc-uia-qznhxe-b3` IDE 界面偏好（Markdown 模式与分屏、展开的文件夹、最近文件）——均为设备本地数据，不进设置导出
  - `stmt-chat-sessions-v1-<scope>` 站内 AI 多会话（`lib/chat-store.js` 从 `stmt-chat-v1-<scope>` 迁移旧单会话数组）；`stmt-chat-group-v1-<scope>` 题名、平台与 DeepSeek 本地书签。`scope` 为题目 ID，未绑定题目用 `global`。清空本机对话时覆盖这三种键。
  - `stmt-chat-float-v1` AI 浮窗位置与尺寸（`ChatWindow`）；与会话、书签一样属于设备数据，不进设置导出。
  - `ac-deepseek-opened-day-v1` 当天是否主动打开过 DeepSeek 官网的本地日历日期 `YYYY-MM-DD`（`lib/deepseek-login-prompt.mjs`，设备本地数据，不进设置导出）
  - `ac-studio-classic-tip-v1` Studio 工作台经典布局提示的设备本地展示计数与「以后不再提醒」标记（最多显示 10 次，不进设置导出）
  - `ac-studio-layout-v1` Studio 工作台布局（4 槽位模块映射、标签归属与顺序、列宽/行高比例、折叠态，schema v2；瞬时全屏态不落盘）；设备本地界面状态，不进设置导出
  - `ac-guide-progress-v1` 使用教程阅读进度（slug → 标记已读时间，仅本设备），不进设置导出
  - `ac-simulator-contests-v1` 模拟赛定义与本机计时（设备本地数据，不进设置导出）
  - `ac-private-unlock-v1` 私有化平台「记住 30 天」的密码（设备本地数据，不进设置导出）
  - IndexedDB：MT 翻译缓存（`lib/zh-store.js`）、编译运行时（Cache API）
- 主题：`lib/themes.js` 模板主题 + `<html>` 上 `data-theme`/`dark`/`eink` 类。首帧防
  闪白靠 `app/layout.jsx` 的 `THEME_BOOTSTRAP` 内联脚本（服务端生成）——改主题机制时
  两侧必须同步。`SettingsProvider` 读取本机配置后才能同步主题和自定义 CSS，手动模式不写 IDE 配色。全局设置只从 `lib/home-config.mjs` 引入首页校验，避免通过 `lib/home-layout.mjs` 把 HTML 解析器带入所有页面。

模拟赛定义、总计时、每题用时与完成状态保存在 `ac-simulator-contests-v1`，
`useSimContest` 在详情和专属题面之间同步。分享链接的 `#data=` 只携带比赛定义，
接收者独立保存计时；旧 `/simulator` 分享链接仍可导入编辑。分享有两种编码：
默认百分号编码 JSON，`shareMode: 'base64'` 时改用 Base64URL（只含字母数字与 `-_`，
避免短链接服务破坏 `%`/`+` 等字符）；`decodeSimShare` 自动识别两种格式并容忍一次性
百分号重编码。模式随比赛保存在本机，比赛内切题沿用同一模式。题目用 `platform:id`
和重复出现次数生成状态键，题面导航则用题单序号区分重复题。暂停后修改题单时，
`reconcileSimProblems` 按原题、别名和分值迁移状态；导入同 ID 的比赛生成新 ID，
导出运行中的比赛按导出时刻结算并暂停。右侧平均评级只计算有数值评级的题目。
题目显示标签为「位置编号 + Excel 列名式字母」（1A、2B…、27AA），由 `simProblemLabel`
生成；排序（`sort: { by: 'original'|'time'|'difficulty', dir: 'asc'|'desc' }`）保存
在比赛定义里并随分享链接携带，`orderSimProblems` 返回 `{ problem, sourceIndex }`——
`sourceIndex` 始终是题单原始下标，题目链接/计时键/编译器草稿都不随排序改变；缺少
原比赛时间或难度评级的题恒排最后。`/api/simulator/problems` 返回 `startTime`
（该路由的 `outputFileTracingIncludes` 必须包含 `./data/*/contests.json`）。
模拟赛编译器按题单序号选题，草稿与自定义样例按 `platform:id` 存储。`problems/layout.jsx` 中的 `SimulatorProblemSession` 按比赛常驻，共享核验结果和当前题面。整批链接用 `simContestLinks` 编码一次。切题或退出时先按原键保存待写入内容。端到端回归为
`node e2e/simulator-flow.js`（可设 `BASE_URL`），纯逻辑测试在 `test/sim-contest.test.mjs`。

首页布局（`/settings#home`）只用主设置键，点击「保存布局」才写入模式 `homeLayoutMode`、可视组件 `homeWidgets` 和高级 HTML `homeLayout`。组件按优先级排列为 `{ id, type, params, w, h }`，可重复类型，不存坐标。读取与导入都走 `lib/home-grid.mjs` 的 `normalizeHomeConfig`。无显式模式时，非经典的合法旧 HTML（含空字符串）继续用 HTML。无旧自定义内容则用 `DEFAULT_WIDGETS` 的五个组件。空数组是有效布局。

编辑画布用 `packWidgets`（行优先找首个能容纳整个矩形的空位），首页则用 `packMasonry` 按实际内容高度放入当前较短列；窄屏只收拢显示列数，不改存储尺寸。新增可视组件时同步登记 `CATALOG` 的参数白名单、编辑器图标及首页 `WidgetNode` 映射。设置页下方的 `HomeLivePreview` 通过 `/api/home` 取构建期首页数据，并把当前草稿传给同一个 `HomeDashboard` 渲染，不能再用无数据的示意图代替；HTML 仍经过 `parseHomeLayout`。浏览器回归：`node e2e/home-layout-visual.js`、`node e2e/home-widget-grid.js` 与 `node e2e/home-presets-visual.js`（可设 `BASE_URL`）。

桌面默认四列，新组件占两列、高度按类型，画布随最下方组件伸缩，不设固定视口高度。列表组件的 `params.limit` 由高度自动匹配（`height * 2 - 1`，最高 15 条），`createWidget` 与指针/面板共用的 `resizeWidget` 都会同步条数，编辑器不再提供手工条数输入。读取旧设置会按已存高度重算，切换屏宽不重算；「恢复默认四列布局」只替换可视草稿。

手机回归 `node e2e/mobile-layout.js`（支持 `BASE_URL`）覆盖 320 / 390 / 430px。顶栏「更多」在手机上按顶栏而非触发按钮定位；设置行的多个操作允许换行，首页编辑器底部操作栏与语言浮钮需分别可点。

手机单列首页按内容自然高度纵向排列；多列首页由 `ResizeObserver` 测量每个模块的实际高度，再用绝对定位紧凑补位，避免长列表通过共享网格行把其他列的后续模块推远。所有小组件禁止单独滚动条。编辑器仍使用固定行高网格。检查稀疏列表时要量末条内容到下一模块的距离，只检查页面宽度会漏掉大段留白。

`e2e/home-presets-visual.js` 会按 `CATALOG` 与允许的宽高枚举组件，在 639/640、1023/1024 和 1440px 测量。`test/home-grid.test.mjs` 用固定种子检查跨列回填：每次放置时，任何更高且尺寸足够的空位都不应被跳过。
