<div align="center">

<h1>AlgoDeck</h1>

<p>
  <strong>面向算法竞赛的多平台本地优先工作台</strong><br />
  <sub>Local-First Competitive Programming Workbench · 读题、双语对照、浏览器内编译、AI 助教、原站提交与模拟赛一站集成</sub>
</p>

<p>
  <a href="https://ac.yslsy.top"><img src="https://img.shields.io/badge/Live_Demo-ac.yslsy.top-111827?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo" /></a>
  <a href="https://github.com/Sam5440/ac.isam.top/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Sam5440/ac.isam.top/ci.yml?branch=main&style=for-the-badge&label=CI&logo=githubactions&logoColor=white" alt="CI Status" /></a>
  <a href="https://github.com/Sam5440/ac.isam.top/actions/workflows/fetch.yml"><img src="https://img.shields.io/github/actions/workflow/status/Sam5440/ac.isam.top/fetch.yml?branch=main&style=for-the-badge&label=Auto_Sync&logo=githubactions&logoColor=white" alt="Auto Sync" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Problems-33%2C300%2B-2563eb?style=flat-square" alt="Problems 33,300+" />
  <img src="https://img.shields.io/badge/Contests-6%2C500%2B-0891b2?style=flat-square" alt="Contests 6,500+" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Clang_22_%2B_Pyodide-WASM-654ff0?style=flat-square&logo=webassembly&logoColor=white" alt="WASM Compilers" />
  <img src="https://img.shields.io/badge/PWA-Offline_Ready-10b981?style=flat-square&logo=pwa&logoColor=white" alt="PWA Offline Ready" />
</p>

<p>
  <a href="https://ac.yslsy.top">在线体验</a> ·
  <a href="docs/GUIDE.md">完整使用教程</a> ·
  <a href="#核心能力">核心能力</a> ·
  <a href="#界面一览">界面一览</a> ·
  <a href="#架构设计">架构设计</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#部署与自动化">部署与自动化</a> ·
  <a href="https://github.com/Sam5440/ac.isam.top/issues/new">提交反馈</a>
</p>

<br />

<img src="docs/images/guide/29-studio-workbench.png" alt="AlgoDeck Studio Nova 多面板工作台" width="100%" />

</div>

---

## 为什么做 AlgoDeck？

刷算法题时，选手往往需要在多个 OJ 网页、翻译插件、本地 IDE、对拍脚本、比赛日历与 AI 对话窗口之间来回切换。**AlgoDeck** 将这一切收拢进一个 **无需注册、无后端数据库、支持离线运行的浏览器工作台**：

- **全域题库持续同步**：聚合 **AtCoder、Codeforces、Codeforces Gyms（含近二十年 ICPC/CCPC 真题）、牛客竞赛、洛谷**五大平台，目前已收录 **33,300+ 道题目 / 6,500+ 场比赛**（简体中文覆盖率 99.9%），由 GitHub Actions 持续增量更新。
- **开箱即用的浏览器内编程**：内置 **Clang/LLVM 22 WASM（C++11–26 + `bits/stdc++.h`）**、**Pyodide（Python）**、**`clangd` & `BasedPyright` 语言服务**与 **Error Lens**，打开网页即可写码、自动对拍与交互式运行。
- **Local-First 隐私优先架构**：题面数据随静态构建发布，代码草稿、做题记录、AI 密钥、模拟赛计时与加密私有题明文全部留在你的本机浏览器中；一键缓存最近 30–200 场比赛，断网也能完整读题与编译。

