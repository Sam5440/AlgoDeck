# 编译器、语言服务、Monaco 与 IDE 工作台

> 所属总纲：[AGENTS.md](../../AGENTS.md)

本文承接原 `AGENTS.md` §3.6 及原 §3.6c 末段（IDE 默认布局、标签栏/界面状态持久化与 Markdown 编辑器）的全部细则。

## 3.6 编译器与 IDE

- 同一入口内新运行先终止旧 Worker，旧回调不得更新新任务。独立 IDE 的右侧样例对拍与底部终端是两个独立运行通道：各自持有 C++/Python Worker、状态、输入回调和错误展示，可以并行；样例重跑/停止不得终止终端，终端重跑/停止不得终止样例。`lib/task-scheduler.mjs` 按 channel/lane 统一取消、超时、重试与清理，后台补全和自动检查不得抢占前台任务。运行 `node --test test/task-scheduler.test.mjs test/compiler-worker-client.test.mjs`、`node e2e/compiler-restart.js` 和 `node e2e/compiler-parallel.js` 验证取消、并行隔离、重启与真实 C++ 输出。

- `ProblemNavigation` 在根布局跟踪已经显示的题目，`ProblemViewShell` 传入 `motionGroup` 与显示顺序 `motionPosition`。切题只对 `[data-problem-card]` 播放动效，禁止移动整个页面、固定竖条、计时器或 IDE。返回上级只淡入 `main`，不要覆盖浏览器滚动恢复。减少动态效果和墨水屏跳过动效。
- `ProblemIdeHost` 跨题保留 Monaco，注册、分栏尺寸和退出清理要在绘制前完成。`#compiler-dock-root` 为空时不占宽度，只有手动开合才需要过渡。切换文件和卸载要写回正在防抖的草稿。
- 模拟赛的 `CompilerDock` 首次展开才挂载 Monaco 和检查运行时，收起后保留实例。手机初始收起不写回 `panelOpen`。`CompilerDock` 自己注册代码读取器，普通 IDE 由 `CodeEditor` 注册。题目相关的代码读取传入 `platform:id` 校验绑定，避免手动跨题切换时读错代码。
- IDE 工作区破坏性文件操作统一经过 `lib/ide-save-queue.mjs` 按路径串行写入。重命名/移动/删除必须先写入在途草稿并在持久化失败时取消结构操作；Monaco / Markdown 编辑器须对受影响路径设只读，避免异步刷新与编辑交错。`lib/ide-file-operations.mjs` 保留目录树共享读取与原子冲突检查；回归使用 `node e2e/ide-file-operations.js`。
- `createIdeProblemLoader` 只缓存最近 32 条公开题，私有题永不缓存；在途同键合并、页面显式题面优先。改容量、迟到请求处理或 IDE 题面加载时运行 `node --test test/ide-problem.test.mjs`。
- `components/compiler/CompilerDock.jsx`：题目页悬浮台。运行时 C++ 走
  `/compiler/*`（构建期下载，`scripts/fetch-runtime.mjs`），Python 走 Pyodide CDN。
- `lib/compiler/*` 全是**纯模块**（window 缺失时降级），`node --test` 直接可测——
  新逻辑写进 lib 而不是组件里。
- COOP/COEP（`credentialless`）在 `next.config.mjs` 全站设置，交互运行依赖
  SharedArrayBuffer——别删。
- `components/ide/`：独立 `/ide` 工作台（Workbench 布局、文件管理、zip 导入导出、
  终端、CiLogPanel 联动 /ci）。与 CompilerDock 通过 `lib/editor-bridge.js` /
  `lib/ide-bus.js` 通信。
- **`/ide` 铺满整个视口**（2026-12-01）：非嵌入模式不再有 `max-w-[1600px]`、外边距
  与圆角，铺满由 `app/globals.css` 的 `body:has(.ide-fullbleed)` 规则接管——
  `site-shell` 钉死 `100dvh`、`main` 变 flex 且取消 `max-w-6xl`/内边距、
  `.ide-fullbleed` 用 `flex:1` 填满，页脚在 `/ide` 下隐藏（否则多出一条滚动条）。
  `IdePage` 的 `shellStyle.height` 因此写 `100%` 而不是 `calc(100dvh - 3.5rem)`：
  header 有 1px 下边框，硬减 3.5rem 会让页面溢出 1px。题目页内嵌与模拟赛分栏
  不走这条规则，别把两侧样式混用。
