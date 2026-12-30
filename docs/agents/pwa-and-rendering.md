# Service Worker / PWA、题面渲染链与整场导出

> 所属总纲：[AGENTS.md](../../AGENTS.md)

本文承接原 `AGENTS.md` §3.4、§3.5、§3.9 与原 §2 中的 SW 校验命令。

## SW 语法检查命令（原 §2）

验证 SW 改动（两条都必须通过）：

```bash
node --check lib/pwa/sw-source.js
node --input-type=module -e "const {SW_SOURCE}=await import('./lib/pwa/sw-source.js'); new Function(SW_SOURCE)"
```

## 3.4 Service Worker / PWA

- HTML 与 RSC 并发切页共用在途构建号探测。成功的网络响应直接交给页面，副本通过 `event.waitUntil` 后台写缓存。慢缓存、换版与离线回退回归见 `test/sw-runtime.test.mjs`。

源码 `lib/pwa/sw-source.js`（字符串）→ `app/sw.js/route.js` 注入
`__AC_SW_VERSION__`（构建时间 + commit SHA）→ 预渲染 `/sw.js`。缓存桶：
`ac-shell`（首页壳）/ `ac-pages`（页面+RSC）/ `ac-assets`（`/_next/static`）/
`ac-runtime`（编译器 WASM）/ `ac-imgs`（牛客图床）。

**导航版本门卫**（2026-11-14，根治「用户偶发看到旧版界面/旧设置弹窗/翻页失灵」）：

- `next.config.mjs` 全站注入 `X-AC-Build` 响应头（= `VERCEL_GIT_COMMIT_SHA`）；
  `app/ac-build.json/route.js` 是轻量探测端点。
- `navigationHandler`：缓存命中时先 `getBuild()`（TTL 5min + 800ms 超时，离线零等待）
  → 缓存构建号 ≠ 线上（含无版本头的存量旧条目）→ **网络优先**、失败回退缓存；
  一致或探测失败 → 照旧 SWR 秒开 + 后台 revalidate。
- **`rscHandler` 同样有门卫**（2026-11-17 补）：`_rsc` 缓存键只是几个请求头的哈希、
  与构建号无关（Next 15 的 `setCacheBustingSearchParam`），部署后同一链接算出的 URL
  不变 → 旧构建的载荷必然命中。现在缓存载荷的 `x-ac-build` ≠ 线上 → 网络优先
  （失败回缓存），并且 `revalidate(req, servedBuild, event.clientId)` 带上 servedBuild
  ——RSC 路径也能触发 `AC_STALE_RELOAD`（旧实现的 `revalidate(req)` 让它永远不触发）。
- **探测失败不再长时间盲判**：`getBuild()` 的 catch 只把已知值顺延
  `BUILD_RETRY_TTL`（60s），旧实现每次失败都顺延满 `BUILD_TTL`(5min)，网络抖动时
  会连续五分钟把旧构建当成「线上最新」。
- `revalidate()` 发现秒开页属旧构建 → postMessage `AC_STALE_RELOAD` →
  `components/PwaRegister.jsx` 按 sessionStorage 构建号去重后 `location.reload()`
  一次（防循环）。**最后一道防线是错误边界自愈**：页面 `<meta name="ac-build">`
  与 `/ac-build.json` 不一致时 `app/error.jsx` 会删掉本页缓存条目再重载一次
  （见 §3.1）；手动出口「清理页面缓存并刷新」只删 `ac-pages`/`ac-shell`。
- 改 SW 的检查单：① 无模板字符串；② `node --check` + `new Function` 通过；
  ③ `test/sw-build-guard.test.mjs` 跑过；④ 离线回退路径仍然可用（门卫网络失败要
  回缓存，不能白屏）；⑤ 缓存桶名不随版本换（换桶会清掉用户离线题库）。

其它 SW 要点：RSC 离线未命中 307 回整页导航（绝不能把 503 HTML 当 flight 载荷）；
`pruneAssets` 用 `asset_refs__` 保护仍在被引用的 chunk；`activate` 不删
`compiler-runtime-v1`（用户手动下载的运行时）。编译器 worker 与 `/compiler-js/*` 依赖
使用 `<meta name="ac-build">` 的 BUILD_ID 版本查询串；SW 预取键、主线程 Worker URL、
C++ 的 bridge/shared 必须同版本，离线依赖固定 `ac-runtime` 桶里的精确 URL。不改变桶名，
保留已缓存的旧 worker 以服务旧页面；更新 WASM 时按 §3.6 的显式运行时下载策略另行处理。