> 📖 **3 分钟快速上手**：查看附带 35+ 张实拍截图的 [**完整使用教程（docs/GUIDE.md）**](docs/GUIDE.md)，或直接在站内访问 [`/guide`](https://ac.yslsy.top/guide)。

---

## 核心能力

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧭 Studio Nova 多面板工作台</h3>
      <ul>
        <li>默认 <strong>Studio 多面板布局</strong>（支持一键切换经典单栏），题面、代码编辑、运行测试与 AI 面板支持拖拽互换、自由缩放、折叠与单面板全屏。</li>
        <li>完整 6px 间距体系，深度适配桌面、平板、折叠屏与手机端（含手机专用代码键盘）。</li>
        <li>内置日间、夜间、墨水屏、多套模板主题、自定义 CSS 与多字体按模块独立配置。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🌐 逐段双语对照与多渠道翻译</h3>
      <ul>
        <li>支持<strong>中英对照 / 纯中文 / 纯英文</strong>实时切换，每段清晰标注译文来源芯片，自动去重对照模式下的重复图片与 SVG。</li>
        <li>三层译文优先级链：<strong>CI 归档 AI 译文</strong> + <strong>本机实时机翻</strong>（DeepL / 有道 / 彩云 / 讯飞，IndexedDB 缓存）+ <strong>用户自定义 OpenAI 兼容接口</strong>。</li>
        <li>KaTeX 数学公式无损保护、样例说明独立翻译、PDF 题面多模态整理与静态 SVG 安全渲染。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ 浏览器内编译器与 IDE</h3>
      <ul>
        <li><strong>C++（Clang/LLVM 22 WASM）</strong> + <strong>Python（Pyodide）</strong>双语言运行，支持<strong>样例自动对拍（AC/WA 差异定位）</strong>、<strong>SharedArrayBuffer 阻塞交互运行</strong>与停顿编译检查。</li>
        <li><strong>语言智能</strong>：内置 <code>clangd</code> 与 <code>BasedPyright</code> 提供补全与静态诊断，配套 <strong>Error Lens</strong> 行级稳定期高亮提示。</li>
        <li>支持非传统题 / Special Judge 的 <strong>QuickJS WASM 检查器</strong>；独立 <code>/ide</code> 工作台支持多文件管理、本地目录绑定与 ZIP 打包导入导出。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🤖 AI 助手与原站一键提交</h3>
      <ul>
        <li><strong>双源 AI 对话</strong>：原生支持通过配套扩展代理 <strong>DeepSeek 网页版</strong>（免 API Key），也支持任意 OpenAI 兼容服务商，自动附带题面、样例与最近编译报错上下文，支持思考深度配置与编辑器内 AI 代码补全。</li>
        <li><strong>薄原语原站扩展（MV3）</strong>：安装 <a href="extensions/ac-bridge/README.md">AlgoDeck 原站联动扩展</a>（Edge 商店 / 手动 ZIP）后，可在题目页内嵌五大 OJ 原站、同步登录态、自动填码并回写评测结果；<strong>绝不自动绕过任何验证码</strong>。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>⏱️ 模拟赛、私有题库与整场导出</h3>
      <ul>
        <li><strong>自定义模拟赛（<code>/simulator</code>）</strong>：跨平台自由组题、独立计时、难度/时间排序与 <code>#data=</code> 无服务器链接分享。</li>
        <li><strong>私有化加密题库（<code>/contests/private</code>）</strong>：基于 AES-GCM 的本地加密信封，明文仅存于内存，绝不发往服务端或第三方翻译。</li>
        <li><strong>ICPC 风格整场导出</strong>：一键导出排版精美的 <strong>PDF</strong> 或离线自包含 <strong>HTML</strong> 题集，含封面题单、每题强制分页与分页保护。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📦 PWA 离线题库与赛程日历</h3>
      <ul>
        <li><strong>一键离线同步</strong>：在设置中预取最近 30–200 场比赛的完整页面、公式字体与编译器运行时，高铁/无网环境照常训练。</li>
        <li><strong><code>X-AC-Build</code> 版本门卫</strong>：Service Worker 导航与 RSC 请求自动核对构建号，兼顾缓存秒开与发版自愈。</li>
        <li><strong>赛程与数据可观测</strong>：内置 Clist 跨平台比赛日历（<code>/calendar</code>）、本机浏览历史（<code>/history</code>）与实时 CI 抓取看板（<code>/ci</code>）。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 界面一览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/guide/01-home.png" alt="自定义小组件首页" />
      <br /><sub><strong>可拖拽小组件首页</strong> · 四列瀑布流与实时统计</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/guide/05-problem-bilingual.png" alt="逐段双语对照阅读" />
      <br /><sub><strong>逐段双语对照</strong> · KaTeX 公式保留与来源芯片</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/guide/31-studio-error-lens.png" alt="Error Lens 与浏览器内编译" />
      <br /><sub><strong>浏览器内编译 + Error Lens</strong> · Clang 22 WASM 与 clangd 诊断</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/guide/32-studio-ai-tabs.png" alt="AI 助手双源对话" />
      <br /><sub><strong>AI 助手</strong> · DeepSeek 网页代理与自定义服务商会话隔离</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/guide/26-problem-origin-embed.png" alt="原站内嵌与一键提交" />
      <br /><sub><strong>原站内嵌与一键提交</strong> · 五大 OJ 登录态同步与判题回写</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/guide/11-simulator-contest.png" alt="自定义模拟赛" />
      <br /><sub><strong>自定义模拟赛</strong> · 跨平台组题、计时统计与链接分享</sub>
    </td>
  </tr>
</table>

---

## 收录平台与数据规模

数据随 GitHub Actions 持续增量同步，无需手动维护数据库（以下为当前快照规模）：

| 平台 | 收录场次 | 收录题目 | 元数据来源 | 题面抓取与中文策略 | 难度体系 |
| --- | ---: | ---: | --- | --- | --- |
| **AtCoder**（ABC/ARC/AGC） | 802 | 3,088 | [kenkoooo](https://kenkoooo.com/atcoder/) JSON | HTTP 抓取英文题面 + CI AI 翻译（含样例说明独立翻译） | 实验难度 ⌀ |
| **Codeforces** | 2,020 | 12,834 | [CF API](https://codeforces.com/api) | Playwright 真实 Chromium 抓取 + CI AI 翻译 | CF Rating |
| **Codeforces Gyms** | 2,023 | 5,012 | 全列表扫描 + ID 区间补扫 | 逐题抓取 + PDF 多模态整理；每日定向回填 2006+ ICPC/CCPC 真题 | 复用原题评级 / 未评级 |
| **牛客竞赛**（官方赛） | 1,430 | 8,516 | 官方赛列表 + 历史场次补扫 | 服务端官方中文直入（含 SVG 公式还原为 LaTeX） | 官方分级 |
| **洛谷** | 259 | 3,861 | 题号递增补库 + 公开赛题单 | 服务端官方中文直入（少量英文原题走 AI 翻译） | 洛谷难度 |
| **私有化平台**（`private`） | 按需 | 按需 | 仓库加密信封（AES-GCM） | 客户端密码解锁、仅存内存，永不上传第三方 | 自定义 |

<details>
<summary><strong>查看数据完整性契约（CF Gyms 四层保障）与 AI 翻译质量约定</strong></summary>

#### CF Gyms 准入与零缺漏契约
- **两条准入规则**（持久化于 `contests.json` 的 `pullDecision` / `reuseOf`）：
  1. 题名唯一命中站内 Codeforces 题库 → 仅存 `reuseOf` 存根复用原题面，不重复抓取；
  2. 官方发起或任一题通过人数 > 100 才拉取题面（`--title-match 'icpc|ccpc' --since 2006-01-01` 显式放行历史区域赛真题）。
- **四层防缺漏保障**：列表全扫 → ID 区间逐个补扫（隐藏 Gym 不遗漏）→ 失败进入 `.attempts.json` 重试账本 → `--mode verify` 枚举全部缺失并以退出码 `1` 告警。

#### AI 翻译质量约定（`scripts/lib/llm.mjs`）
- 数学公式 `$…$` / `$$…$$` 与代码段逐字符原样保留；
- Markdown 结构与段落顺序严格一致，小节标题按 OJ 惯例统一翻译；
- 严格 JSON 结构化输出（`titleZh` / `bodyZh`），解析异常自动降级不中断管线；
- AtCoder 样例说明（`samples[].note`）独立翻译为 `samples[].noteZh`，随中英切换同步展示。

</details>

---

## 架构设计

AlgoDeck 采用 **Git-as-Database + Static/ISR Edge + Local-First Browser** 架构：零常驻后端数据库，最大限度降低运维成本，同时把计算与隐私留在用户浏览器端。

```mermaid
flowchart LR
  subgraph CI["GitHub Actions 定时管线"]
    F1["AtCoder / CF / 牛客 / 洛谷 / Gym 抓取"]
    F2["AI 翻译 & 非传统题 Checker 生成"]
    F3["Clist 赛程快照 & 索引构建"]
    F1 --> F2 --> F3
  end

  subgraph Repo["Git 仓库快照"]
    D["data/*.json + data/index.json"]
  end

  subgraph Web["Next.js 15 App Router (Vercel)"]
    SSR["按需 SSG 页面 & 分页查询 API"]
    PROXY["安全出站代理 (/api/ai/proxy · /api/mt · /api/img)"]
    SW["PWA Service Worker (X-AC-Build 版本门卫)"]
  end

  subgraph Client["用户浏览器 (Local-First)"]
    UI["Studio Nova 工作台 + Monaco + KaTeX"]
    WASM["Clang 22 WASM / clangd + Pyodide / Pyright + QuickJS"]
    STORE["localStorage / IndexedDB / Cache API"]
    EXT["AlgoDeck 原站联动扩展 (MV3 薄原语)"]
  end

  CI -->|Bot 自动提交| Repo
  Repo -->|构建期读取| Web
  Web <-->|HTML / RSC / 离线预取| Client
  UI <--> WASM
  UI <--> STORE
  UI <-->|受控消息通道| EXT
```

<details>
<summary><strong>展开查看项目目录结构</strong></summary>

```text
app/                         # Next.js 15 App Router 页面与 API
  page.jsx                   # 自定义小组件首页
  problems/                  # 题库筛选 + 题目详情（Studio 工作台 / 经典模式）
  contests/                  # 比赛列表、详情、模拟赛 (/sim) 与私有加密赛 (/private)
  ide/                       # 独立 IDE 工作台（多文件、终端、本地目录绑定）
  simulator/                 # 自定义模拟赛管理与组题
  calendar/  history/  ci/   # 比赛日历 / 浏览历史 / CI 抓取看板
  guide/  settings/          # 分级图文教程中心 / 6 分区设置页
  privacy/extension/         # 配套扩展中英日三语隐私政策
  sw.js/  ac-build.json/     # PWA Service Worker 与版本门卫端点
  api/                       # 分页查询、模拟赛核验、MT/AI/图片安全代理
components/                  # React 19 UI 组件（studio / ide / compiler / chat / origin / home / settings）
lib/                         # 纯逻辑模块（数据层、渲染与 XSS 净化、编译器、AI 服务商、SW 源码、整场导出）
extensions/ac-bridge/        # Manifest V3 薄原语原站联动与 DeepSeek 代理扩展
scripts/                     # 多平台抓取管线、AI 翻译、索引构建、WASM 运行时与语言服务准备、扩展打包
data/                        # 自动生成的题库 JSON 快照与全量索引（勿手改）
test/                        # node:test 单元测试套件（纯函数与隔离注入）
e2e/                         # Playwright 真实浏览器端到端回归脚本
docs/                        # 使用教程（GUIDE.md）、Agent 开发指南（docs/agents/）与外部引用表
.github/workflows/           # 每小时/每日抓取、CI 校验与日志归档工作流
```

</details>

---

## 快速开始

### 环境要求

- **Node.js 22.x**（见 `.nvmrc`）
- 仓库已内置题库快照，**本地启动站点与运行单元测试无需任何 API Key 或外部数据库**。

### 1. 安装依赖并启动

```bash
git clone https://github.com/Sam5440/ac.isam.top.git algodeck
cd algodeck
npm ci
npm run dev
```

`npm run dev` 会自动校验并下载浏览器端 C++ 运行时与语言服务（`clangd` / `BasedPyright`），随后启动开发服务器：`http://localhost:3000`。

### 2. 运行测试与本地构建

```bash
# 运行全部单元测试（node:test）
npm test

# 按模块分组测试
npm run test:ai         # AI 服务商、对话与 DeepSeek 代理
npm run test:ide        # IDE、Studio 工作台与快捷键
npm run test:compiler   # 编译器、clangd/Pyright 与 Error Lens
npm run test:origin     # 五平台原站适配器与扩展对齐守卫
npm run test:data       # 题库索引、查询、题号归一化与教程

# 生产构建（build:fast 跳过公开题目批量预渲染，适合本地验证）
npm run build:fast
npm run start
```

<details>
<summary><strong>Playwright 浏览器端到端回归与扩展打包命令</strong></summary>

```bash
# 首次运行 Playwright 前安装 Chromium
npx playwright install chromium

# 启动本地服务后在另一终端运行（可用 BASE_URL 指定地址）
node e2e/site-shell.js          # 首帧主题、IDE 配色联动、按需预取与导航进度
node e2e/problems-browser.js    # 题库筛选、重试、键盘与亮暗主题
node e2e/contests-browser.js    # 比赛分页、筛选 URL 与窄屏布局
node e2e/simulator-flow.js      # 模拟赛创建、计时、分享与切题
node e2e/contest-export.js      # 整场 PDF / HTML 导出校验
node e2e/origin-embed.js        # 原站内嵌与扩展交互守卫
node e2e/mobile-layout.js       # 320 / 390 / 430px 移动端适配回归

# 打包浏览器扩展
npm run ext:pack                # 本地开发包 → dist/dev/ac-bridge-extension.zip
npm run ext:pack:store          # Edge 商店合规包 → dist/edge-store/ 并同步 public/downloads/
```

</details>

<details>
<summary><strong>可选：本地运行数据抓取与翻译维护脚本</strong></summary>

如需在本地执行增量抓取或 AI 翻译，请参考 `.env.example` 创建 `.env.local`（已 gitignore）：

```env
TRANSLATE_BASE_URL=https://your-llm-proxy.example.com/v1
TRANSLATE_API_KEY=sk-...
TRANSLATE_MODEL=your-model-name
CLIST_API_KEY=...
# 可选：TRANSLATE_CONCURRENCY / TRANSLATE_LIMIT / ABC_SCAN / CF_SCAN / BACKFILL
```

常用维护命令：

```bash
npm run fetch:init        # 初始化抓取 ABC / ARC / AGC / CF / 牛客最新若干场并翻译
npm run fetch:ci          # 本地增量预设
npm run translate         # 仅补充缺失中文翻译
npm run index             # 仅重建 data/index.json
npm run runtime           # 仅下载浏览器 C++ 编译运行时

# CF Gyms 专项抓取与完整性校验
node scripts/fetch-cf-gyms.mjs
node scripts/fetch-cf-gyms.mjs --mode verify
node scripts/fetch-cf-gyms.mjs --mode problems --title-match 'icpc|ccpc' --since 2006-01-01 --no-sweep --minutes 15

# 洛谷与牛客历史补库（支持断点续跑）
node scripts/fetch-luogu.mjs --problems --target 3500 --minutes 30
node scripts/nowcoder-history.mjs --scan --times --statements --budget 1500 --minutes 45
```

</details>

---

## 部署与自动化

### 一键部署至 Vercel

1. Fork 本仓库并推送到你的 GitHub 账号（连同 `data/` 快照）。
2. 在 [Vercel](https://vercel.com) 导入仓库，Framework Preset 自动识别为 **Next.js**。
3. 根目录 [`vercel.json`](vercel.json) 已配置构建命令 `npm run build`、跳过标记 `[vercel skip]` 以及禁止 `ci-logs` 分支触发部署。
4. 在 Vercel 环境变量中配置 `NEXT_PUBLIC_SITE_URL`（你的生产域名，如 `https://ac.yslsy.top`），即可点击 **Deploy**。

> `X-AC-Build` 响应头自动读取 Vercel 注入的 `VERCEL_GIT_COMMIT_SHA`，Service Worker 版本门卫开箱即用，无需额外配置。`CLIST_API_KEY` 与翻译密钥仅需配置在 GitHub Actions，无需暴露给 Vercel。

### GitHub Actions 自动化工作流

| Workflow | 触发周期 | 核心职责 |
| --- | --- | --- |
| [`fetch.yml`](.github/workflows/fetch.yml) | 每小时（`23 * * * *`） | 刷新 Clist 赛程快照 → 抓取 AtCoder / CF / 牛客最新赛与 14 天 CF 补扫 → 回填历史题面 → 并发 AI 翻译 → CF Gyms 尾阶段回填与翻译 → 重建索引并提交 |
| [`fetch-cf-gyms.yml`](.github/workflows/fetch-cf-gyms.yml) | 每日 20:47 UTC | CF Gyms 全列表增量、ID 补扫、ICPC/CCPC 历史真题回填与完整性 `verify` |
| [`fetch-luogu.yml`](.github/workflows/fetch-luogu.yml) | 每日 02:13 UTC | 洛谷题库递增补库与公开赛题单同步（中文原题直入） |
| [`nowcoder-history.yml`](.github/workflows/nowcoder-history.yml) | 每日 03:37 UTC | 牛客历史官方赛枚举、开赛时间与题面分轮补齐 |
| [`ci.yml`](.github/workflows/ci.yml) | Push `main` / PR | Node 22 下执行 `npm ci`、`npm test` 与完整 `npm run build` |
| [`archive-logs.yml`](.github/workflows/archive-logs.yml) | 工作流结束后 | 自动归档脱敏后的作业文本日志至 `ci-logs` 孤儿分支供 `/ci` 站内查阅 |

<details>
<summary><strong>配置 GitHub Actions Secrets（附 gh CLI 命令）</strong></summary>

| Secret | 必填 | 说明 |
| --- | :---: | --- |
| `TRANSLATE_BASE_URL` | ✅ | OpenAI 兼容翻译接口地址 |
| `TRANSLATE_API_KEY` | ✅ | 翻译服务 API Key |
| `TRANSLATE_MODEL` | ✅ | 翻译模型名称 |
| `CLIST_API_KEY` | ✅ | [clist.by](https://clist.by) 赛程 API Key |
| `AI_PROXY_ALLOWED_HOSTS` | 可选 | `/api/ai/proxy` 额外放行的自定义服务商域名白名单 |

```bash
gh secret set TRANSLATE_BASE_URL -b "https://your-llm-proxy.example.com/v1"
gh secret set TRANSLATE_API_KEY  -b "sk-..."
gh secret set TRANSLATE_MODEL    -b "your-model-name"
gh secret set CLIST_API_KEY      -b "..."
```

</details>

---

## 文档与生态

- 📖 [**完整使用教程**](docs/GUIDE.md)（站内在线版：[`/guide`](https://ac.yslsy.top/guide)）—— 4 个学习阶段、15 篇图文指南，覆盖工作台、编译器、AI 助手、模拟赛与离线配置。
- 🧩 [**AlgoDeck 原站联动扩展**](extensions/ac-bridge/README.md) —— [Microsoft Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/gibokamnbbipmoahpncpmigaamljlakk) · [隐私政策与权限声明](https://ac.yslsy.top/privacy/extension)。
- 🛠️ [**开发者与 Agent 架构文档**](AGENTS.md) —— 全局红线、模块专题索引（[`docs/agents/`](docs/agents/)）、测试与提交规范。
- 🔗 [**外部依赖与引用总表**](docs/EXTERNAL-REFERENCES.md) —— 上游二进制、CDN、代理白名单与抓取来源完整审计记录。
- 📝 [**更新日志**](lib/changelog.js) —— 完整版本演进记录。

---

## 致谢与版权声明

- **工程参考**：早期 UI 与浏览器 C++ 运行时构建参考自 [ys_problem_web](https://github.com/Sam5440/ys_problem_web)（[ysdaily.isam.top](https://ysdaily.isam.top/)）。
- **核心开源项目**：Next.js · React · Tailwind CSS · Monaco Editor · KaTeX · highlight.js · Clang/LLVM WASM · `@algoproclub/clangd-wasm` · Pyodide · `browser-basedpyright` · QuickJS Emscripten · Playwright。
- **版权声明**：全部题面、测试样例与竞赛元数据版权归 AtCoder、Codeforces、牛客竞赛、洛谷及各原出题人所有；站内简体中文译文由 AI 生成或来自官方公开题面，仅供算法学习与技术交流使用。

---

<div align="center">
  <sub>如果 AlgoDeck 对你的刷题与竞赛训练有帮助，欢迎点一颗 ⭐ Star 或通过 <a href="https://github.com/Sam5440/ac.isam.top/issues">GitHub Issues</a> 提出建议！</sub>
</div>
