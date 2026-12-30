# AGENTS.md —— Agent 开发指南

本文仅保留全局核心规范、硬性红线、高频命令与文档索引，避免上下文注入截断。**改动具体模块前，必须先按 §3 索引阅读对应的 `docs/agents/*.md` 专题文档**。发现新约束时：跨模块全局红线写入本文，模块细则写入对应专题文档，不要把长细则重新堆回本文。

**教程同步要求**：功能、交互、设置或布局变更必须同步更新 [`docs/GUIDE.md`](docs/GUIDE.md) 与 [`lib/guide-docs.js`](lib/guide-docs.js)（`/guide` 和 `/guide/[slug]`）。界面或交互改变时，在本地启动服务，运行 `node scripts/capture-guide.mjs`，核对 `docs/images/guide/` 和 `public/images/guide/` 两份相关截图。非默认端口用 `BASE_URL` 指定。

## 1. 项目速览与全局红线

**AlgoDeck**自动抓取 AtCoder、Codeforces、Codeforces Gyms、牛客竞赛、洛谷五个平台的题目。生产站点 <https://ac.yslsy.top>，仓库 <https://github.com/Sam5440/ac.isam.top>，Next.js 15 App Router + React 19 + Tailwind 4 + Node 22，部署 Vercel。`scripts/` 抓取并生成 `data/` 下的 JSON；Next.js 页面与 API 读取随部署发布的文件，无后端数据库；IDE、编译器和个人记录在浏览器中运行，翻译与 AI 可经站内 API 转发。

1. **工作树与 `data/` 纪律**：开工前运行 `git status -sb`。两种构建和 `npm run index` 都会写 `data/index.json`；若已有改动，用隔离副本构建，避免覆盖原文件。不要手改 `data/`，也不要 `git add -f` 忽略文件、PDF 原件或机器本地状态文件（如 `.attempts.json` / `.fetch-state.json` / `data.zip`）。
2. **部署与构建边界**：新增读 `data/` 的路由必须同步更新 `next.config.mjs` 的 `outputFileTracingIncludes`；COOP/COEP（`credentialless`）全站保留（编译器交互运行依赖 `SharedArrayBuffer`）；Vercel 上 `os.tmpdir()` 与项目目录跨设备，staging 目录建在项目盘内，勿跨盘 `rename`。数据提交的 `[skip ci]` 只跳过 GitHub Actions，`vercel.json` 仅 `[vercel skip]` 跳过构建；纯日志/数据分支参照 `ci-logs` 禁用部署。
3. **SW 与错误边界**：`main` 是生产分支，部署后 SW 对照 `X-AC-Build` 处理旧页面缓存。`lib/pwa/sw-source.js` 用外层模板字符串导出，内部**禁用反引号**，改后必须通过 §2 两条 SW 校验及 SW 回归。`/api/*` 直接放行不缓存；新增缓存桶必须加入 `ALL` 数组。不要移除 `app/error.jsx` 与 `global-error.jsx`。
4. **安全与隐私边界**：AI Key 永不进仓库（示例文件只放占位符，用户 Key 仅存本机 `localStorage`）。私有化平台明文只在内存，渲染必须传 `offlineOnly`，绝不发往 `/api/mt/*` 或 `/api/problems`。所有外部/译文 HTML 与静态 `<svg>` 出口必须经 `lib/render.js` 的 `sanitizeRichHtml`。原站内嵌与扩展**任何情况下都不自动绕过验证码**。出站代理（`/api/ai/proxy`、`/api/mt/[channel]`、`/api/img`）维持域名白名单、大小/速率上限与 DNS 钉死防 SSRF。
5. **状态与数据一致性**：新增设置项必须同步改三处（`components/settings.jsx` 的 `DEFAULT_SETTINGS`、`loadSettings()` 归一化与对应设置 UI）。新增 `localStorage` 键区分设置与设备数据，只有 `lib/settings-io.js` 的 `SETTING_KEYS` 参与导出。题名纯文本出口统一经 `lib/problem-title.mjs` 拍平；任何从 URL 推导的 id/文件名必过 `lib/problem-id.mjs`。不要把 `private` 加入 `lib/platforms.js` 的 `PLATFORMS`（展示层用 `ALL_PLATFORMS`）。改配色走 `lib/themes.js` 与 `THEME_BOOTSTRAP`（Tailwind `@custom-variant dark (&:is(.dark *))`，靠根元素类切换，别在组件里写死颜色）。
6. **架构唯一入口**：题目页 IDE、模拟赛 `CompilerDock` 与独立 `/ide` 共用 `components/compiler/CodeEditor.jsx`（Monaco）和 `lib/ide-keymap.mjs` 快捷键注册表，禁止再挂重复 `keydown` 监听。AI 对话只在 `ChatPanel` 浮窗打开，不塞回 IDE 侧栏。原站内嵌面板默认不加载 iframe（`DEFAULT_ORIGIN_EMBED.autoLoad = false`）；扩展三端版本（`extensions/ac-bridge/manifest.json`、`extensions/ac-bridge/src/config.js`、`lib/origin-bridge.mjs`）与 `public/downloads/ac-bridge-extension.zip` 必须严格对齐。