## 3.5 题面渲染链

`statementMd`（英文）+ `statementZhMd`（中文）→ `lib/statement-segments.js`
`pairSegments()` 按段配对（`splitBlocks` 会跟踪公式状态，跨空行的大公式不切段）→ `ProblemStatementViewer`（来源芯片/浮标）→
`StatementBody`（marked + KaTeX + highlight.js；`MathPre`/`math-detect.js`
先探测公式再决定渲染路径；`img-dedup.js` 去掉中英段重复图片）。样例渲染
`SamplesSection`（支持 LaTeX，复制原始文本）。改动这条链注意： KaTeX/highlight
客户端运行时（`KatexRuntime`/`HighlightRuntime`）是全局挂载的，别在页面里重复初始化。

**数学处理全在 `lib/render.js` 的 `renderRich`（2026-11-17 重构，改动前先读文件头）**：
公式被抽成惰性 token（`<code class="zs-math">`），客户端 `KatexRuntime` 再换成 KaTeX，
服务端只输出 token。抽公式的顺序本身就带语义，别随意调换：

1. fenced/`inline code` 先进 token —— 但**单反引号里的成对 `$…$` 会被切出来**单独渲染
   （CF 交互题把输出格式写成行内代码，公式得能显示；围栏代码块与 `<pre>` 一律不动）。行内代码允许段内软换行，不跨空行、列表项和标题。`normalizeInteractionFormat` 仅对 `?` / `!` 开头的交互格式还原三份一致的变量或含省略号命令的下标序列，不要对普通代码全局替换；
2. 丢弃 `\style{opacity:0…}` 这类不可见 TeX（CF 愚人节题的隐藏提示）；
3. 兼容 CF 源码级 `$$$`/`$$$$$$`；交互表这类 `$ / $$` 紧跟 `\begin{env}` 的块先按
   「找配对 `\end{env}` + 同种收尾定界符」整块抽出（1552h 体内夹着行内 `$`、1060h 定界符
   写成单个 `$` 却跨空行），再处理 `$$…$$`（只认块边界，行内降级为行内公式）；
4. 严格行内 `$…$` → 宽松行内（容忍定界符内侧空白，带金额/CJK/跨段/跨句守卫）→
   **裸 TeX 抢救**（定界符彻底丢失的历史数据，按「不含空格的长命令 + 括号/单词边界」包回 `$…$`）
   → **裸下标/上标抢救**（只剩 `p_i`/`t_{k}`/`c_{i,j}`/`10^9` 这种没有 TeX 命令的公式片段，
   全库曾有 165 个题面直接显示下划线原文；带「不跨空格 + 标识符/文件名/URL/代码段/纠 ext」守卫）；
5. 最后一遍清掉配不成对的 `$` 残标。

所有公式内容统一过 `decodeMathEntities`（`&lt;` 这类实体）+ `fixDoubleEscape`，
非 ASCII 数学字形（U+1D400 区）的「字形 + ASCII 孪生」重复会被折叠成一份。

**体检脚本**：`node scripts/audit-statement-render.mjs`（`--list N`/`--only cf-gyms`/`--json`）
把全库题面渲染一遍，统计「渲染后仍能看到裸 TeX / 字面 `$` / 字形重复 / 未解析占位符」——
动渲染层或改抓取解析后跑一次，数字应只降不升。

**XSS 最后兜底**：所有 HTML 出口——包括 MT/AI 译文这类绕过正常管线的入口——最终
都过 `lib/render.js` 的 `sanitizeRichHtml`（parse5 白名单重建，URL 解码后校验协议）。
新增任何「用户/外部内容进 DOM」的入口时，确认它也被这条链覆盖。PDF 题面经
AI 整理生成的静态 `<svg>` 配图在 `renderRich` 中先行隔离再包裹为 `<figure class="stmt-svg">`，
同样必须经过 `sanitizeRichHtml`（放行静态几何/渐变/marker/text 元素与安全颜色/坐标属性，
拦截 `<script>`/`<foreignObject>`/`<image>`/动画标签、`on*` 事件与外链 `url(...)`）；
`splitBlocks` 追踪 `inSvg` 防止多行 `<svg>` 被空行拆段，`lib/img-dedup.js` 的
`extractVisualKeys` / `dedupVisuals` 负责对照模式下的同图与同指纹 SVG 去重。

## 3.9 整场题目导出

