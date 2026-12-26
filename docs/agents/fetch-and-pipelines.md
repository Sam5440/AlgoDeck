# 抓取管线、翻译整理、cf-gyms 与 CI 工作流

> 所属总纲：[AGENTS.md](../../AGENTS.md)

本文承接原 `AGENTS.md` §3.8 与原 §2 中的抓取、回填、归一化和 cf-gyms 命令。

## 抓取与回填命令（原 §2）

```bash
# 以下命令会写数据或下载资源。使用已有快照开发时无需抓取。
npm run fetch:init     # ABC 10 / ARC 5 / AGC 5 / CF 10 / 牛客 10 场
npm run fetch:ci       # 本地增量预设，实际定时参数见 .github/workflows/fetch.yml
npm run translate      # 只补 AI 翻译
node scripts/backfill-judges.mjs --contests 30 # 按公开比赛时间补题型和非传统题检查器，复用 TRANSLATE_* 配置
npm run index          # 只重建 data/index.json
npm run normalize-ids  # 题目 id/文件名归一（Windows 安全字符集，幂等；加 --dry-run 只报告）
npm run runtime        # 只下载浏览器编译器运行时
npm run language-services # 按锁定依赖准备 clangd 与 BasedPyright，dev 和两种 build 均自动执行
npm run ext:pack       # 校验全平台对齐并打包本地开发版至 dist/dev/ac-bridge-extension.zip
npm run ext:pack:store # 生成符合 Edge Add-ons 商店规范的生产包与图标/宣传图至 dist/edge-store/，并同步手动下载包至 public/downloads/ac-bridge-extension.zip
```

cf-gyms 有独立工作流，`fetch.mjs` 尾阶段也会调用题面回填：

```bash
node scripts/fetch-cf-gyms.mjs                # 增量（列表前3页新赛+ID补扫+题面，38min 预算）
node scripts/fetch-cf-gyms.mjs --mode problems  # 只跑题面 + 每轮推 200 个老 ID 补扫
node scripts/fetch-cf-gyms.mjs --mode verify    # 完整性校验（缺漏退出码 1；--repair 回填后复验）
node scripts/fetch-cf-gyms.mjs --mode status    # JSON 进度统计
node scripts/fetch-cf-gyms.mjs --mode problems --title-match 'icpc|ccpc' --since 2006-01-01 --no-sweep --fast-problems
node scripts/fetch-cf-gyms.mjs --mode attachments --shard 1/3 --minutes 110  # 整场题册 PDF 拆分
```

## 3.8 抓取管线（scripts/）

- 批处理共享 `scripts/lib/util.mjs` 导出的 `pLimit`（实现位于 `lib/task-queue.mjs`）：
  并发数必须是正安全整数，FIFO 入/出队 O(1)，同步返回、同步异常与异步拒绝都会
  释放名额。围栏散文补译在每题任务名额内串行，不能在同一限流池中嵌套排队造成死锁。
  HTTP 非成功响应应取消未读 body；4xx（除 429）不重试，失败重试耗尽立即返回。纯逻辑
  回归位于 `test/task-queue.test.mjs`、`test/http-get.test.mjs` 与 `test/fence-translate.test.mjs`。