## 2. 高频命令速查

```bash
npm ci                 # 全新检出时按锁文件安装，Node 22.x（.nvmrc）
npm run dev            # predev 校验或下载 C++ 运行时，再启动 http://localhost:3000
npm run build          # 重建索引，检查或下载编译器运行时，执行 next build
npm run build:fast     # 同样重建索引并检查运行时，跳过公开题目和比赛详情的批量预渲染
npm run start          # 启动已构建的站点
npm test               # node --test "test/*.test.mjs"，浏览器检查另跑（§4）
npm run index          # 只重建 data/index.json
npm run runtime        # 只下载浏览器编译器运行时
npm run language-services # 按锁定依赖准备 clangd 与 BasedPyright，dev 和两种 build 均自动执行
npm run ext:pack       # 校验全平台对齐并打包本地开发版至 dist/dev/ac-bridge-extension.zip
npm run ext:pack:store # 生成 Edge Add-ons 商店生产包至 dist/edge-store/，同步 public/downloads/ac-bridge-extension.zip
```

验证 SW 改动（两条都必须通过）：

```bash
node --check lib/pwa/sw-source.js
node --input-type=module -e "const {SW_SOURCE}=await import('./lib/pwa/sw-source.js'); new Function(SW_SOURCE)"
```

> 抓取、AI 翻译、题型检查器回填、题号归一化与 `cf-gyms` 命令见 [`docs/agents/fetch-and-pipelines.md`](docs/agents/fetch-and-pipelines.md)；私有化密文打包与校验命令见 [`docs/agents/private-vault.md`](docs/agents/private-vault.md)。

## 3. 架构与专题文档索引（按改动模块必读）

| 改动模块 | 专题文档 | 涵盖主题（含原章节对照） |
| --- | --- | --- |
| 路由、原站内嵌与扩展、服务端数据、设置与存储、模拟赛、首页布局 | [`docs/agents/routes-and-data.md`](docs/agents/routes-and-data.md) | 完整路由表、原站内嵌五条硬约束、百度统计与错误边界、数据层与 `outputFileTracingIncludes`、键位规划、模拟赛与首页网格（原 §3.1–§3.3） |
| Service Worker、PWA、题面渲染、公式/SVG、整场导出 | [`docs/agents/pwa-and-rendering.md`](docs/agents/pwa-and-rendering.md) | 缓存桶、`X-AC-Build` 导航/RSC 门卫、`renderRich` 抽公式链与 XSS/`<svg>` 兜底、PDF/HTML 整场导出与分页保护（原 §3.4、§3.5、§3.9） |
| 编译器、语言服务、Monaco、IDE、Markdown 编辑 | [`docs/agents/compiler-and-ide.md`](docs/agents/compiler-and-ide.md) | 双通道运行、切题动效、`CodeEditor`、clangd/Pyright、PCH 缓存、工作区绑定 `workspace.json`、快捷键注册表、布局/标签持久化与 Markdown 编辑器（原 §3.6 及原 §3.6c IDE 末段） |
| AI 服务商、MT、代理安全、日历快照、AI 浮窗、Agent、DeepSeek | [`docs/agents/ai-and-deepseek.md`](docs/agents/ai-and-deepseek.md) | `ChatWindow` 浮窗、代码折叠/HTML 产物、DeepSeek 扩展通道与后台静默同步、AI Web Worker 三条硬约束、Agent `<run>` 协议、出站代理安全与 `/calendar`（原 §3.6c、§3.7） |
| 私有化加密题面与免密分享 | [`docs/agents/private-vault.md`](docs/agents/private-vault.md) | `private-vault.mjs` 命令、信封格式、内存明文红线、30 天免密与 `#p=` 链接安全边界、`offlineOnly` 与 `problemOverride`（原 §3.6b） |
| 抓取管线、翻译前置判定、PDF 整理、cf-gyms、CI 工作流 | [`docs/agents/fetch-and-pipelines.md`](docs/agents/fetch-and-pipelines.md) | 抓取/回填命令、`pLimit`、原文语言前置判定、围栏解包、PDF 多模态整理、cf-gyms 契约与分片隔离、AtCoder/CF 解析、工作流与 `data/` 纪律（原 §3.8） |
| 历史陷阱、Playwright E2E 清单、常见开发手册 | [`docs/agents/pitfalls-and-playbooks.md`](docs/agents/pitfalls-and-playbooks.md) | 全部 25 条历史陷阱（保留原编号 1–25）、原 §4 与各模块 E2E 回归速查、加设置项/新页面/新平台/改 SW 手册（原 §6、§7 及 §4 E2E） |