正式赛（`ContestDetailsView`）与模拟赛（`SimulatorContestView`）共用一个
`components/ContestExportButton.jsx`：三种版式（`zh` / `en` / `both`）。`both`
是**中文整段在前、英文整段在后**的顺序排版（不是左右两栏），避免窄栏把公式和
表格挤坏。两个出口都按 ICPC 题集排版：封面 + 题目清单，**每题强制从新页开始**，
绝不让两道题共享一页。轻量常量与文件名工具在 `lib/contest-export-modes.mjs`
（首屏可静态引用；按钮内部再**动态 import** 生成器，避免把 KaTeX 塞进比赛页首屏包）。

**PDF 出口（主路径，直接下载文件，不调用 `window.print`）**：

- `lib/contest-pdf.mjs`（浏览器专用）：每题先渲染成一张 682px 宽的窄画布
  （`foreignObject` + `data:image/svg+xml,...`，**不能用 `blob:`**，Chrome 会把
  画布标记为污染），再按首页/续页高度切片，重新合成 794×1123 的 A4 页面；
  题头、续页页眉、页脚线与页码由 canvas 绘制，页码/书签在 PDF 里是矢量对象。
- `lib/contest-pdf-layout.mjs` 是纯排版参数（页高、题头高度、切片、封面分栏、
  页码），`lib/pdf-images.mjs` 是无依赖的图片 PDF 写入器（JPEG `DCTDecode`、
  UTF-16BE 中文书签、矢量 ASCII 页脚），两者都有单测。
- 分页保护：`table` / `pre` / `img` / `figure` 是原子块，**`.sample-block` 不是**
  （一个样例说明可能很长，锁成整块会浪费半页；样例框本身是 `pre`，仍然受保护）。
  AtCoder 常见的「一个段落 + 多个 `<br>`」输入格式块（高度 ≤ 420px）也按原子块处理，
  尽量让格式块整体留在同一页；紧邻的引导句（“如下”“as follows”）和前置的
  `h2/h3/h4` 会并进同一区间。DOM 测量与 SVG 栅格化可能差一行，断点会额外提前
  `BLOCK_KEEP_SLACK`（16px）；**不要**把 slack 写进区间坐标，否则相邻块会重叠并
  触发连续回退（会把整页内容挤到下一页）。
- `analyzeRenderedCanvas()` 会扫描画布，用最后一个非白像素行估算 `yScale`，并按
  `#f7f8fa` 背景带找出每个 `pre` 的真实像素范围；`alignPreRanges()` 再把这些范围
  映射回 DOM 坐标（标题/引导句用相对偏移带入）。精确区间只留 2px 间隙，标题跟随
  区间只保留约两行（`HEADING_KEEP_NEXT`），普通原子块才用 16px 漂移保护。
  `planSlices()` 的 `findBreak` 可返回 `{ y, force }`：原子块给出的强制提前断点
  不再被“切得太靠前就丢弃”的保护逻辑覆盖，否则表格/样例框会被硬切。
- 第三方图床图片必须经 `/api/img?url=` 同源代理（`inlineImages(root, { proxy: true })`），
  否则 CORS / 画布污染会让导出失败；代理只放行题库图床域名、HTTPS、8MB 以内的图片。
- `marked` 留下的空 `<p></p>` 会在 DOM 与 SVG 之间产生不同的外边距折叠，导出前
  已在 `lib/contest-export.mjs` 清掉，别再加回来。

- 题面按需从 `/api/problems/<platform>/<id>` 拉取（并发 4、组件内缓存），所以
  正式赛页面不需要把整场题面塞进 RSC 载荷；模拟赛题单来自 URL hash / localStorage。
  模拟赛的「本站比赛」链接只用 `/contests/sim/<id>`，不要把 `#data=` 分享载荷写进
  导出文档（300 题时可达数百 KB）。
- 每题固定输出两个链接：本站 `/problems/<platform>/<id>` 与原题 `problem.url`
  （缺失时用 `originalProblemUrl`）。未收录的模拟赛题输出占位页 + 原题链接。
- HTML 出口：`lib/contest-export.mjs` 生成自包含文档（公式用 KaTeX 的 MathML
  输出，离线可排版），每题同样 `break-before: page`。缺译/缺英文时在页面内标注
  回退，不要输出空题。
- 回归：`test/contest-export.test.mjs`、`test/contest-pdf-layout.test.mjs`、
  `test/pdf-images.test.mjs`；端到端 `e2e/contest-export.js` 直接监听下载事件，
  校验 `%PDF-1.4`、页数 ≥ 题目数 + 1、HTML 单栏结构与模拟赛导出。