- 运行语义：C++ 只对「运行」阶段计时，编译/链接走独立硬上限
  （`COMPILE_HARD_CAP_MS = 180s`）；wasm 无法从外部抢占，**超时/停止 =
  `terminate worker`**；交互运行 = SharedArrayBuffer + `Atomics.wait` 阻塞喂 stdin。
  Python worker 必须是 **module worker**，别改成经典 worker。
- **编辑器只有一个实现**：题目页 IDE（`ProblemIde` → `IdePage`）、模拟赛题目页
  `CompilerDock` 与 `/ide` 都用
  `components/compiler/CodeEditor.jsx`（Monaco 0.58），补全/签名/hover/格式化/AI
  ghost 全在这一个文件里注册；两处要一致的行为改这里，别在 IDE 侧另写一份。
- 三处编辑器共用 `components/compiler/useCodeAnalysis.js`。`cp.languageMode` 默认 `enhanced`，通过 `lib/compiler/language-service.mjs` 在独立 Worker 中运行 clangd WASM 或 BasedPyright，按当前文件版本同步 LSP。`light` 和引擎不可用时的临时回退复用空闲的终端或模拟赛 Worker。两条自动检查路径互斥，`cp.autoCheck=false` 停止两者。只在增强服务就绪、编辑器可见且空闲时测量输入到下一帧的延迟，20 秒内独立卡顿三次才提示，禁止自动改偏好。
- C++ 的 `cppOptimization` 默认 `O0`，可选 `O1`、`O2`。clangd、Clang 检查、补全、预编译头、终端、样例和 AI 运行沿用同一等级。`cppPrewarm` 默认开，只准备工具链和标准库头。`predictiveCompile` 默认关，开启时仅在当前文件自动检查无错误、空闲后完整编译，不执行。卡顿时暂停准备任务，前台可抢占。未改动的初始模板跳过准备任务。
- `public/compiler-js/cpp-worker.js` 的工具链版本与 `scripts/fetch-runtime.mjs` 的运行时提交同步更新。仅标准库 `bits/stdc++.h` 的 PCH 按工具链、头文件及参数写入 `ac-compiler-pch-v1`（最多三份，单份上限 40 MiB），读取校验 SHA-256。`lib/compiler/cpp-client.js` 仅在当前页面缓存至多四份匹配完整源码、工具链和参数的 `WebAssembly.Module`。每次运行创建新实例，不共享程序状态。回归用 `node e2e/compiler-settings.js`、`node e2e/compiler-cache.js`、`node --test test/compiler-pch.test.mjs test/compiler-worker-client.test.mjs`。测速见 `docs/COMPILER-BENCHMARK.md`。
- 诊断绑定文件、源码、服务和语言版本。`diagnostics` 为一基行号、零基 UTF-16 列，`endCol` 右开，界面显示列号要加一。`all` 保留编译器原始坐标。语义候选与签名、悬浮提示映射在 `lib/compiler/monaco-language.mjs`。生产站回归用 `node e2e/language-services.js`、`node e2e/language-python.js`、`node e2e/language-offline.js` 和 `node e2e/compiler-analysis.js`。
- `/language-services/` 由 `scripts/prepare-{clangd,pyright}.mjs` 生成，按版本路径在 `ac-runtime` 缓存，按需加载。改 Worker、依赖或胶水时同步升级引擎的资源目录版本，核对许可证、clangd 脚本校验值及 WASI 头文件路径。离线切语言还依赖 Monaco 初始化时预加载的 C++ 和 Python 高亮模块。
- **补全的数据层在 `lib/compiler/completions.js` 和 `lib/compiler/local-symbols.js`**（纯表 + 纯函数，可单测）。
  成员访问（`.` / `->`）的静态表**按接收者类型过滤**：`CPP_CONTAINER_MEMBERS`
  是「容器 → 合法成员 label」白名单，`cppReceiverMembers()` 从光标前的可见声明中
  猜变量声明类型（`queue<int> q` → queue），推不出来就回整表——**这是有意为之**
  （宁可多给也不错给：`queue` 曾经能补出 `push_back`）。白名单里的 label 必须
  真实存在于 `CPP_MEMBERS`，有单测守着（`test/compiler-completions.test.mjs`）。
  增强模式收到语义结果后替换通用成员表，轻量模式用 clang `-code-completion-at` 异步合并。
