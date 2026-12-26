# AI 基础设施、AI 浮窗、Agent 沙盒与 DeepSeek 网页

> 所属总纲：[AGENTS.md](../../AGENTS.md)

本文承接原 `AGENTS.md` §3.6c（AI 浮窗、Agent 沙盒与 DeepSeek 网页部分；IDE 布局与持久化段落已归位至 [compiler-and-ide.md](compiler-and-ide.md)）与 §3.7 的全部细则。

## 3.6c AI 浮窗、Agent 与 DeepSeek 网页

题目页 `AiFab` 与 IDE 的「AI 对话」入口在手机和电脑上都打开 `ChatPanel` 浮窗，不能把聊天正文塞回 IDE 侧栏。`ChatWindow` 用原生 dialog，挂到全屏元素或 body；小屏跟随可视视口，桌面拖动标题栏移动和四个角拖拽缩放（纯几何计算在 `lib/chat-window.mjs`，回归在 `e2e/chat-window-resize.js`）后记住位置与大小。电脑端浮窗两侧分别提供默认折叠的「历史对话」侧边栏（复用 `HistoryMenu`）与「代码与 HTML 预览」侧边栏（`ChatArtifactSidebar` + `lib/chat-artifacts.mjs`）：仅提取最后一次对话中的代码或 HTML，有 HTML 出现时自动展开并在 `sandbox="allow-scripts"`（禁止 `allow-same-origin`）与 `referrerPolicy="no-referrer"` 的 `iframe srcDoc` 中实时渲染，回归在 `e2e/chat-sidebars.js`。

**消息正文的长代码默认折叠**（`lib/chat-code-fold.mjs`，纯函数 + 单测 `test/chat-code-fold.test.mjs`）：超过 10 行的 HTML、超过 100 行的 C++ 代码块只显示前 5 行，下面给「展开全部 N 行（已折叠 M 行）」按钮，点击后用同一份 `renderRich` 输出重渲染完整代码。折叠在 `ChatMessages` 里对 `renderRich` 生成的 `<pre class="code-block" data-lang>` 做字符串包裹（`foldCodeBlocksInHtml`），折叠键是 `<消息下标>/<块序号>`，**不要**改成在消息里塞 React 子树（正文是 `dangerouslySetInnerHTML`）。其它语言不参与折叠，侧边栏始终显示完整代码。

**HTML 产物可离开浮窗**：`ChatArtifactSidebar` 提供「在新窗口打开网页」（`window.open` + `blob:` 自包含文档、`noopener`）与「下载网页文件」（自包含 `.html`，文件名取 `<title>`），文档组装在 `lib/chat-html-window.mjs`（`buildStandaloneHtmlDoc` 给片段补骨架并注入亮暗主题基础样式、完整文档原样保留并插入同一份样式），端到端回归在 `e2e/chat-code-fold.js`。

**空状态预设提问**：`lib/chat-presets.mjs` 统一维护（`presetPrompts` 返回 `[Icon, label, prompt, hint?]` 四元组，图标由 `ChatPanel` 传入）。除三个通用问题外，`ANIMATION_PRESET`（「动画讲解」）固定要求模型用 shadcn/ui 风格的网页动画分步讲解本题、亮暗双主题、`prefers-color-scheme`、上一步/下一步/播放控制条与单文件 `<!doctype html>`；改预设文案后同步单测 `test/chat-presets.test.mjs` 与教程。主界面区分「站内 AI」和「DeepSeek」网页，只有站内 AI 使用对话模型配置与「对话 / Agent」模式。