- `fetch.mjs` 主管道：`updateClistSnapshot()`（Clist 前 62 天～后 92 天，含时区余量，分页写
  `data/clist.json`，失败保留旧快照）→ `runAtCoder()` / `runCodeforces()`（Playwright 过 CF）/
  `runNowcoder()` → `collectProblems()` → `runTranslate()` → **`runGymPhase()`** →
  `writeCiLog()`。CI 参数 `--abc 3 --arc 1 --agc 1 --cf 3 --nc 2 --backfill 10
  --translate-limit 120 --gym-pages 60 --gym-minutes 10 --gym-translate-limit 40`。
  CF 按结束时间排序，并额外扫描最近 14 天内仍缺题面的场次，补偿定时任务延迟或漏触发。
  缺失题单元数据或本地题单不完整的比赛也要重试，扫描判定取题库 API 与 contests.json 已登记题号的并集。
  平台阶段互相隔离（单平台失败不阻断）；翻译阶段先 `pingLLM` 探活，401/403 中止
  整轮（Key 失效时别打满无效请求），并发池收到 401/403 置 `authAborted` 跳过余量。
  **原文语言前置判定（2026-12-07 起，改翻译队列前必读）**：`runTranslate()` 一进来先跑
  `markSourceLanguageProblems()`（逻辑在 `scripts/lib/source-lang-fix.mjs`，判定在
  `lib/zh-source.mjs`），把两类题在送 LLM 之前写成稳定状态 ——
  ① 原文已是中文（`language='zh'` 或「汉字 / (汉字+英文词) ≥ 0.2 且无假名」）→
  `statementZhMd=statementMd`、`translateModel='官方原文'`、删 `translatedAt`；
  ② 没有可翻译正文（纯图片/公式，`cjk===0 && words===0`；章节标题是中文的算①）→
  `translateModel='无需翻译'`，`statementZhMd` 保持空，队列过滤按这个标记跳过。
  **判定口径三处共用**（牛客抓取端 `scripts/lib/nowcoder.mjs` 的 `detectLanguage`、
  翻译队列、数据修复脚本），别各写一份正则：分母必须是**英文词**而不是字母（C++ 代码
  标识符会把「中文正文 + 大段代码」拉到阈值以下，nc370pa 按字母 0.152 误判、按词 0.471
  正确）；**不能剥 ``` 围栏**（牛客正文常整段在围栏里）；日文靠**假名**排除（汉字占比
  再高也不算中文）。旧口径的后果是 19 道题「译完 === 原文」白挂 AI 来源芯片。
  **围栏散文解包（同日）**：牛客正文整段包在 ``` 里时模型会按「代码块原样保留」抄回原文，
  `lib/fence-translate.mjs` 在送翻前把这类散文围栏换成 `[[FENCE_n]]` 标记、译完回填，
  回填后还逐块复查（仍是英文就单独补翻一次，见 `scripts/lib/llm.mjs` 的 `finishFences`）。
  **PDF 题面多模态整理（2026-12-01 起）**：`runTranslate()` 阶段 0 先对未整理的 PDF
  题面（`needsPdfFormat`，纯逻辑在 `lib/pdf-format.mjs`）用 `scripts/lib/pdf-statement.mjs`
  拉取 PDF 并经 `pdftotext` + `pdftoppm` 渲染截图，调用 `formatPdfStatement()`（可用
  `PDF_FORMAT_BASE_URL/API_KEY/MODEL` 单独指定多模态模型，缺省回落 `TRANSLATE_*`；
  `--pdf-format-limit` 默认 20、`--no-pdf-format` 关闭）整理为标准 Codeforces Markdown
  （补全公式、提取 `samples`、把插图绘制为自适应亮暗主题的静态 `<svg>`）并置空译文，
  随后由阶段 1 紧接着翻成中文；抓取阶段的 `fetch-cf-gyms.mjs` 在 `savePdfProblem` 时也会
  尝试同步整理。补跑历史存量用 `node scripts/format-pdf-statements.mjs`（`npm run format-pdf`，
  支持 `--stats` / `--only` / `--pdf-file` / `--pages` / `--translate`）或 `scripts/translate-web.py --format-pdf`。
  **样例说明翻译（2026-11-17 起）**：题面阶段之后单独一段 `samples[].note →
  noteZh`（默认只 atcoder，`--notes-limit`/`NOTES_TRANSLATE_LIMIT` 默认 60 题/轮，
  0 关闭、负数不限）；与题面分开计预算，AtCoder 存量约 2800 题待补。
  **cf-gyms 尾阶段（2026-11-15 起）**：三平台「拉取+翻译」全部完成之后才执行——
  子进程调用 `fetch-cf-gyms.mjs --mode problems`（自执行脚本只能子进程复用）做
  小预算题面回填，随后 `runTranslate({ platforms: ['cf-gyms'], ... })` 把 gym
  缺译题面并入 CI 翻译（reuseOf 存根无 statementMd 天然跳过，PDF 提取文本可译；
  gym 比赛名暂不翻）。`--no-gyms` 整体跳过；ID 补扫（`--gym-sweep` 默认 0）与
  大批量回填仍由每日工作流承担。`--translate-only`（npm run translate）会把
  cf-gyms 与三平台一起翻。