- **Monaco 的整行复制/剪切是自己接的**（`CodeEditor.jsx` 的 `installLineClipboard`）：
  编辑器容器**捕获阶段**监听 `copy`/`cut`，空选区时写剪贴板并删除整行，有选区
  一律放行。别依赖 Monaco 的 `emptySelectionClipboard`（默认值按内核判断，行为
  不稳）。区块计算在 `lib/compiler/line-clipboard.js`（纯函数 + 单测）。
  踩坑记录：Monaco 的 ITextModel **没有 `getLines()`**（那是 `getLinesContent()`），
  用错会让 copy 事件抛异常、连默认复制一起废掉，而且异常在事件里不显眼。
- **题目页 IDE 是 /ide 的嵌入复用**（2026-11-25）：`components/ide/ProblemIde.jsx`
  把 `IdePage embedded` 放进 `#compiler-dock-root` 的右半屏（`body.problem-ide-open`
  覆盖 `--compiler-w: 50vw`，复用 `body.compiler-open` 分栏动画；移动端沿用
  `compiler-cover-mode` 全屏）。模拟赛题目页仍用 `CompilerDock`，别把两套入口混用。
  题目区与 IDE 中间的分隔条复用 `CompilerDock` 的 `.compiler-resize-w` 手柄：
  拖动/双击复位/键盘微调都把 px 宽度**内联写到 `body`** 的 `--compiler-w`（覆盖
  `body.problem-ide-open` 的 50vw；写 `<html>` 会被 body 规则压掉），钳制范围
  360～(innerWidth-320)。
  `IdePage` 收到 `problemSeed` 时会调 `lib/problem-workspace.mjs` 自动建
  `<比赛编号>-<名字>/<题号>.cpp|.py` 与同名 `.md`（只补缺，不覆盖用户内容）——
  **一场比赛只有一个目录**，同场全部题目都在里面；没有比赛归属的题目落到
  `未归属比赛/`，文件名带平台前缀。**代码文件写入 `cp.templates[lang]` 默认模板**
  （设置里可改；存量空白文件也补写），并把样例绑定到代码文件。每次进入题目页都会
  把该题文件移到标签栏最左、设为置顶（`pinnedPath`）并打开。
- **目录级绑定清单 `workspace.json`**（`lib/ide-bindings.mjs`，format
  `ac-ide-bindings` v1）：每个公开比赛目录一份，`files: { 文件名: { problem,
  samples, chat } }`，记录文件↔题目、样例、这道题的 AI 对话。它是纯文本，随
  「下载全部 ZIP」一起导出；挂载时只补本地缺失的绑定，不覆盖用户已有数据。AI 对话
  通过 `storage` 事件 + `ysc-chat-saved` 自定义事件（1.5s 防抖）镜像进来。
  从 `readWorkspace` 快照恢复样例。切题时只写绑定发生变化的目录，比较时忽略清单时间戳，保留各目录自己的比赛信息。用 `node e2e/navigation-workspace.js` 检查无关目录的单条读写。
- **旧「一题一目录」自动合并**（`lib/ide-folder-merge.mjs`，纯函数 + 单测）：
  旧目录名是 `<比赛id>-<比赛名>-<题目id>`，启动时按每个目录 `workspace.json` 的
  `contest` 元数据算出目标名并合并（幂等）。合并时**文件重名加 `-2` 不覆盖**，
  多个旧目录的 `workspace.json` 会并成目标目录唯一的一份（不是 `workspace-2.json`）；
  样例绑定（localStorage）与标签栏路径同步改写。没有清单的目录一律不动。
- **标签栏**（`components/ide/TabList.jsx`，横排/竖排共用）：按路径取稳定色相
  （`pathHue`）做相邻色差、长名换行、右键「置顶 / 关闭其他 / 关闭全部 / 关闭左（上）
  侧 / 关闭右（下）侧」。竖排开关与自动换行存 `ysc-cp-settings-v1` 的
  `verticalTabs` / `wordWrap`（**代码默认开启自动换行**）。