- `ChatMenus` 的模型菜单跨已配置服务商搜索，选中同步 `aiAssign.chat.providerId` 与 `model`；思考强度写 `aiAssign.chat.thinking`（`off` 显示「自动」，不传额外参数）。不要另存密钥或端点，也不要联动翻译、补全的指派。切换模式同时写 `session.agent.mode` 和新会话默认值 `chat.mode`。
- `chatGroups` 汇总本机各题会话与书签，当前题优先，按题号、题名或会话名称搜索。站内会话通过 `chatClient.session` 新建、切换、重命名和删除，导出 Markdown 用 `lib/chat-export.js`。书签只用 `updateChatGroup` 操作，不改 DeepSeek 远端记录。
- 跨题选择历史时按原平台、题号请求公开题目，校验返回值后使用所选题目的上下文续聊。旧记录缺少来源或加载失败时只读，不能回退到页面当前题的代码。「返回当前题」或再次切换须取消未完成的题目请求，防止迟到响应覆盖新选择。私有题禁用浮窗。
- AI 对话默认来源为 `deepseek`（`lib/chat.js` 的 `resolveChatSource` 与 `DEFAULT_CHAT`），通过扩展受控消息通道（`DEEPSEEK_API` / `DEEPSEEK_ABORT` / `DEEPSEEK_ACK` / `DEEPSEEK_CHUNK`）转发 `https://chat.deepseek.com/api/v0/` 请求；PoW 求解（`public/deepseek/sha3_wasm_bg.wasm`）与 SSE 解析（`lib/deepseek-sse.mjs`）及多轮会话映射（`lib/deepseek-web.mjs`，本机键 `ac-deepseek-conv-v1`）均在网页端完成，主线程经 `lib/deepseek-bridge.js` 与 `lib/chat-worker-client.js` 衔接 `chat-worker`。`useExtensionReady` 探测 `READY.caps` 含 `DEEPSEEK_API` 后即就绪，无扩展或旧扩展在浮窗与设置页提示安装/更新并允许切回「站内 AI」。
- 扩展只在 `extensions/ac-bridge/src/content-deepseek.js` 读取 `chat.deepseek.com` 的 `localStorage`（`userToken` 与 `deepseek-device-id:chat`）并同步给后台缓存（登出时清理）；Cookie 读取（`deepseekCookieSync`）与后台静默读取（`deepseekBgTab`）默认均为 `true`（均可在 `options.html` 随时关闭），在安装/启动、`GET_AUTH_STATUS`、`DEEPSEEK_API` 未缓存或 401 刷新时若未禁用后台读取且无已打开官网标签，由 `readAuthFromBackgroundTab()` 在后台静默创建非活动临时标签页优先加载轻量 `https://chat.deepseek.com/robots.txt` 并在未命中时回退官网首页 `/` 最多重试 3 次、严格受 10 秒总超时控制并立即关闭临时标签页（确认已提交目标源后才允许关闭宽限计时，避免无 `"tabs"` 权限时 `about:blank` 提前 `complete` 误杀；并发共用一次探测、`writeStoredDeepSeekAuth` 实时唤醒、失败后带 15s 冷却、遇到 `chrome-error://` 立即关闭、与 `lastAuthSavedAt` 竞态防误毒冷却；冷启动单次探测，打开 AI 对话与手动同步跳过冷却）。`ChatPanel` 打开且扩展就绪时以最多 3 次、10 秒总超时检测同步，若失败或超时且当天尚未主动打开过 DeepSeek（`lib/deepseek-login-prompt.mjs`），自动弹出登录提示弹窗询问并支持直达 `https://chat.deepseek.com/` 登录（点击任意官网入口即记录当天日期）。`src/deepseek.js` 代理时在开启 `deepseekCookieSync` 时附加官网 Cookie 与 `credentials: 'include'`（关闭时清理会话 Cookie 规则并改用 `credentials: 'omit'`）；`ChatPanel` 在就绪且具有 `AUTH_STATUS` 能力时自动展示 `DeepSeekAuthBar`（同步态、未同步跳转 `https://chat.deepseek.com/` 登录及 `e2e/chat-deepseek-fallback.js` 320px/单链接约束兼容）；不注入界面元素，不保存对话正文，不把 DeepSeek 加入 OJ 请求、Cookie 兼容或响应头改写范围。弹窗与选项页提供 DeepSeek 登录态摘要（不暴露原始 token）、开关、手动同步与清缓存按钮。旧版分屏与 TXT 附加已移除，历史书签仅在新标签打开原会话。回归：`node --test test/origin-deepseek.test.mjs test/deepseek-web.test.mjs test/deepseek-login-prompt.test.mjs`、`node e2e/origin-deepseek.js`、`node e2e/chat-workspace.js`、`node e2e/chat-deepseek-fallback.js`。

**站内 AI 引擎跑在 Web Worker 里**：`lib/chat-worker.js`（入口）+
`lib/chat-worker-core.mjs`（编排，纯逻辑、可单测）+ `lib/chat-worker-client.js`
（主线程单例客户端）。题目页切换只会卸载 `AiFab`/`ChatPanel`，worker 不属于
任何组件树，所以**切页 / 关面板都不会中断在途的流式回复**（改造前 `ChatPanel`
卸载时会 `abort()`）。`ChatPanel` 现在只是订阅者：消息、会话与流式状态全部来自
`chatClient.subscribe(scope, …)`，UI 只发指令（`send` / `stop` / `session`）。

三条硬约束（改这里必须先读）：
1. **worker 没有 `localStorage`**：会话落盘由 `persist` 消息回到主线程写
   `lib/chat-store.js` 并派发 `ysc-chat-saved`（IDE 镜像 `workspace.json` 依赖它）；
2. **worker 没有 Monaco**：`system` 提示词（`lib/chat-context.mjs`）必须在主线程
   用 `getCurrentCode(problemKey)` 构建后随 `send` 消息传入；
3. **worker 里不嵌套 wasm worker**：Agent 沙盒经 `sandbox-run` RPC 回到主线程执行
   （`runAgentSandbox` 依赖 `cp-settings` 的 localStorage 与 `/compiler-js/*`）。
`Worker` 不可用或脚本加载失败时，`chat-worker-client` 自动改用同一份编排逻辑
在主线程内联运行（`e2e/chat-background.js` 两个分支都覆盖）。