- `fetch-cf-gyms.mjs` cf-gyms：**完整性契约**（列表全扫 → ID 区间 `[100001, max+25]`
  逐个探测，隐藏 gym 也入库 → 题面以 gym 页链接为权威集合并集 → 失败进
  `.attempts.json` 重试账本 → verify 枚举缺漏退出码 1）。准入规则与 `reuseOf` 见
  README。改这里先读文件头 60 行注释，契约细节都在。它被主管道子进程调用时
  SIGTERM 走自身存档退出（完成当前题面 → 保存 attempts/state），超时是收尾不是
  丢弃；注意 `--minutes`/`--max-problem-pages` 在**场次粒度**检查——单场 gym 内
  会超出预算（2026-11-15 实测：pages=3 跑出 pages=10），父进程 `GYM_MINUTES+5`
  分钟的 SIGTERM 才是硬上限。
- **ICPC/CCPC 定向回填与整场题册 PDF（2026-12-07）**：`--title-match 'icpc|ccpc'
  --since 2006-01-01 --no-sweep` 只跑命中场次的题面（准入规则 2 被覆盖，不落
  `pullDecision`）；`--fast-problems` 复用浏览器 cookie 的 `APIRequestContext`
  直取题面 HTML（实测 3.5s/页 vs 页面导航 7.6s/页），识别到质询/解析失败即回退
  nav。`--mode attachments` 处理「整场题面只在 PDF 附件里」的 gym：下载题册 →
  `pdftotext -layout` 按题号标题拆页（目录页识别排除）→ `pdftoppm` 渲染该题页 →
  多模态整理成 CF 格式 + SVG 配图 + 中文译文，`statementPdf` 带 `#page=N`。
  队列合并 `.cache/icpc-gyms/attachments-map.json`（侦察产出）、现场链接与
  `.attempts.json`；缺题库的场次先开 dashboard 解析 `/problem/<X>` 写回
  `contests.json`（磁盘 read-modify-write，避免与长跑互相覆盖）。`--shard i/n`
  按下标取模分片，**每片必须用独立 `CFG_BROWSER_DIR`/`CFG_LIVE_FILE`**——两个
  进程共用同一 Chrome profile 会互相拿到 562B 空白页。本机必须
  `CF_HEADLESS=0 CF_BROWSER_CHANNEL=chrome`（内置 Chromium 会被 Turnstile 挡）。
  `scripts/run-icpc-gyms-loop.sh` 是长跑监督（默认 80 轮 × 50min，SIGTERM 先
  结束 node 子进程并存档）。
- 抓取注意：一律走 `scripts/lib/http.mjs`（超时/UA/重试统一）；对 CF 的任何新抓取
  必须考虑 Cloudflare 质询（现有方案是 Playwright 真实 Chromium，见
  `scripts/lib/cf.mjs`）；风暴熔断（连续质询→全局冷却 5-10min）参数勿随意放宽。
- **AtCoder 题面解析别按 DOM 嵌套猜分支**（`scripts/lib/atcoder.mjs` 的
  `parseAtCoderStatementHtml`）：历史上有四种版式——现代 `div.part > section > h3`、
  2015 年平铺 `section > h3`（abc034/036/041、arc046/050/052/053/055）、2012 年
  h3 与 section 平级（arc001）、`div.part` 内 h3 + section 平级（abc001/arc002）。
  现在统一走「深度遍历 + 遇 h3 切段」，`hr` 丢弃、正文用 `contents()` 取（含裸
  文本节点）。2026-11-16 前的实现按「有没有 div.part」选分支，让上述 28 道老题
  每小时报 `empty statement`、永远进不了库；回归测试见
  `test/atcoder-statement.test.mjs`。