- **文件管理**（`components/ide/FileManager.jsx`）：`⌘/Ctrl` 点选 + `Shift` 连选
  （macOS 上 Ctrl+click 是系统右键，多选要用 ⌘），行背景按 `pathHue` 着色；工具栏
  可按名称 / 创建时间 / 最后编辑正反排序。注意 macOS 上 Playwright 的
  `click({modifiers:['Control']})` 会触发右键菜单，多选回归要用 `Meta`。
  多选项目可直接复制、剪切、粘贴和删除（键盘快捷键、行内操作或右键菜单）；目录操作
  会保留层级、自动处理重名，并同步样例绑定、运行结果、打开标签和置顶状态。纯计划
  逻辑在 `lib/ide-file-ops.mjs`，IndexedDB 批量事务在 `lib/ide-workspace.js`，回归脚本
  为 `e2e/ide-file-operations.js`。
  文件树行高是 `min-h-[22px]` 而不是固定 `h-[22px]`——长文件夹名会换行，固定行高
  会让第二行文字压到下一项上；改回固定高度时 `e2e/ide-workspace-v3.js` 的
  「换行文件名不压住下一行」会失败。
- **侧栏模块与详情/设置（2026-11-29 调整）**：`useWorkbenchLayout` 的 `MODULES` 顺序为 `files / statement / outline / tabs / samples / chat / settings`（`layoutSchema: 2` 自动一次性迁移旧偏好）。「结构」（`outline`，`lib/ide-outline.mjs`）默认在左侧，右侧紧邻「活动标签」（`tabs`，竖排展示全部已打开标签，与编辑器顶部横排标签栏常驻并存）；「详情」不再单独占侧栏标签，已合并到「设置」（`IdeSettingsPanel`）顶部。右键菜单（`components/ide/vsc.jsx` 的 `ContextMenu`）经 `createPortal` 挂到 `document.fullscreenElement || document.body`（带 `.vsc` 类以继承配色变量），规避 `.compiler-box` 的 `transform` 与玻璃主题 `backdrop-filter` 造成的 `position: fixed` 偏移，并用 `lib/ide-context-menu.mjs` 按实测尺寸紧贴鼠标定位。底部状态栏的字符统计、编码与语言版本由 `ysc-cp-settings-v1` 的 `statusShowCharStats` / `statusShowEncoding` / `statusShowLangVersion` 控制，默认全部 `false`（隐藏）。
- **分级数据清理与版本更新弹窗（2026-11-29 新增）**：设置页 `#data` 与 IDE 设置内置三个清理子界面（`lib/data-cleanup.js`、`components/settings/DataCleanupSection.jsx`）：清除全部缓存 UI（确保更新版本，保留设置/IDE 文件/编译器运行时）、清除全部 IDE 内文件（只清 `ac-ide` 的 `files` 与 IDE 标签/样例/界面状态，保留 `view-history` 与站点设置）、一键清除全部本机数据。全局 `<VersionUpdateModal />`（`app/layout.jsx`，纯逻辑在 `lib/version-update.mjs`，设备本地键 `ac-seen-version-v1` 已入 `lib/settings-io.js` 忽略名单）在发现本机已看版本落后于 `APP_VERSION` 或 `/ac-version.json` 线上版本更新时弹窗列出旧版到最新版之间的全部 `CHANGELOG` 变更。