- **手动试跑和 Agent 分开取消**：`CodeRunner` 可临时修改 C++ / Python 源码，选本题样例或最多 12 组自定义输入，按文本比对，期望输出留空只报告运行结果。手动试跑使用独立 `Symbol` 作用域，不回写编辑器、不自动回传模型；停止或关闭只取消这次试跑。
- **Agent 用文本协议而不是 tool calling**（`lib/ai-agent.mjs`，纯函数 + 单测）：
  模型输出 `<run language="cpp|python" name="..." timeout="秒">…</run>`，块后可跟
  `<stdin>…</stdin>`（任意输入）与 `<stdout>…</stdout>`（期望输出，按出现顺序与
  `<stdin>` 一一配对，可重复多组），一次回复可给多个 `<run>`（每段绑定自己之后的
  输入/期望块，用于暴力+正解对拍）。前端 `extractRunRequests` 解析后交给
  `lib/ai-agent-runner.js` 在**浏览器沙盒**（`CppClient` / `PyClient`，wasm）真实运行：
  给了 `<stdin>` 就按它跑（给了 `<stdout>` 判 AC/WA，否则只回报实际输出，verdict 为
  `OUT`），没给 `<stdin>` 才回落到题目样例。`formatAgentReport` 把真实结果作为下一条
  user 消息回传模型，最多 `AGENT_MAX_ROUNDS`（4）轮、单轮最多 `AGENT_MAX_RUNS`（6）段代码、
  单段最多 `AGENT_MAX_CASES`（12）组输入。仅沙盒内的程序不联网、不落盘；
  不要将本地执行与对话请求、报告回传混为一谈，也不要改成服务端执行。
  **改这里最容易踩的坑**：旧实现是「有样例就只跑样例」，`req.stdin` 被静默丢弃，
  表现为「Agent 只能测样例数据」；`planAgentCases()` 的优先级（自定义输入 > 题目样例 >
  空输入）就是这条能力的开关，别调回去。纯函数（`planAgentCases` / `buildCaseResult`）
  都在 `lib/ai-agent.mjs` 里，有单测。
- 回灌消息带 `hidden/agentReport` 标记，UI 渲染为可折叠的「沙盒运行结果」；
  停止生成时 `stopAgentSandbox(scope)` 只终止对应题目的沙盒。回归：`node --test test/ai-agent-runner.test.mjs test/chat-requests.test.mjs`。

## 3.7 AI 功能

- 配置中枢：`lib/ai-providers.js`（纯函数：`normalizeProviders`/`normalizeAssign`/
  `needsProxy`/`resolveModuleCfg`）。服务商列表 + 三模块（翻译/对话/补全）各自挑
  服务商与模型，UI 在 `components/settings/AiProviderSection.jsx` +
  `ModuleAssignPicker.jsx`。
- 对话：`components/chat/`（`AiFab` 与 IDE 共用浮窗，见 §3.6c）、`lib/chat.js`（站内模型请求）、`lib/chat-worker-client.js` 的 `readChatContext`（按设置读取最新题目、代码和运行结果）、`lib/chat-store.js`（多会话与书签）、`lib/chat-export.js`。
- 浏览器 MT：`components/ai-translate.js`（编排）+ `lib/client-mt.js`（四渠道客户端）
  + `/api/mt/[channel]`（服务端转发）+ `lib/mt-protect.js`（防滥用）+
  `lib/mt-health.js`（渠道健康度/熔断轮转）。
- 服务端抓取用 AI 翻译：`scripts/lib/llm.mjs` + `translate.mjs`（系统提示词约定见
  README「翻译质量约定」；公式逐字符保留是硬约束）。
- 出站代理安全参数（改前必读，`lib/ai-proxy.mjs` + `lib/secure-proxy.mjs`）：同源
  校验；目标主机白名单（内置 18 家 AI 域名 + `AI_PROXY_ALLOWED_HOSTS`）；**DNS 预解析
  全部地址必须公网 + 连接钉死解析结果**（防 rebinding SSRF）；禁重定向；方法/头白名单；
  请求 4MB / 响应 8MB 上限；55s 超时；120 req/min/IP；SSE 透传。`/api/mt/[channel]`：
  渠道白名单 + 串行 500ms + 超限 429，两者由 `test/security-and-query.test.mjs`
  部分守卫——放宽任何一项先想清攻击面。`/api/img` 复用同一套 DNS 钉死连接，
  只允许 HTTPS、题库图床域名、图片 Content-Type、8MB 与 3 次重定向；开发环境因
  本地 DNS 常解析到 198.18/15 透明代理段会关闭私网拦截，生产环境必须保留。
  `/api/contests/clist` 只读
  `data/clist.json`，不访问上游；区间/排序/分页过滤在 `lib/clist-snapshot.mjs`，
  由 `test/clist-snapshot.test.mjs` 守卫（含禁用网络仍可读）。此接口只用于兼容；
  比赛日历通过 `lib/contest-schedule.js` 读取随构建发布的快照并在本地筛选。首页先显示随构建发布的数据或本机缓存，再通过动态 `/api/home` 检查最新题库与赛程快照；接口只读取部署文件，不访问 Clist 上游。
  `/calendar` 构建时用 `calendarContestLinks` 从官网链接识别平台和比赛号，再经 `contestLookup` 核对，只把命中链接传给客户端。Clist 的 `id` 不是原站比赛号。滑条按本地日历日平移窗口，边界与 CI 共用 `lib/calendar-dates.mjs`；回归运行 `node e2e/calendar.js`。