- **CF 题面 HTML→Markdown 别过滤掉 `<script>` 节点**（`scripts/lib/html2md.mjs`，
  2026-11-17 根治 142 道题面数学重复乱码）：CF 页面上 MathJax 已先跑过一遍，原始 TeX
  只剩在 `<script type="math/tex">` 里，页面上能抓到的其它东西（`MathJax_Preview`、
  `nobr[aria-hidden]` 字形树、`MJX_Assistive_MathML`）都是**渲染副产物**。htmlparser2
  把 `<script>` 的 `node.type` 记成 `'script'` 而不是 `'tag'`——按 `type === 'tag'` 过滤
  节点就会把 TeX 原文整段丢掉，只剩字形 + MathML 两份重复（站上的 `𝑛n`）。现在的口径：
  `isContentNode()` 接受 tag/script/style，`isMathJaxArtifact()` 整段跳过生成物，
  `<table>` 走独立块（含嵌在 `<p>` 里的极端情况）。回归测试
  `test/cf-mathjax.test.mjs` + 两个 fixture（原始 `$$$` 版 / MathJax 渲染版）。
- **存量脏题面用 `scripts/repair-statement-math.mjs` 重抓**（`--stats` 枚举 /
  `--dry-run` / `--ids-file` / `--persistent`，断点状态在 `data/cf-gyms/.repair-state.json`，
  不入库）：只改 `statementMd`（+ `fetchedAt`），**绝不覆盖 `statementZhMd`**，写盘前校验
  （无 U+1D400 区字形、去公式后无裸 TeX、长度 ≥ 旧 0.5、英文词重合）。CF 现在必须用
  「真实 Chrome + 持久 profile」（`--persistent`）：headless shell 第二次导航就被
  Cloudflare Turnstile 拦住且不会自过。
- `scripts/lib/ci-log.mjs` 写 `data/ci-log.json`，`/ci` 页与 `CiDashboard` 消费——
  改字段两边同步。`aiCalls` 是请求粒度（含探活和重试），未知用量保留 null。`archive-logs.yml` 归档已结束作业的文本输出到 `ci-logs:jobs/<jobId>.log`，新增业务工作流时同步加入监听名单。日志路由优先匿名读文件；`CI_LOG_READ_TOKEN` 仅用于旧日志回退，签名跳转不能携带 Authorization。
- `.github/workflows/` 有六个工作流。`fetch.yml` 每小时运行主管道，`fetch-cf-gyms.yml`、`fetch-luogu.yml` 和 `nowcoder-history.yml` 每日补库。Gym 的两项 `verify` 设有 `continue-on-error: true`，需要查看报告确认缺漏。另有 `ci.yml` 验证代码（§5）和 `archive-logs.yml` 归档日志。参数以各工作流为准。
- **data/ 纪律**：入库 = `index.json` / `ci-log.json` / `clist.json`（CI 比赛日程快照）/ `cf-gyms/sweep-state.json`
  （ID 补扫游标，CI 续扫依赖）/ 各平台 `contests.json` + `problems/`；**不入库、绝不
  `git add -f`** = `data.zip`、机器本地状态（`.attempts.json` / `.backfill-state.json`
  / `.scan-cursor.json` / `.fetch-state.json` / `.live*.json`）、`data/*/pdf/`
  （PDF 原件只落系统临时目录取字后即删，仓库只存 pdftotext 提取文本 `statementMd`
  + 远端地址 `statementPdf`）。`build-index.mjs` 内容未变时沿用旧 `generatedAt`，
  不产生空 data 提交。