- **页面级快捷键统一走注册表（2026-12-01 新增，改前必读）**：`lib/ide-keymap.mjs`
  是唯一的快捷键定义（`save/quickOpen/newFile/closeTab/leftBar/terminal/run/zoomIn/help…`），
  `components/ide/useIdeShortcuts.js` 是唯一的键盘入口（document **capture** 阶段，
  命中后 `preventDefault + stopPropagation`）。三个入口共用同一份注册表：`/ide`
  （`routeLevel: !embedded`，整文档生效）、题目页内嵌 IDE（`scopeRef: ideRef`）、模拟赛
  `CompilerDock`（`scopeRef: panelRef`）。**不要再在组件里挂第二份 keydown 处理同一个键**
  ——旧的 `IdePage` ⌘S 监听已删除，改成注册表的 `save`，双监听会让一次按键保存两次。
  作用域由 `focusScope()` 归类：`editor`（Monaco）、`input`（聊天/样例/重命名）、`terminal`、
  `ide`；输入框与终端**只放行** `save`/`help`（终端里 Ctrl+C 必须是 SIGINT）。总开关是
  `ysc-cp-settings-v1` 的 `keymap`（默认 true，设置 → 编程 → 快捷键 可关），关掉后浏览器
  默认行为回归、Monaco 编辑键与 `ctrlS` 三档不受影响。浏览器进程保留键（⌘W/⌘N/⌘T/⌃Tab/
  ⌘1–9/⌘=/F5）**网页拦不住**，注册表为它们另配安全键并在 `BLOCKED_SHORTCUTS`（帮助面板
  底部）标注——别把它们写进注册表指望生效。`ShortcutsHelp` 经 `createPortal` 挂到
  `document.fullscreenElement || document.body`，因为 `.compiler-box` 的 transform /
  backdrop-filter 会让 `fixed` 相对面板定位（半屏浮层）。帮助/调试快捷键时按 ⇧⌘/。

### IDE 默认布局、状态持久化与 Markdown 编辑器（原 §3.6c 末段归位）

- **IDE 默认布局（2026-11-25 起）**：文件管理在左、样例测试在右（`useWorkbenchLayout`
  的 `LAYOUT_DEFAULTS`），读取旧偏好时对「旧默认配对（样例左 / 文件右）」做一次
  幂等换位迁移；嵌入题目页（`compact`）强制 `files: left` + `rightTab: samples`、
  右侧栏默认以最小宽度（`LIMITS.rightW[0]` = 220px）展开，左侧栏与终端收起。
- **IDE 标签栏会持久化**（`lib/ide-tabs.js`，键 `ysc-tbs-kqmwjz-r9`，设备本地数据）：
  启动时恢复上次的 `openPaths` / `activePath`（过滤已删除文件），**不再固定打开工作区
  前 4 个文件**——用户关掉的标签刷新后不会自己回来；空标签栏也是有效记录（欢迎页）。
  题目页的自动铺开只在该题第一次出现或文件被重建时执行（`seeded` 记录问题键），
  否则每次刷新都会把用户关掉的 `.md` 重新塞回标签栏。问题是「关闭后刷新又出现」
  时先查这里，别再往缓存/IndexedDB 方向找。
- **其它 IDE 界面状态同样要持久化**（2026-11-25 全局排查）：
  - 题目页 IDE 的开合与分栏宽度存 `ysc-cp-settings-v1` 的 `problemIdeOpen` /
    `problemIdeWidth`（与 CompilerDock 的 `panelOpen` 同思路；只有用户主动开合才写，
    避免把视口默认写死）；
  - 嵌入题目页的侧栏布局写在 `ysc-vec-mdppy-i6` 的 `compact` 字段（首次默认仍是
    文件左 / 样例右 / 220px，之后用户调整刷新后保持，且不污染完整 `/ide` 布局）；
  - Markdown 编辑模式与分屏比例、文件管理展开的文件夹、快速打开最近文件存
    `ysc-uia-qznhxe-b3`（`lib/ide-ui.js`）。
  新增「关闭 / 调整后刷新应保持」的 IDE 状态时，按上面三类选存放位置并补测试；
  纯瞬时态（全屏、面板内的搜索框、样例运行结果）不要持久化。