**其它仓库文档**：
- [`docs/GUIDE.md`](docs/GUIDE.md) 与 [`lib/guide-docs.js`](lib/guide-docs.js)：用户教程（同步要求见本文开头）。
- [`docs/EXTERNAL-REFERENCES.md`](docs/EXTERNAL-REFERENCES.md)：外部引用总表（依赖、上游二进制、CDN、代理白名单、抓取上游、226 个外链域名）。新增或替换任何外部来源后同步更新。
- [`docs/COMPILER-BENCHMARK.md`](docs/COMPILER-BENCHMARK.md) 与 [`docs/ARCHITECTURE-REVIEW-2026-12-14.md`](docs/ARCHITECTURE-REVIEW-2026-12-14.md)：编译器测速与架构审查记录。
- [`README.md`](README.md) 与 [`lib/changelog.js`](lib/changelog.js)：面向用户的功能/部署说明与版本日志（发布功能时更新后者）。
- 历史报告（`FIX-REPORT.md` / `OPTIMIZATION-REPORT-*` / `PLAN-*` / `TEST-REPORT*`）为存档，更新时**只增不改**已有结论。

## 4. 测试约定

- 使用 `node:test` 和 `node:assert/strict`。测试文件按模块命名为 `<模块>.test.mjs`，用例标题描述触发条件与可观察结果，按行为类别用 `describe()` 分组。
- 优先测纯逻辑；用 Node 22 的 `context.mock.timers` 与 Promise 调度器验证时间边界，避免真实等待。文件、网络与浏览器状态用注入、临时目录或内存模拟，避免写入发布数据。
- 按模块分组运行：`npm run test:ai`、`test:ide`、`test:compiler`、`test:settings`、`test:data`、`test:origin`、`test:calendar`；常规回归仍运行完整的 `npm test`。用 `npm run test:coverage` 检查覆盖趋势，不设单文件覆盖率门槛。
- **命名守卫**：保留 `package.json` 中的显式测试 glob。类测试命名（`*.test.*`/`*.spec.*`/`*-test.*`）只允许在 `test/` 且必须是 `.test.mjs`；`e2e/` 下禁止含 `test`/`spec` 字样，详见 `test/guard-test-discovery.test.mjs`。
- Playwright E2E 单独运行（默认 `http://127.0.0.1:3000`，可用 `BASE_URL` 指定本地端口/生产构建）；完整脚本与模块映射表见 [`docs/agents/pitfalls-and-playbooks.md`](docs/agents/pitfalls-and-playbooks.md)。

## 5. 提交与部署约定

- 提交用中文说明和 conventional 前缀（如 `fix(pwa): 修复离线回退`）。推送前运行 `npm test` 与 `npm run build:fast`；`ci.yml` 在 `main` 推送及 PR 时用 Node 22 执行 `npm ci`、`npm test` 和完整 `npm run build`。
- 对照初始状态检查 `git status -sb`、`git diff` 和 `git diff --cached`，特别留意 `data/index.json` 与 `package-lock.json`。只逐项 `git add <path>`，不用 `git add -A`。保留用户已有修改和暂存内容，不无条件回滚文件或变基。
- 推送前核对目标分支。经确认合并 CI 数据时若索引冲突，先合并各平台数据，再运行 `node scripts/build-index.mjs` 并检查差异。脚本写 JSON 统一用 `scripts/lib/util.mjs` 的 `writeJson` 原子写入。