- **Markdown 编辑在 `components/ide/MarkdownEditor.jsx`**：默认左 Monaco 原文 / 右
  `renderRich` 预览，另有 contentEditable 所见即所得与纯预览；DOM→Markdown 的唯一
  序列化器是 `lib/markdown-dom.js`（公式在可编辑态保持 `$...$` 原始文本，不能先交给
  全局 KatexRuntime，否则无法回写）。导出/分享在 `lib/markdown-export.mjs`：打印走
  隐藏 iframe，PDF 是手写的最小 PDF（每页 JPEG，无额外依赖），图片走 SVG
  foreignObject → canvas；导出用 KaTeX 的 **MathML** 输出，不依赖站内 CSS。
  `lib/ide-workspace.js` 的 `langOf` 决定 Monaco 语言，新扩展名在那里登记。
  分屏细节（2026-11-25 修）：原文 Monaco 传 `wordWrap`（`CodeEditor` 的新可选 prop，
  代码编辑器默认关闭）；中间分隔条可拖拽调左右宽度（20%–80%，双击回 50%，键盘 ←/→
  微调）；三种模式的 DOM 分支必须带**显式 key**——contentEditable 的内容是命令式
  写进 innerHTML 的（React 不认识它的子节点），若与分屏左栏复用同一个 DIV，切回分屏
  时旧渲染节点会残留、Monaco 被挤到内容下方（表现为「左侧显示错乱 / 只有一行」）。
  切走分屏时 Monaco 实例会销毁，光标/滚动位置靠 `saveViewState` 在每次光标与滚动
  变化时持续快照，切回后 `restoreViewState` 恢复。

### Studio 多面板工作台（2026-12-29 起为默认题目页布局）

- **布局模式开关**：站点设置 `uiLayout`（`components/settings.jsx` 的 `DEFAULT_SETTINGS` /
  `loadSettings()` 归一化，UI 在设置 → 外观 → 全站界面布局、顶栏右上角
  `LayoutToggleGroup`、工作台内 `data-layout-switch` 按钮）。`normalizeUiLayout` 只认
  `'studio'` / `'classic'`，其余一律回退 `studio`；同时写入 `<html data-ui-layout>`，
  `THEME_BOOTSTRAP` 首帧也会设这个属性。`studio` 走 `StudioProblemShell`，`classic`
  直接返回原 `ProblemViewShell` 子节点（旧布局路径不删除）。
- **纯逻辑在 `lib/studio-layout.mjs`**（零 DOM，可单测）：4 槽位（left / midTop /
  midBottom / right）× 4 模块（problem / editor / runner / ai）双射归一化、标签页跨面板
  归属与顺序、列宽/行高百分比钳制（`STUDIO_LIMITS` 的像素下限换算）、折叠态、预设、
  网格模板。存储键 `ac-studio-layout-v1` 为设备本地界面状态（schema v2，兼容 v1 与旧
  `deepseek`/`inline` 拆分标签），**不进设置导出**；瞬时全屏态 `fullscreenPane` 永不落盘。
- **标签行折叠**：`lib/studio-tab-rows.mjs` 按视觉 top 坐标数行，超过
  `AUTO_COLLAPSE_TAB_ROWS`（3）默认折为单行横向滚动；手动展开/折叠覆盖保持到本次挂载。
  折叠态要用 `estimateWrappedRows` 估算展开后的行数，否则丢失行数信息会误判。
- **Error Lens**：诊断 → 行尾内联文本的唯一转换在
  `lib/compiler/diagnostics-lens.mjs`（级别归一化、单行清洗截断、按行聚合，以及行级稳定期过滤 `filterStableLensEntries`），
  `components/compiler/CodeEditor.jsx` 只负责渲染装饰，不要再在组件里另写一套。
  行级稳定期：某行内容超过 `LENS_STABLE_MS`（3 秒）没有任何变化才显示该行报错，
  未到点的行由组件里的定时器在到期后触发重算；行尾文本通过 `margin-left: calc(15ch / 0.9)`
  距行末最后一个字符后退 15 个字符宽度。`e2e/studio-layout.js` 与 `scripts/capture-guide.mjs`
  等待装饰的超时 45s，覆盖 3 秒稳定期。
- **经典布局提示**：`lib/studio-classic-tip.mjs` —— 每设备最多弹 10 次
  （`ac-studio-classic-tip-v1`），「以后不再提醒」后永久关闭。`StudioProvider` 用
  ref 去重，StrictMode 重放 effect 也只计一次。
- **回归**：`node e2e/studio-layout.js`（提示次数、折行/折叠、模块互换与标签拖拽、
  Error Lens、主题、折叠屏与手机无溢出）；`npm run test:ide` 收
  `test/studio-*.test.mjs`。旧版布局的 E2E 通过 `e2e/_classic-layout.js` 的
  `classicLayoutInit()` 把 `uiLayout` 固定为 `classic`，必须排在测试自身设置初始化之后。
