"use client";

/**
 * /ide 在线编程工作台（状态中枢）。
 *
 * 默认（嵌入）形态：保留站点全局顶栏与页脚，IDE 作为页内工作区（限宽居中、
 * 圆角边框、固定视口高度）；点「全屏」后仅 IDE 元素进入浏览器全屏
 * （Fullscreen API，不可用时 CSS 兜底），铺满屏幕。
 *
 *   ┌ 左侧栏（默认：文件 / 题面）│ 编辑器（VS Code 式：标签 · 面包屑 · Monaco）│ 右侧栏（默认：样例 / AI / 设置）┐
 *   │                            ├────────────────────────────────────────────┤                                │
 *   │                            │ 终端 · 问题 · CI 日志（可拖拽高度）         │                                │
 *   └ 状态栏 ─────────────────────────────────────────────────────────────────────────────────────────────────┘
 *
 * - 功能块（样例 / 题面 / 文件 / AI 对话 / 设置）摆在左还是右由「设置」决定；
 * - 样例按文件绑定（lib/ide-samples），可从题库导入或手动创建；
 * - 多级文件夹工作区（lib/ide-workspace，IndexedDB）；
 * - 主题 / AI 对话 / AI 补全全部沿用全局设置；编辑器配色 = 全局 IDE 主题联动结果。
 * 终端运行与右侧样例对拍各自持有编译 Worker，互不抢占；终端运行完成经
 * ide-bus 广播 'run-finished'（source:'ide'）。
 */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignLeft,
  ArrowUpRight,
  Braces,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  CircleX,
  FlaskConical,
  FolderTree,
  Keyboard,
  ListTree,
  LoaderCircle,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  TriangleAlert,
  WrapText,
  X,
} from "lucide-react";
import { formatCode } from "@/lib/compiler/format";
import { judgeCase, truncate } from "@/lib/compiler/diff";
import { checkResults } from "@/lib/compiler/sample-checker.mjs";
import { emit } from "@/lib/ide-bus";
import { loadCpSettings, saveCpSettings } from "@/lib/compiler/cp-settings";
import { CPP_FILES, pythonVersion } from "@/lib/compiler/runtimes";
import { hasRuntime } from "@/lib/compiler/runtime-cache";
import { editorThemeDef } from "@/lib/compiler/themes";
import { CppClient } from "@/lib/compiler/cpp-client";
import { useCodeAnalysis } from "@/components/compiler/useCodeAnalysis";
import { PyClient } from "@/lib/compiler/py-client";
import { toast } from "@/lib/toast";
import { Spinner } from "@/components/ui/LoadingOverlay";
import { loadAiSettings, saveAiSettings } from "@/lib/ai/ai-settings";
import EditorPane from "@/components/ide/EditorPane";
import FileManager from "@/components/ide/FileManager";
import TerminalPane from "@/components/ide/TerminalPane";
import SamplesPanel from "@/components/ide/SamplesPanel";
import { ActiveTabsPanel, IdeSettingsPanel, OutlinePanel, StatementPanel } from "@/components/ide/IdeSidePanels";
import ChatPanel from "@/components/chat/ChatPanel";
import { ActionButton } from "@/components/ide/vsc";
import { PanelHeader, ProblemsList, QuickOpen, StatusBar, StatusItem } from "@/components/ide/Workbench";
import { LAYOUT_DEFAULTS, modulesOn, useWorkbenchLayout } from "@/components/ide/useWorkbenchLayout";
import { useStudioSharedGeometry } from "@/components/studio/StudioContext";
import { StudioTestCasesView, StudioTestResultsView } from "@/components/studio/StudioCasesPane";
import {
  shouldSuppressTabClick,
  StudioDraggableTabButton,
  StudioTabPortal,
  useStudioDragPreview,
} from "@/components/studio/StudioDrag";
import StudioPane from "@/components/studio/StudioPane";
import StudioTabHeader from "@/components/studio/StudioTabHeader";
import {
  paneOfTab,
  resolvePaneActiveTab,
  slotOfModule,
  STUDIO_MODULE_LABELS,
  studioGridTemplate,
  studioSlotGridStyle,
  tabsInPane,
} from "@/lib/studio-layout.mjs";
import { detectPlatform, useIdeShortcuts } from "@/components/ide/useIdeShortcuts";
import ShortcutsHelp from "@/components/ide/ShortcutsHelp";
import {
  readWorkspace,
  listFolderRecords,
  putFile,
  getFile,
  deleteFile as wsDeleteFile,
  renameFile as wsRenameFile,
  createFolder as wsCreateFolder,
  renameFolder as wsRenameFolder,
  deleteFolder as wsDeleteFolder,
  applyEntries as wsApplyEntries,
  deleteEntries as wsDeleteEntries,
  mergeFolders as wsMergeFolders,
  importFiles,
} from "@/lib/ide-workspace";
import { problemMarkdown } from "@/lib/problem-workspace.mjs";
import { createIdeProblemLoader, ideProblemKey, ideWorkspacePlan, initialIdeCode, privateIdeContestId, privateIdeProblem } from "@/lib/ide-problem.mjs";
import { usePrivateVault } from "@/lib/private-store";
import { legacyFolderTarget, planFolderMerge } from "@/lib/ide-folder-merge.mjs";
import {
  closeTab as closeTabState,
  loadIdeTabs,
  openTab,
  pinTab,
  pruneInactiveTabs,
  restoreIdeTabs,
  saveIdeTabs,
  tabsToClose,
  touchTabActivity,
} from "@/lib/ide-tabs";
import {
  BINDINGS_FILE,
  changedBindings,
  chatsFromBindings,
  isBindingsPath,
  pathHue,
  recoverWorkspaceSamples,
  sortEntries,
} from "@/lib/ide-bindings.mjs";
import { loadIdeUi, patchIdeUi } from "@/lib/ide-ui";
import {
  loadAllSamples,
  saveAllSamples,
  sampleSetOf,
  withSampleSet,
  renameKey,
  renamePrefix,
  removeKeys,
  setFromProblem,
} from "@/lib/ide-samples";
import { loadSessions, scopedChatId } from "@/lib/chat-store";
import { planIdeDeletion, planIdeFileTransfer, transferIdeMap } from "@/lib/ide-file-ops.mjs";
import { createSaveQueue } from "@/lib/ide-save-queue.mjs";

const CONSOLE_CAP = 200 * 1024;

/**
 * 把旧「一题一目录」合并成「一场比赛一个目录」（幂等，启动时跑一次）。
 *
 * 迁移依据是每个旧目录里 `workspace.json` 的 contest 元数据（新格式清单里
 * 一直带着它）；没有清单的目录不动，避免误伤用户自己建的结构。合并会同时
 * 迁移样例绑定、标签栏与清单里的文件名，保证迁移后绑定关系不丢。
 */
async function migrateLegacyFolders({ files, folderRecords: recs }) {
  if (!recs.length) return false;
  const byPath = new Map(files.map((f) => [f.path, f]));
  const targets = [];
  for (const dir of recs) {
    if (dir.path.includes("/")) continue; // 只看顶层比赛目录
    const bindings = byPath.get(`${dir.path}/${BINDINGS_FILE}`);
    if (!bindings) continue;
    let meta = null;
    try {
      meta = JSON.parse(bindings.content)?.contest ?? null;
    } catch {}
    const target = legacyFolderTarget(dir.path, meta);
    if (target && target !== dir.path) targets.push({ folder: dir.path, target });
  }
  if (!targets.length) return false;

  const plan = planFolderMerge(
    [
      ...recs.map((r) => ({ path: r.path, type: "dir" })),
      ...files.map((f) => ({ path: f.path, type: "file", content: f.content })),
    ],
    targets,
  );
  if (!plan.moves.length) return false;

  // 每个目录只保留**一份** workspace.json：多个旧目录各自带一份清单，合并时
  // 要把它们的 files 并起来，而不是留成 workspace.json + workspace-2.json。
  const targetOf = new Map(targets.map((t) => [t.folder, t.target]));
  const mergedBindings = new Map(); // 新目录 → { contest, files }
  for (const [folder, target] of targetOf) {
    const src = byPath.get(`${folder}/${BINDINGS_FILE}`);
    if (!src) continue;
    let doc = null;
    try {
      doc = JSON.parse(src.content);
    } catch {}
    if (!doc) continue;
    const cur = mergedBindings.get(target) ?? { contest: doc.contest ?? null, files: {} };
    for (const [name, value] of Object.entries(doc.files ?? {})) {
      const oldPath = `${folder}/${name}`;
      const newPath = plan.moves.find((m) => m.from === oldPath)?.to ?? `${target}/${name}`;
      cur.files[newPath.split("/").pop()] = value;
    }
    mergedBindings.set(target, cur);
  }

  // 清单文件本身不参与普通搬运：由下面按目标目录统一写一份。
  const renameMap = new Map(plan.moves.map((m) => [m.from, m.to]));
  const bindingsMoves = plan.moves.filter((m) => isBindingsPath(m.from));
  const plainMoves = plan.moves.filter((m) => !isBindingsPath(m.from));
  await wsMergeFolders(
    {
      ...plan,
      moves: plainMoves,
      drops: [...plan.drops, ...bindingsMoves.map((m) => m.from)],
    },
    null,
  );
  for (const [target, doc] of mergedBindings) {
    await putFile(
      `${target}/${BINDINGS_FILE}`,
      JSON.stringify({ format: "ac-ide-bindings", version: 1, contest: doc.contest, updatedAt: new Date().toISOString(), files: doc.files }, null, 2),
    );
  }

  // 样例绑定（localStorage 按文件路径存）与标签栏同步改路径
  let samples = loadAllSamples();
  for (const m of plan.moves) samples = renameKey(samples, m.from, m.to);
  saveAllSamples(samples);
  const tabs = loadIdeTabs();
  if (tabs) {
    const remap = (p) => renameMap.get(p) ?? p;
    saveIdeTabs({
      ...tabs,
      openPaths: [...new Set(tabs.openPaths.map(remap))],
      activePath: tabs.activePath ? remap(tabs.activePath) : null,
      pinnedPath: tabs.pinnedPath ? remap(tabs.pinnedPath) : null,
    });
  }
  return true;
}

/** 运行时是否已就绪（未就绪 → 首次运行触发下载 toast）。 */
async function runtimeReady(lang, pyVersionId) {
  try {
    if (lang === "python") {
      const v = pythonVersion(pyVersionId);
      return hasRuntime(v.files.map((f) => `${v.indexURL}${f}`));
    }
    return hasRuntime(CPP_FILES.map((f) => `/compiler/${f.name}`));
  } catch {
    return false;
  }
}

const fetchProblem = createIdeProblemLoader(async (platform, id) => {
  const res = await fetch(`/api/problems/${platform}/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
});

export default function IdePage({
  ciSlot = null,
  ciCount = 0,
  ciActionsUrl = null,
  /** 嵌入模式：铺满父容器（题目页右半屏），不再主动占满视口 / 限宽居中。 */
  embedded = false,
  /** LeetCode 风格 Studio 工作台双卡模式（上代码编辑器 + 下样例/终端/诊断，各自可拖拽与全屏）。 */
  studioMode = false,
  visible = true,
  /** 题目页种子：{ platform, id, index, contest: {id,title,titleZh} }，用来自动建工作区。 */
  problemSeed = null,
  problemOverride = null,
  /** 嵌入模式的关闭回调（标题栏 × / 外部）。 */
  onClose = null,
  /**
   * 题目页宿主接管全屏状态时传入（/ide 独立页仍用内部状态）：
   * { fullscreen, pageFullscreen, toggleFullscreen, togglePageFullscreen, exitPageFullscreen }
   */
  fullscreenState = null,
}) {
  const router = useRouter();
  const wb = useWorkbenchLayout({ compact: embedded });
  const studio = useStudioSharedGeometry();
  const studioDrag = useStudioDragPreview();
  const studioColRef = useRef(null);
  const [studioDrawer, setStudioDrawer] = useState(null); // null | 'files' | 'outline' | 'tabs'
  const [studioRowDragging, setStudioRowDragging] = useState(false);
  const studioCmdRef = useRef({});
  const [chatOpen, setChatOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false); // 快捷键一览（⇧⌘/）
  const fileMgrRef = useRef(null); // 文件管理的命令式入口（新建/上传），给快捷键用
  const [recent, setRecent] = useState([]);
  const [cursor, setCursor] = useState({ line: 1, col: 1, sel: 0 });
  const [internalFullscreen, setInternalFullscreen] = useState(false);
  const [internalPseudoFs, setInternalPseudoFs] = useState(false); // 页面内全屏（CSS 铺满视口；也是 Fullscreen API 不可用时的兜底）
  const fullscreen = fullscreenState ? Boolean(fullscreenState.fullscreen) : internalFullscreen;
  const pseudoFs = fullscreenState ? Boolean(fullscreenState.pageFullscreen) : internalPseudoFs;
  const ideRef = useRef(null);

  const [mounted, setMounted] = useState(false);
  const [cp, setCp] = useState(null); // 编译器偏好（主题/标准/版本/超时）
  const [ai, setAi] = useState(null); // AI 补全设置（全局）
  const [files, setFiles] = useState([]); // [{path,name,lang,content,updatedAt}]
  const [folders, setFolders] = useState([]); // 显式文件夹路径
  const [folderRecords, setFolderRecords] = useState([]); // 文件夹记录（含时间戳，详情面板用）
  const [selection, setSelection] = useState(null); // 文件管理当前选中项 {path,type}
  const [fileSort, setFileSort] = useState({ by: "name", dir: "asc" });
  const [openPaths, setOpenPaths] = useState([]);
  const [activePath, setActivePath] = useState(null);
  const [pinnedPath, setPinnedPath] = useState(null);
  const [savedSnapshot, setSavedSnapshot] = useState({});
  const [lockedPaths, setLockedPaths] = useState(() => new Set());
  // 样例（按文件绑定）与运行结果（按文件）
  const [samplesMap, setSamplesMap] = useState({});
  const bindingsWriteRef = useRef(new Map());
  const [bindingsQueue] = useState(() => createSaveQueue(putFile));
  const [bindingsTick, setBindingsTick] = useState(0);
  const [resultsMap, setResultsMap] = useState({}); // path → cases[]
  const [boundResult, setBoundResult] = useState(null);
  const [seedProblem, setSeedProblem] = useState(null); // 题目页种子（嵌入模式，供题面 / AI 面板使用）
  const [importing, setImporting] = useState(false);
  const [termRunState, setTermRunState] = useState("idle"); // idle | running | waiting-input
  const [termStage, setTermStage] = useState("");
  const [consoleText, setConsoleText] = useState("");
  const [stdinText, setStdinText] = useState("");
  const [sampleError, setSampleError] = useState(null);
  const [sampleStage, setSampleStage] = useState("");
  const [aiStatus, setAiStatus] = useState(null);

  const cppRefs = useRef({ terminal: null, samples: null });
  const pyRefs = useRef({ terminal: null, samples: null });
  const feedRef = useRef(null);
  const terminalRunRef = useRef(null);
  const sampleRunRef = useRef(null);
  const sampleRunGenerationRef = useRef(0);
  const [sampleRun, setSampleRun] = useState(null);
  const consoleRef = useRef(null);
  const pendingSaveRef = useRef(null);
  const lockedPathsRef = useRef(new Set());
  const contentRef = useRef({});
  const activeRef = useRef(null);
  const pinnedRef = useRef(null);
  const tabActivityRef = useRef({}); // 各已打开文件标签的最后活动时间戳（用于长期无活动自动关闭）
  const openPathsRef = useRef([]);
  const filesRef = useRef([]);
  const savedSnapshotRef = useRef({});
  const seededRef = useRef(new Set()); // 已自动铺开过标签栏的题目键（持久化在 lib/ide-tabs.js）
  const sampleAutoRef = useRef(null); // 当前题目/IDE 打开周期是否已自动展示过样例

  const workspaceFiles = useMemo(() => new Map(files.map((file) => [file.path, file])), [files]);
  const activeFile = workspaceFiles.get(activePath) ?? null;
  const lang = activeFile?.lang ?? "cpp";
  const runnable = lang === "cpp" || lang === "python";
  const code = activeFile?.content ?? "";
  const getClient = useCallback((language, channel = "terminal") => {
    const clients = language === "cpp" ? cppRefs.current : pyRefs.current;
    return clients[channel] ??= language === "cpp" ? new CppClient() : new PyClient();
  }, []);
  const { diags, report, checkState, complete, languageService, analysisMode, monitorLag } = useCodeAnalysis({
    path: activePath, lang, code, cp, visible: mounted && visible,
    busy: termRunState !== "idle" || !!sampleRun, getClient, runtimeReady,
  });
  const privateContest = privateIdeContestId(activePath);
  const vault = usePrivateVault(privateContest);
  const vaultProblem = useMemo(() => privateIdeProblem(activePath, vault.payload), [activePath, vault.payload]);
  const privateRecord = useMemo(() => vaultProblem && { ...vaultProblem, platform: "private", contestId: privateContest }, [vaultProblem, privateContest]);
  const privateEdits = useRef(new WeakMap());
  const [, refreshPrivateSamples] = useState(0);
  const privateSamples = useMemo(() => privateRecord && setFromProblem(privateRecord), [privateRecord]);
  const sampleSet = vaultProblem
    ? privateEdits.current.get(vaultProblem) ?? privateSamples
    : sampleSetOf(samplesMap, activePath);
  const cases = resultsMap[activePath] ?? [];

  contentRef.current = useMemo(() => Object.fromEntries(files.map((file) => [file.path, file.content])), [files]);
  activeRef.current = activePath;
  pinnedRef.current = pinnedPath;
  openPathsRef.current = openPaths;
  filesRef.current = files;
  savedSnapshotRef.current = savedSnapshot;

  const touchTabPaths = useCallback((paths, openList = openPathsRef.current) => {
    tabActivityRef.current = touchTabActivity(tabActivityRef.current, paths, Date.now(), openList);
  }, []);

  const pruneStaleTabs = useCallback((cpCfg, { silent = false } = {}) => {
    if (!cpCfg?.autoCloseInactiveTabs) return;
    const currentOpen = openPathsRef.current;
    if (!currentOpen.length) return;
    const fallbackTimestamps = {};
    const dirtySet = new Set();
    const snap = savedSnapshotRef.current;
    for (const f of filesRef.current) {
      if (f?.updatedAt) fallbackTimestamps[f.path] = f.updatedAt;
      if ((snap[f.path] ?? null) !== f.content) dirtySet.add(f.path);
    }
    const days = cpCfg.inactiveTabDays ?? 3;
    const res = pruneInactiveTabs({
      openPaths: currentOpen,
      activePath: activeRef.current,
      pinnedPath: pinnedRef.current,
      lastActiveAt: tabActivityRef.current,
      fallbackTimestamps,
      protectPaths: dirtySet,
      inactiveDays: days,
    });
    tabActivityRef.current = res.lastActiveAt;
    if (!res.closedPaths.length) return;
    openPathsRef.current = res.openPaths;
    pinnedRef.current = res.pinnedPath;
    activeRef.current = res.activePath;
    setOpenPaths(res.openPaths);
    setActivePath(res.activePath);
    setPinnedPath(res.pinnedPath);
    if (!silent) {
      toast.info(`已自动关闭 ${res.closedPaths.length} 个超过 ${days} 天无活动的标签`);
    }
  }, []);

  const appendConsole = useCallback((text) => {
    setConsoleText((prev) => (prev + text).slice(-CONSOLE_CAP));
  }, []);

  /* ---------- 初始化：偏好 + 工作区 + 样例 ---------- */
  useEffect(() => {
    const initialCp = loadCpSettings();
    setCp(initialCp);
    setAi(loadAiSettings());
    setRecent(loadIdeUi().recent);
    (async () => {
      try {
        // 旧版「一题一目录」→「一场比赛一个目录」：幂等，先跑再读工作区
        let workspace = await readWorkspace();
        try {
          if (await migrateLegacyFolders(workspace)) workspace = await readWorkspace();
        } catch {
          workspace = await readWorkspace();
        }
        // 恢复上次的标签栏：用户关掉过的标签不会因为「启动默认打开前几个文件」回来
        const savedTabs = loadIdeTabs();
        seededRef.current = new Set(savedTabs?.seeded ?? []);
        const { files: list, folders: dirs, folderRecords: folderRecs } = workspace;
        const saved = loadAllSamples();
        const recovered = recoverWorkspaceSamples(list, saved);
        if (recovered !== saved) saveAllSamples(recovered);
        setSamplesMap(recovered);
        setFolders(dirs);
        setFolderRecords(folderRecs);
        if (list.length) {
          setFiles(list);
          setSavedSnapshot(Object.fromEntries(list.map((f) => [f.path, f.content])));
          const restored = savedTabs ? restoreIdeTabs(savedTabs, list) : null;
          if (restored?.openPaths.length) {
            const fallbackTimestamps = Object.fromEntries(
              list.filter((f) => f?.updatedAt).map((f) => [f.path, f.updatedAt]),
            );
            const cleaned = initialCp.autoCloseInactiveTabs
              ? pruneInactiveTabs({
                  openPaths: restored.openPaths,
                  activePath: restored.activePath,
                  pinnedPath: restored.pinnedPath,
                  lastActiveAt: savedTabs?.lastActiveAt,
                  fallbackTimestamps,
                  inactiveDays: initialCp.inactiveTabDays ?? 3,
                })
              : {
                  ...restored,
                  lastActiveAt: touchTabActivity(
                    savedTabs?.lastActiveAt,
                    restored.activePath ? [restored.activePath] : [],
                    Date.now(),
                    restored.openPaths,
                  ),
                  closedPaths: [],
                };
            tabActivityRef.current = touchTabActivity(
              cleaned.lastActiveAt,
              cleaned.activePath ? [cleaned.activePath] : [],
              Date.now(),
              cleaned.openPaths,
            );
            setOpenPaths(cleaned.openPaths);
            setActivePath(cleaned.activePath);
            setPinnedPath(cleaned.pinnedPath);
            if (cleaned.closedPaths.length > 0) {
              toast.info(
                `已自动关闭 ${cleaned.closedPaths.length} 个超过 ${initialCp.inactiveTabDays ?? 3} 天无活动的标签`,
              );
            }
          } else if (savedTabs && savedTabs.openPaths.length === 0) {
            // 用户主动关掉了所有标签：刷新后保持空标签栏（可点「新建文件」重新开始）
            tabActivityRef.current = {};
            setOpenPaths([]);
            setActivePath(null);
          } else {
            // 首次使用，或记录里的文件已全部被删除：默认打开前几个文件
            const initOpen = list.slice(0, 4).map((f) => f.path);
            tabActivityRef.current = touchTabActivity({}, initOpen, Date.now(), initOpen);
            setOpenPaths(initOpen);
            setActivePath(list[0].path);
          }
        } else {
          const rec = await putFile("main.cpp", "");
          setFiles([rec]);
          setSavedSnapshot({ [rec.path]: "" });
          tabActivityRef.current = touchTabActivity({}, [rec.path], Date.now(), [rec.path]);
          setOpenPaths([rec.path]);
          setActivePath(rec.path);
        }
      } catch (exn) {
        toast.error(`工作区加载失败：${exn.message}`);
      }
      setMounted(true);
    })();
  }, []);

  /* ---------- 标签栏持久化 ----------
     打开 / 关闭 / 切换标签都落盘（设备本地数据，见 lib/ide-tabs.js），刷新后
     恢复同一组标签；空标签栏也照实保存，不会在下次启动时被「默认打开前几个
     文件」覆盖。 */
  useEffect(() => {
    if (!mounted) return;
    tabActivityRef.current = touchTabActivity(
      tabActivityRef.current,
      activePath ? [activePath] : [],
      Date.now(),
      openPaths,
    );
    saveIdeTabs({
      openPaths,
      activePath,
      pinnedPath,
      seeded: [...seededRef.current],
      lastActiveAt: tabActivityRef.current,
    });
  }, [mounted, openPaths, activePath, pinnedPath]);

  // 自动关闭长期无活动文件标签：设置变更、每 30 分钟以及页面切回前台时检查
  useEffect(() => {
    if (!mounted || !cp?.autoCloseInactiveTabs) return undefined;
    pruneStaleTabs(cp);
    const timer = setInterval(() => pruneStaleTabs(cp), 30 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") pruneStaleTabs(cp);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [mounted, cp?.autoCloseInactiveTabs, cp?.inactiveTabDays, pruneStaleTabs]);

  // 全局设置变化（主题联动 / 设置页修改编译器或 AI 补全 / 清除 IDE 文件）→ 同步
  useEffect(() => {
    const reload = () => {
      setCp(loadCpSettings());
      setAi(loadAiSettings());
    };
    const onCleared = () => {
      clearTimeout(pendingSaveRef.current?.timer);
      pendingSaveRef.current = null;
      contentRef.current = {};
      setFiles([]);
      setFolders([]);
      setFolderRecords([]);
      setSelection(null);
      setOpenPaths([]);
      setActivePath(null);
      setPinnedPath(null);
      setSavedSnapshot({});
      setSamplesMap({});
      setResultsMap({});
      setRecent([]);
      tabActivityRef.current = {};
      seededRef.current = new Set();
      bindingsWriteRef.current.clear();
    };
    window.addEventListener("ysc-cp-settings-changed", reload);
    window.addEventListener("ysc-ai-settings-changed", reload);
    window.addEventListener("ac-providers-changed", reload);
    window.addEventListener("storage", reload);
    window.addEventListener("ysc-ide-files-cleared", onCleared);
    return () => {
      window.removeEventListener("ysc-cp-settings-changed", reload);
      window.removeEventListener("ysc-ai-settings-changed", reload);
      window.removeEventListener("ac-providers-changed", reload);
      window.removeEventListener("storage", reload);
      window.removeEventListener("ysc-ide-files-cleared", onCleared);
    };
  }, []);

  const patchCp = useCallback((p) => {
    saveCpSettings(p);
    setCp(loadCpSettings());
    window.dispatchEvent(new Event("ysc-cp-settings-changed"));
  }, []);
  const patchAi = useCallback((p) => {
    saveAiSettings(p);
    setAi(loadAiSettings());
  }, []);

  /* ---------- 样例：持久化 + 当前文件绑定题目 ---------- */
  const updateSamples = useCallback((fn) => {
    setSamplesMap((prev) => {
      const next = fn(prev);
      if (next !== prev) saveAllSamples(next);
      return next;
    });
  }, []);

  const interruptRun = useCallback((channel) => {
    const runRef = channel === "samples" ? sampleRunRef : terminalRunRef;
    if (channel === "samples") sampleRunGenerationRef.current += 1;
    const previous = runRef.current;
    runRef.current = null;
    if (channel === "terminal") feedRef.current = null;
    previous?.checks.abort();
    previous?.client.stop();
    return previous;
  }, []);

  const setFileSamples = useCallback((set) => {
    if (sampleRunRef.current?.path === activePath) {
      interruptRun("samples");
      setSampleRun(null);
      setSampleStage("");
    }
    setSampleError(previous => previous?.path === activePath ? null : previous);
    setResultsMap(previous => ({ ...previous, [activePath]: [] }));
    if (vaultProblem) {
      privateEdits.current.set(vaultProblem, set);
      refreshPrivateSamples((previous) => previous + 1);
    } else {
      updateSamples((previous) => withSampleSet(previous, activePath, set));
    }
  }, [activePath, vaultProblem, updateSamples, interruptRun]);

  useEffect(() => {
    if (!mounted || problemSeed?.platform === "private") return;
    const chatOf = (scope) => {
      try {
        const states = ["deepseek", "inline"]
          .map((source) => loadSessions(scopedChatId(scope, source)))
          .filter(Boolean);
        if (!states.length) return loadSessions(scope);
        const latest = (state) => Math.max(0, ...state.sessions.map((session) => Number(session.updatedAt) || 0));
        return states.sort((a, b) => latest(b) - latest(a))[0];
      } catch {
        return null;
      }
    };
    const snapshots = bindingsWriteRef.current;
    for (const { folder, entry, path, text } of changedBindings(snapshots, files, samplesMap, chatOf, bindingsTick)) {
      if (lockedPathsRef.current.has(path) || contentRef.current[path] !== savedSnapshot[path]) {
        snapshots.delete(folder);
        continue;
      }
      bindingsQueue.save(path, text).then((record) => {
        if (snapshots.get(folder)?.text !== text || contentRef.current[path] !== entry.manifest?.content) return;
        setFiles((previous) => entry.manifest ? previous.map((file) => file === entry.manifest ? record : file) : [...previous, record]);
        setSavedSnapshot((previous) => ({ ...previous, [path]: text }));
      }).catch(() => {
        if (snapshots.get(folder) === entry) snapshots.delete(folder);
      });
    }
    // 依赖路径列表而不是 files：编辑内容会高频更新 files，但绑定清单与正文无关。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, files.map((file) => file.path).join("\n"), samplesMap, problemSeed?.platform, bindingsTick, bindingsQueue]);

  // AI 对话变化（lib/chat-store 写 localStorage）→ 把最新对话镜像进 workspace.json。
  useEffect(() => {
    if (!mounted) return;
    let timer = null;
    const onStorage = (e) => {
      if (e.key && !/^stmt-chat-(?:sessions-)?v1-/.test(e.key)) return;
      clearTimeout(timer);
      timer = setTimeout(() => setBindingsTick((n) => n + 1), 1500);
    };
    const onChatSaved = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setBindingsTick((n) => n + 1), 1500);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("ysc-chat-saved", onChatSaved);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("ysc-chat-saved", onChatSaved);
    };
  }, [mounted]);

  const boundKey = ideProblemKey(sampleSet.problem);
  const availableProblem = privateContest ? privateRecord : problemOverride;
  const boundOverride = boundKey && boundKey === ideProblemKey(availableProblem) ? availableProblem : null;
  const problem = boundOverride ?? (boundResult?.key === boundKey ? boundResult.data : null);
  const problemLoading = Boolean(boundKey && !boundOverride && boundResult?.key !== boundKey);
  useEffect(() => {
    if (!boundKey || boundOverride) {
      setBoundResult(null);
      return;
    }
    const [platform, ...rest] = boundKey.split(":");
    const id = rest.join(":");
    let alive = true;
    fetchProblem(platform, id)
      .then((data) => alive && setBoundResult({ key: boundKey, data }))
      .catch(() => alive && setBoundResult({ key: boundKey, data: null }));
    return () => {
      alive = false;
    };
  }, [boundKey, boundOverride]);

  /* ---------- 题目页种子：自动创建工作区目录 + 代码文件 + 同名 Markdown ---------- */
  // 路径：<比赛编号>-<比赛名>/<题号>.cpp(.py)、<题号>.md 与 workspace.json。
  // 一场比赛只有一个目录，全部题目共用；已存在则只补缺文件，绝不覆盖用户内容。
  const seedKey = problemSeed
    ? `${problemSeed.platform}:${problemSeed.id}:${problemSeed.contest?.id ?? ""}`
    : null;
  const seedHasSamples = Boolean(
    embedded && problemSeed && sampleSet.problem &&
      ideProblemKey(sampleSet.problem) === ideProblemKey(problemSeed) &&
      sampleSet.cases.length > 0,
  );
  const wbLayout = wb.layout;
  const wbShowModule = wb.showModule;
  useEffect(() => {
    if (!embedded || !seedKey) return;
    if (!visible) {
      sampleAutoRef.current = null;
      return;
    }
    if (!wbLayout) return;
    if (sampleAutoRef.current?.key !== seedKey) {
      sampleAutoRef.current = { key: seedKey, shown: false };
    }
    if (!seedHasSamples || sampleAutoRef.current.shown) return;
    sampleAutoRef.current.shown = true;
    wbShowModule("samples");
  }, [embedded, visible, seedKey, seedHasSamples, wbLayout, wbShowModule]);
  const hasPreferences = Boolean(cp);
  useEffect(() => {
    if (!mounted || !hasPreferences || !seedKey) return;
    const initialPath = activeRef.current;
    let alive = true;
    (async () => {
      try {
        const full = await fetchProblem(problemSeed.platform, problemSeed.id, problemOverride);
        if (!alive) return;
        const isPrivate = full.platform === "private";
        setSeedProblem(isPrivate ? null : full);
        const lang = cp.defaultLang === "python" ? "python" : "cpp";
        const workspace = {
          contest: problemSeed.contest ?? (full.contestId ? { id: full.contestId } : null),
          problem: full,
          language: lang,
        };
        const plan = ideWorkspacePlan(workspace);
        // 默认代码模板来自编译器偏好（设置里可改）；之前这里写空串，
        // 导致打开题目时编辑器一片空白。
        const template = String(cp.templates?.[lang] ?? "");
        let [folder, codeFile, markdownFile, bindingsFile] = await Promise.all(
          [plan.folder, plan.codePath, plan.mdPath, plan.bindingsPath].map((path) => path ? getFile(path) : null),
        );
        if (!alive) return;
        const created = !codeFile || (!isPrivate && !markdownFile);
        if (!folder) {
          await wsCreateFolder(plan.folder);
          folder = await getFile(plan.folder);
          if (!alive) return;
        }
        if (plan.mdPath && !markdownFile) {
          markdownFile = await putFile(plan.mdPath, problemMarkdown(full, { contest: problemSeed.contest }));
          if (!alive) return;
        }
        // 新文件写模板；旧版本写空的存量文件（content 为空白）也补上模板
        const fillTemplate = !codeFile || (!codeFile.content?.trim() && !contentRef.current[plan.codePath]?.trim());
        if (fillTemplate) {
          const initial = codeFile ? template : initialIdeCode(workspace, contentRef.current, template);
          codeFile = await putFile(plan.codePath, initial);
          if (!alive) return;
        }
        // 文件夹的绑定清单：不存在就建一个空清单，已有就原样保留（它是用户数据）。
        const bindingsPath = plan.bindingsPath;
        if (bindingsPath && !bindingsFile) {
          const contestMeta = problemSeed.contest
            ? {
                id: problemSeed.contest.id ?? null,
                platform: problemSeed.platform ?? null,
                title: problemSeed.contest.title ?? null,
                titleZh: problemSeed.contest.titleZh ?? null,
              }
            : full.contestId
              ? { id: full.contestId, platform: problemSeed.platform ?? null, title: null, titleZh: null }
              : null;
          bindingsFile = await putFile(
            bindingsPath,
            JSON.stringify(
              {
                format: "ac-ide-bindings",
                version: 1,
                contest: contestMeta,
                updatedAt: new Date().toISOString(),
                files: {},
              },
              null,
              2,
            ),
          );
        }
        if (!alive) return;
        if (!isPrivate) seededRef.current.add(seedKey);
        setFolders((prev) => prev.includes(plan.folder) ? prev : [...prev, plan.folder].sort());
        setFolderRecords((prev) => !folder || prev.some((record) => record.path === plan.folder) ? prev : [...prev, folder]);
        const records = [codeFile, markdownFile, bindingsFile].filter(Boolean);
        setFiles((prev) => {
          const map = new Map(prev.map((file) => [file.path, file]));
          let changed = false;
          for (const record of records) {
            const current = map.get(record.path);
            if (!current || (record === codeFile && fillTemplate && !current.content?.trim())) {
              map.set(record.path, record);
              changed = true;
            }
          }
          return changed ? [...map.values()].sort((left, right) => left.path.localeCompare(right.path)) : prev;
        });
        setSavedSnapshot((prev) => {
          const next = { ...prev };
          for (const record of records) {
            if (!Object.hasOwn(prev, record.path) || (record === codeFile && fillTemplate)) next[record.path] = record.content;
          }
          return next;
        });
        // 切到这道题：它的文件移到最左侧、置顶，并成为当前标签。
        // （每次进入题目页都这样做；只有首次/新建时才顺带打开 .md 存档）
        setOpenPaths((prev) => {
          const add = [plan.codePath, ...(created && plan.mdPath ? [plan.mdPath] : []), ...prev];
          const nextOpen = [...new Set(add)];
          touchTabPaths([plan.codePath, ...(created && plan.mdPath ? [plan.mdPath] : [])], nextOpen);
          return nextOpen;
        });
        setPinnedPath(plan.codePath);
        setActivePath((current) => current === initialPath ? plan.codePath : current);
        if (!isPrivate) {
          updateSamples((previous) => previous[plan.codePath]?.problem
            ? previous : withSampleSet(previous, plan.codePath, setFromProblem(full)));
        }
        if (created) toast.success(`已准备 ${plan.folder}/${plan.base}`);
      } catch (exn) {
        if (alive) toast.error(`题目工作区创建失败：${exn.message}`);
      }
    })();
    return () => {
      alive = false;
    };
    // seedKey 已包含题目与比赛身份；problemSeed 是同一对象的快照
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, hasPreferences, seedKey, updateSamples]);

  const importProblem = useCallback(
    async (item) => {
      const path = activeRef.current;
      if (!path) return;
      setImporting(true);
      try {
        const full = await fetchProblem(item.platform, item.id);
        const set = setFromProblem(full);
        setFileSamples(set);
        toast.success(`已导入 ${set.cases.length} 个样例 → ${path}`);
      } catch (exn) {
        toast.error(`导入失败：${exn.message}`);
      } finally {
        setImporting(false);
      }
    },
    [setFileSamples],
  );

  /* ---------- 编辑：300ms 防抖落盘 ---------- */
  const [saveQueue] = useState(() => createSaveQueue(async (path, content) => {
    try {
      if (isBindingsPath(path)) await bindingsQueue.pendingFor(path);
      await putFile(path, content);
      setSavedSnapshot((previous) => ({ ...previous, [path]: content }));
    } catch (error) {
      toast.error("保存失败：工作区写入出错");
      throw error;
    }
  }));

  const flushPendingSave = useCallback((path) => {
    const pending = pendingSaveRef.current;
    if (!pending || pending.path !== path) return;
    clearTimeout(pending.timer);
    pendingSaveRef.current = null;
    if (Object.hasOwn(contentRef.current, path)) return saveQueue.save(path, pending.content);
  }, [saveQueue]);

  const withPathLock = useCallback(async (paths, action) => {
    if (paths.some((path) => lockedPathsRef.current.has(path))) {
      throw new Error("文件正在保存或变更，请稍后重试");
    }
    const locked = new Set(lockedPathsRef.current);
    paths.forEach((path) => locked.add(path));
    lockedPathsRef.current = locked;
    setLockedPaths(locked);
    try {
      for (const path of paths) {
        if (isBindingsPath(path)) await bindingsQueue.pendingFor(path);
        if (!Object.hasOwn(contentRef.current, path)) continue;
        const writing = flushPendingSave(path) ?? saveQueue.flush(path, contentRef.current[path], savedSnapshot[path]);
        if (writing) await writing;
      }
      return await action();
    } finally {
      const unlocked = new Set(lockedPathsRef.current);
      paths.forEach((path) => unlocked.delete(path));
      lockedPathsRef.current = unlocked;
      setLockedPaths(unlocked);
    }
  }, [bindingsQueue, flushPendingSave, saveQueue, savedSnapshot]);

  useEffect(() => () => {
    flushPendingSave(activePath)?.catch(() => {});
  }, [activePath, flushPendingSave]);

  const handleEditorChange = useCallback(
    (value) => {
      const path = activeRef.current;
      if (!path || lockedPathsRef.current.has(path) || contentRef.current[path] === value) return;
      const pending = pendingSaveRef.current;
      if (pending?.path === path) clearTimeout(pending.timer);
      else if (pending) flushPendingSave(pending.path)?.catch(() => {});
      contentRef.current[path] = value;
      touchTabPaths([path]);
      setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content: value } : f)));
      pendingSaveRef.current = { path, content: value, timer: setTimeout(() => flushPendingSave(path)?.catch(() => {}), 300) };
    },
    [flushPendingSave],
  );

  const saveNow = useCallback(async () => {
    const path = activeRef.current;
    if (!path || lockedPathsRef.current.has(path) || !Object.hasOwn(contentRef.current, path)) return;
    try {
      if (pendingSaveRef.current?.path === path) await flushPendingSave(path);
      else await saveQueue.save(path, contentRef.current[path]);
      toast.success("已保存到工作区");
    } catch {}
  }, [flushPendingSave, saveQueue]);

  // ⌘/Ctrl+S 由 lib/ide-keymap.mjs 的 save 条目统一接管（见下方「快捷键」段），
  // 这里不再单独挂一个 capture 监听——两份监听会让同一次按键保存两次。

  /* ---------- 文件 / 文件夹管理 ---------- */
  const openFile = useCallback((path) => {
    setOpenPaths((prev) => {
      const next = openTab(prev, pinnedRef.current, path);
      pinnedRef.current = next.pinnedPath;
      touchTabPaths([path], next.openPaths);
      return next.openPaths;
    });
    setActivePath(path);
  }, [touchTabPaths]);

  const closeTab = useCallback((path) => {
    setOpenPaths((prev) => {
      const next = closeTabState(prev, pinnedRef.current, path);
      pinnedRef.current = next.pinnedPath;
      setPinnedPath(next.pinnedPath);
      setActivePath((cur) => (cur === path ? next.openPaths[next.openPaths.length - 1] ?? null : cur));
      return next.openPaths;
    });
  }, []);

  /** 右键批量关闭：others|all|left|right；置顶标签与活动标签按模式保留。 */
  const closeTabs = useCallback(
    (path, mode) => {
      setOpenPaths((prev) => {
        const drop = new Set(tabsToClose(prev, path, mode));
        let next = prev.filter((p) => !drop.has(p));
        const pin = pinnedRef.current;
        // 「关闭其他」保留置顶标签；「关闭全部」连置顶一起关。
        if (mode === "others" && pin && prev.includes(pin)) {
          next = [pin, ...next.filter((p) => p !== pin)];
        }
        if (!next.length) setActivePath(null);
        else if (!next.includes(activeRef.current)) setActivePath(path && next.includes(path) ? path : next[next.length - 1]);
        const stillPinned = pin && next.includes(pin) ? pin : null;
        pinnedRef.current = stillPinned;
        setPinnedPath(stillPinned);
        return next;
      });
    },
    [],
  );

  /** 手动置顶 / 取消置顶当前标签。 */
  const togglePin = useCallback((path) => {
    setOpenPaths((prev) => {
      const next = pinnedRef.current === path ? { openPaths: prev, pinnedPath: null } : pinTab(prev, path);
      pinnedRef.current = next.pinnedPath;
      setPinnedPath(next.pinnedPath);
      return next.openPaths;
    });
  }, []);

  const refreshFolders = useCallback(async () => {
    const records = await listFolderRecords();
    setFolderRecords(records);
    setFolders(records.map(({ path }) => path));
  }, []);

  const createFile = useCallback(
    async (path) => {
      const clean = String(path ?? "").trim().replace(/^\/+/, "");
      if (!clean) return;
      if (files.some((f) => f.path === clean)) {
        toast.error(`文件已存在：${clean}`);
        return;
      }
      try {
        if (clean.includes("/")) {
          await wsCreateFolder(clean.slice(0, clean.lastIndexOf("/")));
          await refreshFolders();
        }
        const rec = await putFile(clean, "");
        setFiles((prev) => [...prev, rec].sort((a, b) => a.path.localeCompare(b.path)));
        setSavedSnapshot((prev) => ({ ...prev, [rec.path]: "" }));
        openFile(rec.path);
      } catch (exn) {
        toast.error(`创建失败：${exn.message}`);
      }
    },
    [files, openFile, refreshFolders],
  );

  const createFolder = useCallback(async (path) => {
    try {
      await wsCreateFolder(path);
      await refreshFolders();
    } catch (exn) {
      toast.error(`创建文件夹失败：${exn.message}`);
    }
  }, [refreshFolders]);

  const removeFile = useCallback(
    async (path) => {
      if (!window.confirm(`确定删除 ${path}？此操作不可撤销。`)) return;
      try {
        await withPathLock([path], async () => {
          await wsDeleteFile(path);
          delete contentRef.current[path];
          setFiles((prev) => prev.filter((f) => f.path !== path));
          setSavedSnapshot((prev) => {
            const next = { ...prev };
            delete next[path];
            return next;
          });
          updateSamples((m) => removeKeys(m, [path]));
          setResultsMap((previous) => removeKeys(previous, [path]));
          closeTab(path);
        });
      } catch (exn) {
        toast.error(`删除失败：${exn.message}`);
      }
    },
    [closeTab, updateSamples, withPathLock],
  );

  const removeFolder = useCallback(
    async (path) => {
      if (!window.confirm(`确定删除文件夹 ${path} 及其中全部内容？此操作不可撤销。`)) return;
      try {
        const paths = files.filter((file) => file.path.startsWith(`${path}/`)).map((file) => file.path);
        await withPathLock(paths, async () => {
          const gone = await wsDeleteFolder(path);
          gone.forEach((filePath) => { delete contentRef.current[filePath]; });
          setFiles((prev) => prev.filter((f) => !gone.includes(f.path)));
          setSavedSnapshot((prev) => Object.fromEntries(Object.entries(prev).filter(([filePath]) => !gone.includes(filePath))));
          await refreshFolders();
          updateSamples((m) => removeKeys(m, gone));
          setResultsMap((previous) => removeKeys(previous, gone));
          gone.forEach(closeTab);
        });
      } catch (exn) {
        toast.error(`删除失败：${exn.message}`);
      }
    },
    [closeTab, files, refreshFolders, updateSamples, withPathLock],
  );

  const removeMany = useCallback(async (selected) => {
    const records = [...files, ...folderRecords];
    const plan = planIdeDeletion(records, selected);
    if (!plan.paths.length) return false;
    if (!window.confirm(`确定删除所选 ${selected.length} 项及其内容？此操作不可撤销。`)) return false;
    try {
      await withPathLock(plan.files, async () => {
        await wsDeleteEntries(plan.paths);
        plan.files.forEach((path) => { delete contentRef.current[path]; });
        setFiles((previous) => previous.filter((file) => !plan.paths.includes(file.path)));
        setFolders((previous) => previous.filter((path) => !plan.paths.includes(path)));
        setFolderRecords((previous) => previous.filter((folder) => !plan.paths.includes(folder.path)));
        updateSamples((previous) => removeKeys(previous, plan.files));
        setResultsMap((previous) => Object.fromEntries(Object.entries(previous).filter(([path]) => !plan.files.includes(path))));
        setSavedSnapshot((previous) => Object.fromEntries(Object.entries(previous).filter(([path]) => !plan.files.includes(path))));
        const removed = new Set(plan.files);
        setOpenPaths((previous) => {
          const next = previous.filter((path) => !removed.has(path));
          if (!next.includes(activeRef.current)) setActivePath(next.at(-1) ?? null);
          if (!next.includes(pinnedRef.current)) {
            pinnedRef.current = null;
            setPinnedPath(null);
          }
          return next;
        });
        toast.success(`已删除 ${plan.paths.length} 项`);
      });
      return true;
    } catch (exn) {
      toast.error(`批量删除失败：${exn.message}`);
      return false;
    }
  }, [files, folderRecords, updateSamples, withPathLock]);

  const transferMany = useCallback(async (selected, destination, mode, copiedRecords) => {
    try {
      const allRecords = mode === "copy" ? copiedRecords.map((record) => ({
        ...record,
        content: Object.hasOwn(contentRef.current, record.path) ? contentRef.current[record.path] : record.content,
      })) : [...files, ...folderRecords];
      const currentRecords = [...files, ...folderRecords].map((record) => ({
        ...record,
        content: Object.hasOwn(contentRef.current, record.path) ? contentRef.current[record.path] : record.content,
      }));
      const plan = planIdeFileTransfer({ records: currentRecords, copyRecords: allRecords, selected, destination, mode });
      if (!plan.puts.length) {
        toast.info("项目已位于此文件夹");
        return false;
      }
      const paths = mode === "cut" ? [...plan.fileMap.keys()] : [];
      return await withPathLock(paths, async () => {
        await wsApplyEntries(plan);
        const removed = new Set(plan.dels);
        const addedFiles = plan.puts.filter((record) => record.type !== "dir");
        const addedFolders = plan.puts.filter((record) => record.type === "dir");
        for (const path of paths) delete contentRef.current[path];
        setFiles((previous) => previous.filter((file) => !removed.has(file.path)).concat(addedFiles).sort((left, right) => left.path.localeCompare(right.path)));
        setFolders((previous) => previous.filter((path) => !removed.has(path)).concat(addedFolders.map(({ path }) => path)));
        setFolderRecords((previous) => previous.filter((folder) => !removed.has(folder.path)).concat(addedFolders));
        setSavedSnapshot((previous) => ({
          ...removeKeys(previous, paths),
          ...Object.fromEntries(addedFiles.map((file) => [file.path, file.content])),
        }));
        updateSamples((previous) => transferIdeMap(previous, plan.fileMap, mode));
        setResultsMap((previous) => transferIdeMap(previous, plan.fileMap, mode));
        if (mode === "cut") {
          for (const [srcPath, dstPath] of plan.fileMap.entries()) {
            if (Object.hasOwn(tabActivityRef.current, srcPath)) {
              tabActivityRef.current[dstPath] = tabActivityRef.current[srcPath];
              delete tabActivityRef.current[srcPath];
            }
          }
          setOpenPaths((previous) => previous.map((path) => plan.fileMap.get(path) ?? path));
          setActivePath((previous) => plan.fileMap.get(previous) ?? previous);
          setPinnedPath((previous) => plan.fileMap.get(previous) ?? previous);
        }
        setBindingsTick((value) => value + 1);
        toast.success(mode === "cut" ? `已移动 ${plan.fileMap.size} 个文件` : `已复制 ${plan.fileMap.size} 个文件`);
        return true;
      });
    } catch (exn) {
      toast.error(`粘贴失败：${exn.message}`);
      return false;
    }
  }, [files, folderRecords, withPathLock, updateSamples]);

  const renameFile = useCallback(
    async (oldPath, newPath) => {
      const clean = String(newPath ?? "").trim().replace(/^\/+/, "");
      if (!clean || clean === oldPath) return;
      if (files.some((f) => f.path === clean)) {
        toast.error(`文件已存在：${clean}`);
        return;
      }
      try {
        await withPathLock([oldPath], async () => {
          if (clean.includes("/")) await wsCreateFolder(clean.slice(0, clean.lastIndexOf("/")));
          const rec = await wsRenameFile(oldPath, clean);
          delete contentRef.current[oldPath];
          contentRef.current[rec.path] = rec.content;
          if (clean.includes("/")) await refreshFolders();
          setFiles((prev) => prev.map((f) => (f.path === oldPath ? rec : f)).sort((a, b) => a.path.localeCompare(b.path)));
          setSavedSnapshot((prev) => {
            const next = { ...prev };
            delete next[oldPath];
            next[rec.path] = rec.content;
            return next;
          });
          updateSamples((m) => renameKey(m, oldPath, rec.path));
          setResultsMap((prev) => renameKey(prev, oldPath, rec.path));
          if (Object.hasOwn(tabActivityRef.current, oldPath)) {
            tabActivityRef.current[rec.path] = tabActivityRef.current[oldPath];
            delete tabActivityRef.current[oldPath];
          }
          setOpenPaths((prev) => prev.map((p) => (p === oldPath ? rec.path : p)));
          setActivePath((cur) => (cur === oldPath ? rec.path : cur));
          setPinnedPath((current) => current === oldPath ? rec.path : current);
        });
      } catch (exn) {
        toast.error(`重命名失败：${exn.message}`);
      }
    },
    [files, refreshFolders, updateSamples, withPathLock],
  );

  const renameFolder = useCallback(
    async (from, to) => {
      try {
        const paths = files.filter((file) => file.path.startsWith(`${from}/`)).map((file) => file.path);
        await withPathLock(paths, async () => {
          const { moved } = await wsRenameFolder(from, to);
          const map = new Map(moved.map((m) => [m.from, m.to]));
          const { files: list, folders: dirs, folderRecords: folderRecs } = await readWorkspace();
          setFolders(dirs);
          setFolderRecords(folderRecs);
          setFiles((previous) => {
            const existing = new Map(previous.map((file) => [file.path, file]));
            return list.map((file) => existing.get(file.path) ?? file);
          });
          for (const source of map.keys()) delete contentRef.current[source];
          setSavedSnapshot((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [map.get(k) ?? k, v])));
          updateSamples((m) => renamePrefix(m, from, to));
          setResultsMap((prev) => renamePrefix(prev, from, to));
          for (const [srcPath, dstPath] of map.entries()) {
            if (Object.hasOwn(tabActivityRef.current, srcPath)) {
              tabActivityRef.current[dstPath] = tabActivityRef.current[srcPath];
              delete tabActivityRef.current[srcPath];
            }
          }
          setOpenPaths((prev) => prev.map((p) => map.get(p) ?? p));
          setActivePath((cur) => map.get(cur) ?? cur);
          setPinnedPath((cur) => map.get(cur) ?? cur);
        });
      } catch (exn) {
        toast.error(`移动失败：${exn.message}`);
      }
    },
    [files, updateSamples, withPathLock],
  );

  const uploadFiles = useCallback(
    async (fileList, dir = "") => {
      try {
        await withPathLock([...workspaceFiles.keys()], async () => {
          const imported = await importFiles(fileList, dir);
          if (!imported.length) return;
          const { files: list, folders: dirs, folderRecords: folderRecs } = await readWorkspace();
          setFiles(list);
          setFolders(dirs);
          setFolderRecords(folderRecs);
          setSavedSnapshot(Object.fromEntries(list.map((record) => [record.path, record.content])));
          openFile(imported[0].path);
          toast.success(`已导入 ${imported.length} 个文件`);
        });
      } catch (exn) {
        toast.error(`导入失败：${exn.message}`);
      }
    },
    [openFile, withPathLock, workspaceFiles],
  );

  const refreshFiles = useCallback(async () => {
    try {
      await withPathLock([...workspaceFiles.keys()], async () => {
        const { files: list, folders: dirs, folderRecords: folderRecs } = await readWorkspace();
        setFiles(list);
        setFolders(dirs);
        setFolderRecords(folderRecs);
        setSavedSnapshot(Object.fromEntries(list.map((file) => [file.path, file.content])));
        if (!list.some((file) => file.path === activeRef.current)) setActivePath(list[0]?.path ?? null);
      });
    } catch (error) {
      toast.error(`刷新失败：${error.message}`);
    }
  }, [withPathLock, workspaceFiles]);

  /* ---------- 运行链：终端和样例分别持有独立 Worker ---------- */
  useEffect(() => () => {
    terminalRunRef.current = null;
    sampleRunRef.current?.checks.abort();
    sampleRunRef.current = null;
    feedRef.current = null;
    for (const clients of [cppRefs.current, pyRefs.current]) {
      clients.terminal?.dispose();
      clients.samples?.dispose();
    }
  }, []);

  const timeoutMs = (cp?.timeoutSec ?? 10) * 1000;

  /** 广播运行结果（ide-bus 'run-finished'，source:'ide'）。 */
  const emitRunFinished = useCallback((list, exn) => {
    try {
      if (!problem?.platform || !problem?.id) return;
      const compileErr = exn?.error?.diagnostics?.length
        ? exn.error.diagnostics
            .map((d) => (d.file ? `${d.file}:${d.line}:${(d.col ?? 0) + 1}: ` : d.line ? `第 ${d.line} 行: ` : "") + (d.message || ""))
            .join("\n")
        : null;
      emit("run-finished", {
        problemKey: `${problem.platform}:${problem.id}`,
        cases: (list || []).map((c) => ({
          index: c.index,
          verdict: c.verdict,
          ...(c.elapsedMs != null ? { elapsedMs: c.elapsedMs } : {}),
        })),
        compileError: compileErr,
        source: "ide",
      });
    } catch {}
  }, [problem]);

  /** C++ 单例结果 → 展示卡片（语义与 CompilerDock.mapCppResult 一致）。 */
  const mapCppResult = useCallback(
    (sample, r) => {
      const j = judgeCase(sample?.output, r.stdout);
      const re = r.trap || r.exitCode !== 0;
      return {
        ...j,
        stdout: r.stdout,
        verdict: r.overtime ? "TE" : re ? "RE" : j.verdict,
        elapsedMs: r.elapsedMs,
        note: r.overtime
          ? `超过单例时间限制（${Math.round(timeoutMs / 1000)}s）`
          : r.trap
            ? `运行时错误：${truncate(r.trap, 200)}`
            : r.exitCode !== 0
              ? `退出码 ${r.exitCode}`
              : null,
      };
    },
    [timeoutMs],
  );

  const beginRun = useCallback(
    (channel, langId, sampleIndex = null, overridePath = null) => {
      interruptRun(channel);
      const targetPath = overridePath ?? activePath;
      const runRef = channel === "samples" ? sampleRunRef : terminalRunRef;
      const client = getClient(langId, channel);
      const task = {
        client,
        checks: new AbortController(),
        langId,
        path: targetPath,
        generation: channel === "samples" ? ++sampleRunGenerationRef.current : null,
      };
      runRef.current = task;
      const isCurrent = () => runRef.current === task;
      const onLog = (text) => {
        if (!isCurrent()) return;
        if (channel === "terminal") appendConsole(text);
      };
      const onStage = (value) => {
        if (!isCurrent()) return;
        if (channel === "terminal") setTermStage(value);
        else setSampleStage(value);
      };
      client.onLog = onLog;
      const finish = () => {
        if (!isCurrent()) return;
        runRef.current = null;
        if (channel === "terminal") {
          feedRef.current = null;
          setTermRunState("idle");
          setTermStage("");
        } else {
          setSampleRun(null);
          setSampleStage("");
        }
      };
      runtimeReady(langId, cp?.pythonVersion).then((ready) => {
        if (!ready && isCurrent()) toast.info(langId === "python" ? "正在下载 Python 运行时…" : "正在下载编译运行时…");
      });
      if (channel === "terminal") {
        feedRef.current = null;
        setTermRunState("running");
        setTermStage("");
        setConsoleText("");
      } else {
        setSampleRun(sampleIndex == null ? null : { path: targetPath, index: sampleIndex });
        setSampleStage("");
        setSampleError(null);
      }
      return { client, isCurrent, onLog, onStage, finish, generation: task.generation, signal: task.checks.signal };
    },
    [cp?.pythonVersion, interruptRun, appendConsole, activePath, getClient],
  );

  /** 运行全部样例（编译一次多例复用 / Python 逐例）。支持传入覆盖路径以解决从 .md 点运行时的闭包滞后。 */
  const runAllSamples = useCallback(
    async (samples, sampleIndex = -1, override = null) => {
      const targetPath = override?.path ?? activePath;
      const targetLang = override?.lang ?? lang;
      if (!targetPath || !samples.length) return;
      if (targetLang !== "cpp" && targetLang !== "python") {
        toast.info("当前文件不是可运行代码（Markdown / 纯文本）");
        return;
      }
      const { client, isCurrent, onLog, onStage, finish, generation, signal } = beginRun("samples", targetLang, sampleIndex, targetPath);
      const setCases = (update) => {
        setResultsMap((previous) => {
          if (generation !== sampleRunGenerationRef.current) return previous;
          const stored = previous[targetPath] ?? [];
          const next = typeof update === "function" ? update(stored) : update;
          if (sampleIndex < 0) return { ...previous, [targetPath]: next };
          const keep = stored.filter((item) => item.index !== sampleIndex);
          if (next.length) keep.push({ ...next.at(-1), index: sampleIndex });
          return { ...previous, [targetPath]: keep.sort((left, right) => left.index - right.index) };
        });
      };
      setCases([]);
      const source = override?.code ?? contentRef.current[targetPath] ?? "";
      const ranCases = [];
      try {
        if (targetLang === "cpp") {
          const res = await client.runCases({
            source,
            std: cp?.cppStd ?? "c++20",
            optimization: cp?.cppOptimization,
            stdins: samples.map((e) => e.input),
            timeoutMs: 30000 + samples.length * timeoutMs,
            perCaseTimeoutMs: timeoutMs,
            onLog,
            onStage,
            onCase: ({ index, result }) => {
              if (!isCurrent()) return;
              const c = { index, ...mapCppResult(samples[index], result) };
              ranCases[index] = c;
              setCases((previous) => generation === sampleRunGenerationRef.current ? [...previous, c] : previous);
            },
          });
          if (!isCurrent()) return;
          const all = res.results.map((r, i) => ({ index: i, ...mapCppResult(samples[i], r) }));
          all.forEach((c, i) => (ranCases[i] = c));
          setCases((previous) => generation === sampleRunGenerationRef.current ? all : previous);
          const checked = await checkResults(problem?.judge, samples, all, signal, setCases, res.truncated);
          if (!isCurrent()) return;
          emitRunFinished(checked);
        } else {
          for (let i = 0; i < samples.length; i++) {
            if (!isCurrent()) return;
            setSampleStage(`样例 ${i + 1}/${samples.length}`);
            let out = "";
            let res;
            try {
              res = await client.run({
                code: source,
                stdin: samples[i].input,
                versionId: cp?.pythonVersion,
                timeoutMs,
                onOutput: (kind, text) => {
                  if (!isCurrent()) return;
                  if (kind === "out") out += text;
                },
                onNeedInput: (feed) => { if (isCurrent()) feed?.(""); },
              });
            } catch (exn) {
              if (!isCurrent()) return;
              if (exn.error?.kind !== "timeout") throw exn;
              const c = { index: i, verdict: "TE", expected: "", actual: "", diff: null, note: exn.message };
              ranCases[i] = c;
              setCases((previous) => generation === sampleRunGenerationRef.current ? [...previous, c] : previous);
              continue;
            }
            if (!isCurrent()) return;
            const j = judgeCase(samples[i].output, out);
            const c = res.success
              ? { index: i, ...j, stdout: out, elapsedMs: res.elapsedMs }
              : { index: i, ...j, verdict: "RE", note: truncate(res.error, 600) };
            ranCases[i] = c;
            setCases((previous) => generation === sampleRunGenerationRef.current ? [...previous, c] : previous);
          }
          const checked = await checkResults(problem?.judge, samples, ranCases, signal, setCases);
          if (!isCurrent()) return;
          emitRunFinished(checked);
        }
      } catch (exn) {
        if (!isCurrent()) return;
        setSampleError({
          path: targetPath,
          message: exn.message,
          diagnostics: exn.error?.diagnostics ?? [],
          rawLog: exn.error?.rawLog ? truncate(exn.error.rawLog, 12000) : "",
        });
        emitRunFinished(ranCases.filter(Boolean), exn);
      } finally {
        finish();
      }
    },
    [activePath, lang, cp, beginRun, mapCppResult, emitRunFinished, timeoutMs, problem?.judge],
  );

  /** 运行单个样例（Python 逐例；C++ 也走 runCases 单例，复用编译缓存）。 */
  const runOneSample = useCallback(
    (index, samples) => {
      const sample = samples[index];
      if (sample) return runAllSamples([sample], index);
    },
    [runAllSamples],
  );

  /** 终端「运行」：以 stdin 文本框内容喂入运行当前文件（同 dock 交互路径，
      需要输入时经 onNeedInput 由终端续行喂入）。 */
  const runInTerminal = useCallback(async () => {
    if (!activePath) return;
    if (lang !== "cpp" && lang !== "python") {
      toast.info("当前文件不是可运行代码（Markdown / 纯文本）");
      return;
    }
    const { client, isCurrent, onLog, onStage, finish } = beginRun("terminal", lang);
    appendConsole(`—— 运行 ${activePath}（${lang === "cpp" ? `C++ · ${cp?.cppStd ?? "c++20"} · -${cp?.cppOptimization ?? "O0"}` : "Python"}）——\n`);
    const source = contentRef.current[activePath] ?? "";
    const onNeedInput = (feed) => {
      if (!isCurrent() || !feed) return;
      feedRef.current = feed;
      setTermRunState("waiting-input");
    };
    try {
      if (lang === "cpp") {
        const res = await client.run({
          source,
          std: cp?.cppStd ?? "c++20",
          optimization: cp?.cppOptimization,
          stdin: stdinText,
          interactive: true,
          timeoutMs,
          onLog,
          onStage,
          onNeedInput,
        });
        if (!isCurrent()) return;
        if (res.trap) appendConsole(`\n运行时错误：${truncate(res.trap, 600)}\n`);
        appendConsole(`\n程序结束（退出码 ${res.exitCode}，${(res.elapsedMs / 1000).toFixed(2)}s）\n`);
      } else {
        const res = await client.run({
          code: source,
          stdin: stdinText,
          interactive: true,
          versionId: cp?.pythonVersion,
          timeoutMs,
          onOutput: (kind, text) => onLog(text),
          onStage,
          onNeedInput,
        });
        if (!isCurrent()) return;
        appendConsole(res.success ? `\n程序结束（${(res.elapsedMs / 1000).toFixed(2)}s）\n` : `\n${res.error}\n`);
      }
    } catch (exn) {
      if (!isCurrent()) return;
      appendConsole(`\n✗ ${exn.message}\n`);
      if (exn.error?.diagnostics) report(exn.error.diagnostics);
    } finally {
      finish();
    }
  }, [activePath, lang, cp, beginRun, stdinText, timeoutMs, appendConsole, report]);

  const sendLine = useCallback(
    (line) => {
      if (!terminalRunRef.current || !feedRef.current) return;
      appendConsole(`≫ ${line}\n`);
      feedRef.current(terminalRunRef.current.langId === "cpp" ? `${line}\n` : line);
      feedRef.current = null;
      setTermRunState("running");
    },
    [appendConsole],
  );
  const sendEof = useCallback(() => {
    if (!terminalRunRef.current || !feedRef.current) return;
    appendConsole("≪ EOF\n");
    feedRef.current("");
    feedRef.current = null;
    setTermRunState("running");
  }, [appendConsole]);

  const stopRun = useCallback((channel = "terminal") => {
    const previous = interruptRun(channel);
    if (!previous) return;
    if (channel === "samples") {
      setSampleRun(null);
      setSampleStage("");
      setSampleError({ path: previous.path, message: "样例运行已手动终止", diagnostics: [], rawLog: "" });
      return;
    }
    setTermRunState("idle");
    setTermStage("");
    appendConsole("\n（已手动终止）\n");
  }, [interruptRun, appendConsole]);


  /* ---------- 快捷键 ----------
     注册表与作用域规则在 lib/ide-keymap.mjs，这里只提供「动作」。
     三个入口（/ide、题目页内嵌、模拟赛分栏）共用同一份注册表，避免漂移。
     关闭开关（设置 → 编程 → 快捷键）后整段接管失效，浏览器默认行为回归。 */
  const downloadActive = useCallback(() => {
    const path = activeRef.current;
    if (!path) return;
    const content = contentRef.current[path] ?? "";
    try {
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = path.split("/").pop() || "code.txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (exn) {
      toast.error(`下载失败：${exn.message}`);
    }
  }, []);

  /** 切到相邻标签（Alt/Ctrl+Alt+←/→）。 */
  const cycleTab = useCallback(
    (delta) => {
      if (!openPaths.length) return;
      const i = Math.max(0, openPaths.indexOf(activePath));
      const next = openPaths[(i + delta + openPaths.length) % openPaths.length];
      if (next) openFile(next);
    },
    [openPaths, activePath, openFile],
  );

  // 侧栏原本显示别的模块时文件管理还没挂载，ref 是 null —— 等它挂上再执行
  const withFileManager = (fn) => setTimeout(() => fn(fileMgrRef.current), 0);

  const ideHandlers = {
    save: () => saveNow(),
    saveAs: downloadActive,
    newFile: () => {
      wb.showModule("files");
      withFileManager((mgr) => mgr?.newFile());
    },
    newFolder: () => {
      wb.showModule("files");
      withFileManager((mgr) => mgr?.newFolder());
    },
    openFile: () => {
      wb.showModule("files");
      withFileManager((mgr) => mgr?.upload());
    },
    closeTab: () => activeRef.current && closeTab(activeRef.current),
    closeOthers: () => activeRef.current && closeTabs(activeRef.current, "others"),
    nextTab: () => cycleTab(1),
    prevTab: () => cycleTab(-1),
    pinTab: () => activeRef.current && togglePin(activeRef.current),
    leftBar: () => wb.patch((p) => ({ leftOpen: !p.leftOpen })),
    rightBar: () => wb.patch((p) => ({ rightOpen: !p.rightOpen })),
    terminal: () => (wb.layout.termOpen ? wb.patch({ termOpen: false }) : wb.showTerm("terminal", true)),
    focusFiles: () => wb.showModule("files"),
    samples: () => wb.showModule("samples"),
    outline: () => wb.showModule("outline"),
    ideSettings: () => wb.showModule("settings"),
    toggleWrap: () => patchCp({ wordWrap: cp?.wordWrap === false }),
    zoomIn: () => patchCp({ editorFontSize: (cp?.editorFontSize ?? 13) + 1 }),
    zoomOut: () => patchCp({ editorFontSize: (cp?.editorFontSize ?? 13) - 1 }),
    zoomReset: () => patchCp({ editorFontSize: 13 }),
    fullscreen: () => toggleFullscreenRef.current?.(),
    run: () => {
      wb.showTerm("terminal");
      runInTerminal();
    },
    stop: () => stopRun(),
    runAllSamples: () => {
      if (!sampleSet.cases.length) return;
      wb.showModule("samples");
      runAllSamples(sampleSet.cases);
    },
    quickOpen: () => setQuickOpen(true),
    help: () => setHelpOpen(true),
  };

  useIdeShortcuts({
    enabled: mounted && cp?.keymap !== false && !helpOpen,
    handlers: ideHandlers,
    scopeRef: ideRef,
    // /ide 页面本身就是工作台：整个文档都算 IDE；内嵌模式只认 IDE 容器内
    routeLevel: !embedded,
  });

  /* ---------- 全屏（仅 IDE 元素） ---------- */
  useEffect(() => {
    if (fullscreenState) return;
    const sync = () => setInternalFullscreen(document.fullscreenElement === ideRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [fullscreenState]);
  useEffect(() => {
    if (!pseudoFs) return;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (fullscreenState?.exitPageFullscreen) fullscreenState.exitPageFullscreen();
      else setInternalPseudoFs(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [pseudoFs, fullscreenState]);
  const isFull = fullscreen || pseudoFs;
  /** 屏幕全屏：Fullscreen API（浏览器级，隐藏浏览器 UI）；不可用时退化为页面内全屏。 */
  const toggleFullscreen = useCallback(async () => {
    if (fullscreenState?.toggleFullscreen) {
      await fullscreenState.toggleFullscreen();
      return;
    }
    const el = ideRef.current;
    if (!el) return;
    if (document.fullscreenElement) return document.exitFullscreen?.();
    try {
      if (!el.requestFullscreen) throw new Error("unsupported");
      setInternalPseudoFs(false);
      await el.requestFullscreen();
    } catch {
      setInternalPseudoFs(true);
    }
  }, [fullscreenState]);
  /** 页面内全屏：IDE 铺满浏览器视口（盖住站点顶栏），保留浏览器标签 / 地址栏。 */
  const togglePageFullscreen = useCallback(async () => {
    if (fullscreenState?.togglePageFullscreen) {
      await fullscreenState.togglePageFullscreen();
      return;
    }
    if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => {});
    setInternalPseudoFs((v) => !v);
  }, [fullscreenState]);
  const toggleFullscreenRef = useRef(toggleFullscreen);
  toggleFullscreenRef.current = toggleFullscreen;

  /* ---------- 编辑器配色：沿用全局 IDE 主题（外观设置联动） ---------- */
  const themeDef = editorThemeDef(cp?.editorTheme);
  const editorBg = themeDef?.colors?.["editor.background"];

  useEffect(() => {
    if (activePath) setRecent((prev) => [activePath, ...prev.filter((p) => p !== activePath)].slice(0, 20));
  }, [activePath]);

  // 快速打开的「最近文件」刷新后保持（设备本地数据，见 lib/ide-ui.js）
  useEffect(() => {
    if (!mounted) return;
    patchIdeUi({ recent });
  }, [mounted, recent]);

  // Studio 模式命令总线：监听顶部居中动作胶囊（运行/停止/检查/笔记/提交前切回代码标签）并同步运行态与徽标
  useEffect(() => {
    if (!studioMode) return undefined;
    studio.dispatch({ type: "registerIdeTabs", tabs: ["cases", "result", "terminal", "problems", "settings"] });
    const onCmd = (e) => {
      const cmd = e?.detail;
      if (!cmd) return;
      if (cmd.type === "run-samples") studioCmdRef.current.runSamples?.();
      else if (cmd.type === "stop-samples") studioCmdRef.current.stopSamples?.();
      else if (cmd.type === "check") studioCmdRef.current.checkCode?.();
      else if (cmd.type === "open-notes") studioCmdRef.current.openNotes?.();
      else if (cmd.type === "prepare-submit") studioCmdRef.current.prepareSubmit?.();
    };
    window.addEventListener("ac-studio-cmd", onCmd);
    return () => window.removeEventListener("ac-studio-cmd", onCmd);
  }, [studioMode, studio.dispatch]);

  const studioCasesList = resultsMap[activePath] ?? [];
  const studioPassCount = studioCasesList.filter((c) => c.verdict === "AC").length;
  const studioSampleTotal = sampleSet.cases.length;
  const studioSampleRunning = sampleRun?.path === activePath;
  const studioTermRunning = termRunState !== "idle";

  useEffect(() => {
    if (!studioMode) return;
    window.dispatchEvent(
      new CustomEvent("ac-studio-status", {
        detail: {
          running: studioSampleRunning,
          diagCount: diags.length,
        },
      }),
    );
    studio.dispatch({
      type: "setIdeBadges",
      badges: {
        result: {
          badge: studioSampleRunning ? "…" : studioCasesList.length ? `${studioPassCount}/${studioSampleTotal}` : null,
          tone: studioCasesList.length && studioPassCount === studioSampleTotal ? "ok" : studioCasesList.length ? "fail" : null,
        },
        terminal: { badge: studioTermRunning ? "运行中" : null },
        problems: {
          badge: diags.length || null,
          tone: diags.some((d) => d.severity === "error") ? "fail" : null,
        },
      },
    });
  }, [
    studioMode,
    studioSampleRunning,
    studioCasesList.length,
    studioPassCount,
    studioSampleTotal,
    studioTermRunning,
    diags,
    studio.dispatch,
  ]);

  /* ---------- 渲染 ---------- */
  const dirty = (f) => (savedSnapshot[f.path] ?? null) !== f.content;
  const L = wb.layout;
  // /ide（非嵌入、非全屏）：铺满顶栏以下的整个视口——不再限制 1600px 最大宽度，
  // 也不留外边距/圆角，超宽屏下编辑器与侧栏可以一直伸展到窗口边缘。
  const shellCls = isFull
    ? `vsc flex flex-col overflow-hidden ${pseudoFs ? "ide-pseudo-fullscreen" : ""}`
    : embedded
      ? "vsc flex h-full min-h-0 flex-col overflow-hidden"
      : "vsc flex w-full flex-col overflow-hidden border-t";
  const shellStyle = {
    // /ide：由父级（app/globals.css 的 :has(.ide-fullbleed) 规则）把 main
    // 撑成视口剩余高度，这里 100% 填满，避免 header 边框导致的 1px 溢出。
    height: isFull ? "100dvh" : "100%",
    minHeight: isFull ? undefined : embedded ? 0 : 420,
    background: "var(--vsc-panel)",
    borderColor: "var(--vsc-border)",
    ...(editorBg ? { "--vsc-editor": editorBg } : {}),
  };

  if (!mounted || !cp || !L) {
    return (
      <div className={embedded ? "h-full min-h-0 w-full" : "ide-fullbleed"}>
        <div className={shellCls} style={shellStyle}>
          <div className="grid flex-1 place-items-center text-[13px] opacity-70">
            <span className="flex items-center gap-2">
              <Spinner className="size-3.5" /> 正在打开工作区…
            </span>
          </div>
        </div>
      </div>
    );
  }

  const running = termRunState !== "idle";
  const errCount = diags.filter((d) => d.severity !== "warning" && d.severity !== "note" && d.severity !== "info").length;
  const warnCount = diags.filter((d) => d.severity === "warning").length;
  const passCount = cases.filter((c) => c.verdict === "AC").length;
  const termTab = L.termTab === "ci" && !ciSlot ? "terminal" : L.termTab;
  const langLabel =
    lang === "python" ? "Python" : lang === "markdown" ? "Markdown" : lang === "text" ? "纯文本" : "C++";
  const stdLabel = !runnable
    ? lang === "markdown"
      ? "Markdown"
      : "纯文本"
    : lang === "python"
      ? pythonVersion(cp.pythonVersion).label.split(" · ")[0]
      : `${(cp.cppStd ?? "c++20").toUpperCase()} -${cp.cppOptimization}`;
  // 嵌入题目页时，当前文件没绑定题目（例如正在编辑 Markdown 存档）也要能看到本题题面
  const pageProblem = ideProblemKey(problemOverride) === ideProblemKey(problemSeed) ? problemOverride : seedProblem;
  const panelProblem = boundKey ? problem : privateContest ? privateRecord : embedded ? pageProblem : null;

  const renderModule = (id) => {
    switch (id) {
      case "samples":
        return (
          <SamplesPanel
            judge={problem?.judge}
            filePath={activePath}
            fileLang={lang}
            set={sampleSet}
            onChangeCases={cases => setFileSamples({ ...sampleSet, cases })}
            onImportProblem={importProblem}
            onUnbindProblem={() => setFileSamples({ ...sampleSet, problem: null })}
            importing={importing}
            results={cases}
            runningIdx={sampleRun?.path === activePath ? sampleRun.index : null}
            stage={sampleStage}
            error={sampleError?.path === activePath ? sampleError : null}
            onRunAll={runAllSamples}
            onRunOne={runOneSample}
            onStop={() => stopRun("samples")}
            onClearResults={() => {
              setResultsMap((prev) => ({ ...prev, [activePath]: [] }));
              if (sampleError?.path === activePath) setSampleError(null);
            }}
          />
        );
      case "statement":
        return <StatementPanel problem={panelProblem} loading={problemLoading} onGoSamples={() => wb.showModule("samples")} />;
      case "files":
        return (
          <FileManager
            ref={fileMgrRef}
            files={files}
            folders={folders}
            activePath={activePath}
            isDirty={dirty}
            onOpen={(p) => {
              openFile(p);
              if (wb.isMobile) wb.patch({ leftOpen: false, rightOpen: false });
            }}
            onCreate={createFile}
            onCreateFolder={createFolder}
            onRename={renameFile}
            onRenameFolder={renameFolder}
            onDelete={removeFile}
            onDeleteFolder={removeFolder}
            onDeleteMany={removeMany}
            onTransfer={transferMany}
            onUpload={uploadFiles}
            onRefresh={refreshFiles}
            onSelectDetail={(node) => {
              setSelection(node);
            }}
            sort={fileSort}
            onSort={setFileSort}
            wrapNames
          />
        );
      case "tabs":
        return (
          <ActiveTabsPanel
            openPaths={openPaths}
            files={files}
            activePath={activePath}
            pinnedPath={pinnedPath}
            isDirty={dirty}
            onSelect={(p) => {
              setActivePath(p);
              if (wb.isMobile) wb.patch({ leftOpen: false, rightOpen: false });
            }}
            onClose={closeTab}
            onCloseMany={closeTabs}
            onTogglePin={togglePin}
            onOpenFiles={() => wb.showModule("files")}
          />
        );
      case "outline":
        return (
          <OutlinePanel
            path={activePath}
            lang={lang}
            code={code}
            onJump={(sym) => {
              const ed = window.__ysMonaco?.editor;
              if (!ed) return;
              ed.setPosition({ lineNumber: sym.line, column: sym.col || 1 });
              ed.revealLineInCenter(sym.line);
              ed.focus();
            }}
          />
        );
      case "settings":
        return (
          <IdeSettingsPanel
            layout={L}
            onAssign={wb.assignModule}
            onPatch={wb.patch}
            cp={cp}
            onCp={patchCp}
            ai={ai}
            onAi={patchAi}
            selection={selection}
            activeFile={activeFile}
            files={files}
            folders={folderRecords}
            studioMode={studioMode}
          />
        );
      default:
        return null;
    }
  };

  /** 侧栏：顶部标签条（同侧多个功能块切换）+ 当前功能块。 */
  const Sidebar = ({ side }) => {
    const mods = modulesOn(L, side);
    if (!mods.length) return null;
    const open = side === "left" ? L.leftOpen : L.rightOpen;
    if (!open) return null;
    const tabKey = side === "left" ? "leftTab" : "rightTab";
    const cur = mods.find((item) => item.id !== 'chat' && item.id === L[tabKey])?.id || mods.find((item) => item.id !== 'chat')?.id;
    const width = wb.isMobile
      ? "min(320px, calc(100% - 24px))"
      : embedded
        ? `min(${side === "left" ? L.leftW : L.rightW}px, 40%)`
        : side === "left"
          ? L.leftW
          : L.rightW;
    return (
      <aside
        aria-label={side === "left" ? "左侧栏" : "右侧栏"}
        className={`flex min-h-0 shrink-0 flex-col ${side === "left" ? "border-r" : "border-l"} ${
          wb.isMobile ? `absolute top-0 bottom-0 z-40 shadow-xl ${side === "left" ? "left-0" : "right-0"}` : "relative"
        }`}
        style={{ width, background: "var(--vsc-panel)", borderColor: "var(--vsc-border)" }}
      >
        <div
          role="tablist"
          className="flex min-h-[35px] shrink-0 flex-wrap items-center border-b"
          style={{ borderColor: "var(--vsc-border)" }}
        >
          {mods.map((m) => {
            const on = m.id === cur;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={on}
                aria-haspopup={m.id === 'chat' ? 'dialog' : undefined}
                disabled={m.id === 'chat' && !!(privateContest || panelProblem?.platform === 'private' || (boundKey && !panelProblem))}
                onClick={() => m.id === 'chat' ? setChatOpen(true) : wb.patch({ [tabKey]: m.id })}
                className="relative h-[34px] shrink-0 px-2.5 text-[12px] whitespace-nowrap"
                style={{ color: on ? "var(--vsc-fg-strong)" : "var(--vsc-fg-muted)" }}
              >
                {m.label}
                {m.id === "samples" && sampleSet.cases.length > 0 && (
                  <span className="ml-1 text-[10px] tabular-nums opacity-70">{sampleSet.cases.length}</span>
                )}
                {m.id === "tabs" && openPaths.length > 0 && (
                  <span className="ml-1 text-[10px] tabular-nums opacity-70">{openPaths.length}</span>
                )}
                {on && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[color:var(--vsc-accent)]" />}
              </button>
            );
          })}
          <button
            type="button"
            title={`收起${side === "left" ? "左" : "右"}侧栏`}
            aria-label={`收起${side === "left" ? "左" : "右"}侧栏`}
            onClick={() => wb.patch({ [side === "left" ? "leftOpen" : "rightOpen"]: false })}
            className="ml-auto grid h-[34px] w-8 shrink-0 place-items-center opacity-60 hover:opacity-100"
          >
            <X className="size-3.5" strokeWidth={1.5} />
          </button>
        </div>
        <div className="min-h-0 flex-1">{cur ? renderModule(cur) : <button type="button" className="w-full py-4 text-xs" onClick={() => setChatOpen(true)}>打开 AI 对话浮窗</button>}</div>
        {!wb.isMobile && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="调整侧栏宽度"
            className={`vsc-sash top-0 bottom-0 w-1 cursor-col-resize ${side === "left" ? "-right-[3px]" : "-left-[3px]"}`}
            data-active={wb.dragging === side}
            onPointerDown={wb.startDrag(side)}
            onDoubleClick={() => wb.patch({ [side === "left" ? "leftW" : "rightW"]: LAYOUT_DEFAULTS[side === "left" ? "leftW" : "rightW"] })}
          />
        )}
      </aside>
    );
  };

  const termActions =
    termTab === "terminal" ? (
      <>
        <ActionButton icon={Play} title={running ? "重新运行当前文件 (F5)" : "运行当前文件 (F5)"} onClick={runInTerminal} disabled={!activePath || !runnable} />
        {running && <ActionButton icon={Square} title="终止运行" onClick={() => stopRun("terminal")} />}
        <ActionButton icon={Trash2} title="清除终端" onClick={() => setConsoleText("")} />
      </>
    ) : termTab === "problems" ? (
      <ActionButton icon={Trash2} title="清除问题" onClick={() => report([])} disabled={!diags.length} />
    ) : ciActionsUrl ? (
      <a
        href={ciActionsUrl}
        target="_blank"
        rel="noreferrer"
        title="在 GitHub Actions 中查看"
        className="inline-flex h-[22px] items-center gap-1 rounded-[5px] px-1.5 text-[12px] hover:bg-[color:var(--vsc-statusbar-hover)]"
      >
        Actions <ArrowUpRight className="size-3.5" strokeWidth={1.5} />
      </a>
    ) : null;

  const leftMods = modulesOn(L, "left");
  const rightMods = modulesOn(L, "right");

  if (studioMode) {
    const isMobileStudio = wb.isMobile;
    const isTabletStudio = studio.breakpoint === "tablet";
    const editorSlot = slotOfModule(studio.layout, "editor");
    const runnerSlot = slotOfModule(studio.layout, "runner");
    const edFullscreen = studio.fullscreenPane === "editor";
    const runFullscreen = studio.fullscreenPane === "runner";
    const edCollapsed = !isMobileStudio && Boolean(studio.layout.collapsedSlots?.[editorSlot]);
    const runnerCollapsed = !isMobileStudio && Boolean(studio.layout.collapsedSlots?.[runnerSlot]);
    const showEditorCard = !isMobileStudio || studio.mobileTab === "editor";
    const showRunnerCard = !isMobileStudio || studio.mobileTab === "runner";
    const studioAvail = studio.availableTabs ?? [];
    const hasAiStudio = studioAvail.includes("ai") || studioAvail.includes("deepseek") || studioAvail.includes("inline");
    const gridMeta = studioGridTemplate(studio.layout, studio.breakpoint, { hasAi: hasAiStudio });

    const editorDraggedTabIds = tabsInPane(studio.layout, "editor", studioAvail);
    const editorActiveTab = resolvePaneActiveTab(studio.layout, "editor", studioAvail);
    const runnerTabIds = tabsInPane(studio.layout, "runner", studioAvail);
    const runnerActiveTab = resolvePaneActiveTab(studio.layout, "runner", studioAvail);

    const isRunnableFile = (file) => file && (file.lang === "cpp" || file.lang === "python");
    const resolveCodeFilePath = () => {
      const curFile = workspaceFiles.get(activeRef.current);
      if (isRunnableFile(curFile)) return curFile.path;
      const pinFile = workspaceFiles.get(pinnedRef.current);
      if (isRunnableFile(pinFile)) return pinFile.path;
      const curDir =
        activeRef.current && activeRef.current.includes("/")
          ? activeRef.current.slice(0, activeRef.current.lastIndexOf("/"))
          : "";
      const seedIdx = problemSeed?.index ? String(problemSeed.index).toLowerCase() : "";
      const openRunnable = openPaths.map((p) => workspaceFiles.get(p)).filter(isRunnableFile);
      if (curDir && seedIdx) {
        const hit = openRunnable.find(
          (f) => f.path.startsWith(`${curDir}/`) && f.name.toLowerCase().startsWith(`${seedIdx}.`),
        );
        if (hit) return hit.path;
      }
      if (curDir) {
        const hit = openRunnable.find((f) => f.path.startsWith(`${curDir}/`));
        if (hit) return hit.path;
      }
      if (openRunnable[0]) return openRunnable[0].path;
      const allRunnable = files.filter(isRunnableFile);
      if (curDir) {
        const hit = allRunnable.find((f) => f.path.startsWith(`${curDir}/`));
        if (hit) return hit.path;
      }
      return allRunnable[0]?.path ?? activeRef.current;
    };

    const ensureCodeTabActive = () => {
      const codePath = resolveCodeFilePath();
      if (codePath && codePath !== activeRef.current) {
        if (activeRef.current) flushPendingSave(activeRef.current)?.catch(() => {});
        activeRef.current = codePath;
        openFile(codePath);
      }
      studio.dispatch({ type: "activateTab", paneId: "editor", tabId: "code" });
      const file = workspaceFiles.get(codePath);
      const codeLang = file?.lang ?? "cpp";
      const codeText = codePath ? contentRef.current[codePath] ?? file?.content ?? "" : "";
      const codeSamples =
        vaultProblem && file?.path === activePath
          ? sampleSet.cases
          : sampleSetOf(samplesMap, codePath).cases;
      return { codePath, codeLang, codeText, codeSamples };
    };

    const triggerStudioSamples = (overrideCases = null) => {
      const { codePath, codeLang, codeText, codeSamples } = ensureCodeTabActive();
      const list = Array.isArray(overrideCases) ? overrideCases : codeSamples;
      studio.dispatch({ type: "activateTabAndReveal", tabId: "result" });
      if (!codePath || (codeLang !== "cpp" && codeLang !== "python")) {
        toast.info("未找到可运行的代码文件（C++ / Python）");
        return;
      }
      if (!list.length) {
        toast.info("当前代码文件暂无测试用例，请先在「测试用例」标签添加");
        return;
      }
      runAllSamples(list, -1, { path: codePath, lang: codeLang, code: codeText });
    };

    studioCmdRef.current = {
      runSamples: () => triggerStudioSamples(),
      stopSamples: () => stopRun("samples"),
      prepareSubmit: () => {
        ensureCodeTabActive();
      },
      checkCode: () => {
        studio.dispatch({ type: "activateTabAndReveal", tabId: "problems" });
        toast.info(diags.length ? `静态分析发现 ${diags.length} 条诊断（已在编辑器行内标红/标黄）` : "当前代码语法检查正常（0 诊断）");
      },
      openNotes: () => {
        studio.dispatch({ type: "activateTab", paneId: "editor", tabId: "code" });
        const curDir =
          activeRef.current && activeRef.current.includes("/")
            ? activeRef.current.slice(0, activeRef.current.lastIndexOf("/"))
            : "";
        const mdPath =
          (curDir && openPaths.find((p) => p.startsWith(`${curDir}/`) && p.endsWith(".md"))) ||
          (curDir && files.find((f) => f.path.startsWith(`${curDir}/`) && f.path.endsWith(".md"))?.path) ||
          openPaths.find((p) => p.endsWith(".md")) ||
          files.find((f) => f.path.endsWith(".md"))?.path;
        if (mdPath) {
          openFile(mdPath);
          if (isMobileStudio) studio.dispatch({ type: "mobileTab", tab: "editor" });
          toast.info(`已打开题解笔记：${mdPath.split("/").pop()}`);
        } else {
          const notePath = curDir ? `${curDir}/notes.md` : "notes.md";
          createFile(notePath);
          if (isMobileStudio) studio.dispatch({ type: "mobileTab", tab: "editor" });
        }
      },
    };

    const doStudioFormat = () => {
      if (!activePath || (lang !== "cpp" && lang !== "python")) {
        toast.info("当前文件类型暂不支持自动格式化");
        return;
      }
      const next = formatCode(lang, code);
      if (next !== code) {
        handleEditorChange(next);
        toast.success("已格式化当前代码");
      } else {
        toast.info("代码格式已整洁");
      }
    };

    const startStudioRowDrag = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const wsEl = studioColRef.current?.closest(".studio-workspace");
      const rect = wsEl?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      const startY = e.clientY;
      const startSplit = studio.layout.midSplit;
      setStudioRowDragging(true);
      document.body.classList.add("studio-resizing", "studio-resizing-row");
      const onMove = (ev) => {
        const dyPct = ((ev.clientY - startY) / rect.height) * 100;
        const next = Math.round(Math.min(82, Math.max(22, startSplit + dyPct)) * 10) / 10;
        studio.dispatch({ type: "midSplit", value: next });
        studio.dispatch({
          type: "hud",
          hud: { x: ev.clientX, y: ev.clientY, text: `上 ${Math.round(next)}% / 下 ${Math.round(100 - next)}%` },
        });
      };
      const onUp = () => {
        setStudioRowDragging(false);
        studio.dispatch({ type: "hud", hud: null });
        document.body.classList.remove("studio-resizing", "studio-resizing-row");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    };

    const collapseDirForSlot = (slot) => {
      if (isMobileStudio) return null;
      if (slot === "left") return "left";
      if (slot === "right") return "right";
      return "down";
    };

    const activeDirty = activeFile ? dirty(activeFile) : false;
    const analysisBadge =
      analysisMode === "enhanced"
        ? lang === "python"
          ? "Pyright 增强"
          : "clangd 增强"
        : "轻量检查";
    const onSwapModules = (sourcePane, targetPane) =>
      studio.dispatch({ type: "swapModules", sourcePane, targetPane });
    const onMoveTab = (tabId, targetPane, beforeTabId = null) =>
      studio.dispatch({ type: "moveTab", tabId, targetPane, beforeTabId });

    const isEdSwapTarget = studioDrag?.kind === "pane" && studioDrag.targetPane === "editor" && studioDrag.sourcePane !== "editor";
    const isEdTabTarget = studioDrag?.kind === "tab" && studioDrag.targetPane === "editor";
    const isTabActiveInHost = (tabId) => {
      const hostPane = paneOfTab(studio.layout, tabId);
      const hostSlot = slotOfModule(studio.layout, hostPane);
      if (!isMobileStudio && studio.layout.collapsedSlots?.[hostSlot]) return false;
      return resolvePaneActiveTab(studio.layout, hostPane, studioAvail) === tabId;
    };

    const EdCollapseIcon =
      collapseDirForSlot(editorSlot) === "left"
        ? ChevronDown
        : collapseDirForSlot(editorSlot) === "right"
          ? ChevronUp
          : edCollapsed
            ? ChevronUp
            : ChevronDown;

    return (
      <div
        ref={(el) => {
          ideRef.current = el;
          studioColRef.current = el;
        }}
        className={isMobileStudio ? "vsc flex h-full min-h-0 w-full flex-col" : "vsc studio-slot-contents"}
        style={editorBg ? { "--vsc-editor": editorBg } : undefined}
      >
        {/* 代码编辑器卡片（按 slots 零卸载定位，支持拖拽交换与拖入功能标签） */}
        {showEditorCard && (
          <div
            className={`min-h-0 min-w-0 flex flex-col ${
              isMobileStudio ? "flex-1" : isTabletStudio && editorSlot === "right" ? "studio-drawer-slot" : ""
            }`}
            style={isMobileStudio ? undefined : studioSlotGridStyle(editorSlot)}
          >
            {edCollapsed && (editorSlot === "left" || editorSlot === "right") ? (
              <button
                type="button"
                data-studio-uncollapse="editor"
                onClick={() => studio.dispatch({ type: "collapseSlot", slotId: editorSlot, force: false })}
                title="点击展开代码编辑器"
                className="studio-collapsed-strip"
              >
                <Braces className="text-primary size-4" />
                <span className="studio-v-label">代码</span>
              </button>
            ) : (
              <article
                data-studio-pane="editor"
                data-studio-slot={editorSlot}
                data-fullscreen={edFullscreen ? "true" : undefined}
                data-drop-target={isEdSwapTarget ? "true" : undefined}
                data-tab-drop-target={isEdTabTarget ? "true" : undefined}
                className={`studio-pane flex-1 ${edFullscreen ? "studio-pane-fullscreen" : ""}`}
              >
                {/* Row 1: 拖拽手柄 + 文件树按钮 + 已打开文件标签 + 拖入的功能标签 + 折叠/恢复/全屏/收起 */}
                <StudioTabHeader
                  paneId="editor"
                  enableSwapDrag
                  onSwapModules={onSwapModules}
                  onToggleFullscreen={() => studio.dispatch({ type: "fullscreen", paneId: "editor" })}
                  measureKey={`${openPaths.join("|")}#${editorDraggedTabIds.join("|")}`}
                  activeKey={editorActiveTab === "code" ? activePath || "" : editorActiveTab}
                  leading={
                    <button
                      type="button"
                      data-active={studioDrawer === "files" ? "true" : undefined}
                      onClick={() => setStudioDrawer((prev) => (prev === "files" ? null : "files"))}
                      title="展开/收起比赛工作区文件树"
                      aria-label="工作区文件树"
                      className="studio-act-btn shrink-0"
                    >
                      <FolderTree className="size-3.5" />
                    </button>
                  }
                  actions={
                    <>
                      {!isMobileStudio && (
                        <button
                          type="button"
                          data-studio-reset="editor"
                          onClick={() => studio.dispatch({ type: "reset", paneId: "editor" })}
                          title="恢复代码区默认高度"
                          aria-label="恢复editor默认尺寸"
                          className="studio-act-btn"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        data-studio-fullscreen="editor"
                        data-active={edFullscreen ? "true" : undefined}
                        onClick={() => studio.dispatch({ type: "fullscreen", paneId: "editor" })}
                        title={edFullscreen ? "恢复代码区大小（Esc）" : "全屏代码区"}
                        aria-label={edFullscreen ? "恢复editor大小" : "全屏editor"}
                        className="studio-act-btn"
                      >
                        {edFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                      </button>
                      {!isMobileStudio && (
                        <button
                          type="button"
                          data-studio-collapse="editor"
                          onClick={() => studio.dispatch({ type: "collapseSlot", slotId: editorSlot })}
                          title={edCollapsed ? "展开代码区" : "折叠代码区"}
                          aria-label={edCollapsed ? "展开editor" : "折叠editor"}
                          className="studio-act-btn"
                        >
                          <EdCollapseIcon className="size-3.5" />
                        </button>
                      )}
                    </>
                  }
                >
                  {openPaths.map((p) => {
                    const f = workspaceFiles.get(p);
                    const name = f?.name || p.split("/").pop();
                    const isActive = editorActiveTab === "code" && p === activePath;
                    const isMod = f ? dirty(f) : false;
                    const hue = pathHue(p);
                    return (
                      <div
                        key={p}
                        role="tab"
                        aria-selected={isActive}
                        data-active={isActive ? "true" : undefined}
                        data-studio-file-tab={p}
                        onClick={() => {
                          setActivePath(p);
                          studio.dispatch({ type: "activateTab", paneId: "editor", tabId: "code" });
                        }}
                        onAuxClick={(e) => {
                          if (e.button === 1) {
                            e.preventDefault();
                            closeTab(p);
                          }
                        }}
                        title={p}
                        className="studio-tab-btn group cursor-pointer pr-1.5"
                      >
                        <span
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ background: `hsl(${hue} 78% 54%)` }}
                        />
                        <span className="max-w-[9rem] truncate">{name}</span>
                        {isMod && <span className="text-primary text-[10px]" title="未保存">●</span>}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeTab(p);
                          }}
                          aria-label={`关闭 ${name}`}
                          className="hover:bg-muted-foreground/20 ml-0.5 grid size-4 place-items-center rounded opacity-55 transition-opacity group-hover:opacity-100"
                        >
                          <X className="size-2.5" />
                        </button>
                      </div>
                    );
                  })}
                  {openPaths.length === 0 && (
                    <span className="text-muted-foreground inline-flex h-[26px] items-center px-2 text-xs">未打开文件</span>
                  )}
                  {editorDraggedTabIds.map((tabId) => (
                    <StudioDraggableTabButton
                      key={tabId}
                      tabId={tabId}
                      paneId="editor"
                      active={editorActiveTab === tabId}
                      badgeInfo={studio.tabBadges?.[tabId] || null}
                      drag={studioDrag}
                      onActivate={(id) => {
                        if (shouldSuppressTabClick()) return;
                        studio.dispatch({ type: "activateTab", paneId: "editor", tabId: id });
                      }}
                      onMoveTab={onMoveTab}
                    />
                  ))}
                </StudioTabHeader>

                {/* Row 2: 紧凑编辑器工具条（仅代码视图下显示；Markdown/纯文本隐藏编译器检查徽章与补全开关） */}
                {!edCollapsed && editorActiveTab === "code" && (
                  <div className="border-border bg-card flex min-h-9 shrink-0 flex-wrap items-center gap-1.5 border-b px-2.5 py-1">
                    {lang === "cpp" ? (
                      <>
                        <select
                          value={cp.cppStd || "c++20"}
                          onChange={(e) => patchCp({ cppStd: e.target.value })}
                          aria-label="C++ 标准"
                          className="border-border bg-background text-foreground h-6 rounded-[6px] border px-1.5 text-[11px] font-medium outline-none"
                        >
                          <option value="c++20">C++ 20 (WASM)</option>
                          <option value="c++17">C++ 17 (WASM)</option>
                          <option value="c++14">C++ 14 (WASM)</option>
                        </select>
                        <select
                          value={cp.cppOptimization || "O0"}
                          onChange={(e) => patchCp({ cppOptimization: e.target.value })}
                          aria-label="优化等级"
                          className="border-border bg-background text-foreground h-6 rounded-[6px] border px-1.5 text-[11px] font-medium outline-none"
                        >
                          <option value="O0">-O0 快速</option>
                          <option value="O1">-O1 均衡</option>
                          <option value="O2">-O2 优化</option>
                        </select>
                      </>
                    ) : (
                      <span className="border-border bg-muted text-foreground inline-flex h-6 items-center rounded-[6px] border px-2 text-[11px] font-medium">
                        {langLabel}
                      </span>
                    )}

                    {runnable && (
                      <>
                        <button
                          type="button"
                          onClick={() => studio.dispatch({ type: "activateTabAndReveal", tabId: "settings" })}
                          title="点击打开语言服务与编译器设置"
                          className="inline-flex h-[22px] items-center gap-1 rounded-full bg-emerald-500/12 px-2 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
                        >
                          <span className="size-1.5 rounded-full bg-emerald-500" />
                          <span>{analysisBadge}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const next = !ai?.enabled;
                            patchAi({ enabled: next });
                            toast.info(next ? "已开启 AI 行内代码补全" : "已关闭 AI 行内代码补全");
                          }}
                          aria-pressed={Boolean(ai?.enabled)}
                          title="切换 AI 行内幽灵补全 (FIM)"
                          className={`inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[11px] font-medium transition-colors ${
                            ai?.enabled
                              ? "bg-primary/12 text-primary font-semibold"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          }`}
                        >
                          <Sparkles className="size-3" />
                          <span>补全</span>
                        </button>
                      </>
                    )}

                    <div className="ml-auto flex items-center gap-0.5">
                      {runnable && (
                        <button type="button" onClick={doStudioFormat} title="格式化代码" aria-label="格式化代码" className="studio-act-btn">
                          <AlignLeft className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => patchCp({ wordWrap: cp.wordWrap === false })}
                        data-active={cp.wordWrap !== false ? "true" : undefined}
                        title={cp.wordWrap !== false ? "关闭自动换行" : "开启自动换行"}
                        aria-label="切换自动换行"
                        className="studio-act-btn"
                      >
                        <WrapText className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudioDrawer((prev) => (prev === "outline" ? null : "outline"))}
                        data-active={studioDrawer === "outline" ? "true" : undefined}
                        title="展开/收起代码结构大纲"
                        aria-label="代码结构大纲"
                        className="studio-act-btn hidden sm:grid"
                      >
                        <ListTree className="size-3.5" />
                      </button>
                      <button type="button" onClick={saveNow} title="保存草稿 (⌘S)" aria-label="保存代码" className="studio-act-btn">
                        <Save className="size-3.5" />
                      </button>
                      <button type="button" onClick={() => setHelpOpen(true)} title="快捷键帮助 (⇧⌘/)" aria-label="快捷键帮助" className="studio-act-btn">
                        <Keyboard className="size-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* 编辑器本体（即使切到拖入的功能标签也保持挂载，绝不销毁 Monaco！） */}
                <div
                  className="relative min-h-0 flex-1 overflow-hidden"
                  style={{
                    background: "var(--vsc-editor)",
                    display: !edCollapsed && editorActiveTab === "code" ? "flex" : "none",
                  }}
                >
                  {studioDrawer && (
                    <>
                      <button
                        type="button"
                        aria-label="关闭工作区抽屉遮罩"
                        onClick={() => setStudioDrawer(null)}
                        className="absolute inset-0 z-10 bg-black/20"
                      />
                      <aside
                        aria-label="工作区抽屉"
                        data-studio-file-drawer="true"
                        className="border-border bg-card absolute inset-y-0 left-0 z-20 flex h-full w-[min(276px,86%)] flex-col border-r shadow-xl"
                      >
                        <div className="border-border flex h-8 shrink-0 items-center justify-between border-b px-2.5 text-xs font-semibold">
                          <span>{studioDrawer === "files" ? "工作区文件" : studioDrawer === "outline" ? "代码结构" : "活动标签"}</span>
                          <button
                            type="button"
                            onClick={() => setStudioDrawer(null)}
                            aria-label="关闭工作区抽屉"
                            className="studio-act-btn size-6"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                        <div className="min-h-0 flex-1 overflow-hidden">{renderModule(studioDrawer)}</div>
                      </aside>
                    </>
                  )}

                  <EditorPane
                    bare
                    problemKey={privateContest ? `private:${privateContest}` : boundKey}
                    openPaths={openPaths}
                    files={files}
                    activePath={activePath}
                    pinnedPath={pinnedPath}
                    onSelectTab={setActivePath}
                    onCloseTab={closeTab}
                    onCloseMany={closeTabs}
                    onTogglePin={togglePin}
                    wordWrap={cp.wordWrap !== false}
                    fontSize={cp.editorFontSize ?? 13}
                    code={code}
                    lang={lang}
                    onChange={handleEditorChange}
                    readOnly={lockedPaths.has(activePath)}
                    onSave={saveNow}
                    theme={cp.editorTheme}
                    diagnostics={diags}
                    languageService={languageService}
                    analysisMode={analysisMode}
                    monitorLag={monitorLag}
                    getCppContext={() => ({ complete, path: activePath, std: cp.cppStd, auto: cp.autoCheck })}
                    getAi={() => loadAiSettings()}
                    onAiStatus={setAiStatus}
                    onCursor={setCursor}
                    isDirty={dirty}
                    running={running}
                    onRun={() => {
                      studio.dispatch({ type: "activateTabAndReveal", tabId: "terminal" });
                      runInTerminal();
                    }}
                    onStop={() => stopRun("terminal")}
                    onNewFile={() => setStudioDrawer("files")}
                    showRun={L.showRun && runnable}
                  />
                </div>

                {/* 拖入 editor 的功能标签渲染宿主 */}
                <div
                  data-studio-tab-host="editor"
                  className="min-h-0 flex-1 flex-col overflow-hidden"
                  style={{ display: !edCollapsed && editorActiveTab !== "code" ? "flex" : "none" }}
                />

                {/* 编辑器底栏 */}
                {!edCollapsed && editorActiveTab === "code" && (
                  <footer className="border-border bg-muted/40 text-muted-foreground flex h-[30px] shrink-0 items-center justify-between gap-2 border-t px-3 text-[11px]">
                    <span className="truncate">
                      {activeDirty ? "● 未保存改动（⌘S 保存）" : "● 已保存至工作区"}
                      {activePath ? ` · ${activePath}` : ""}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums">
                      行 {cursor.line}, 列 {cursor.col}
                    </span>
                  </footer>
                )}

                {isEdSwapTarget && (
                  <div className="studio-drop-overlay">
                    <span className="bg-primary text-primary-foreground rounded-[8px] px-3 py-1.5 text-xs font-semibold shadow-md">
                      松开以交换：{STUDIO_MODULE_LABELS[studioDrag.sourcePane] || studioDrag.sourcePane} ↔ 代码
                    </span>
                  </div>
                )}
              </article>
            )}
          </div>
        )}

        {/* 拖拽手柄：midTop ↔ midBottom */}
        {!isMobileStudio && gridMeta.showRowSplitter && (
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="拖动调整中列上下模块高度"
            title="拖动调整高度，双击恢复默认"
            tabIndex={0}
            data-studio-splitter="row"
            data-dragging={studioRowDragging ? "true" : undefined}
            onPointerDown={startStudioRowDrag}
            onDoubleClick={() => studio.dispatch({ type: "reset", paneId: "editor" })}
            onKeyDown={(e) => {
              const h = studioColRef.current?.closest(".studio-workspace")?.getBoundingClientRect().height || 760;
              if (e.key === "ArrowUp") { e.preventDefault(); studio.dispatch({ type: "resizeRow", deltaPct: e.shiftKey ? -6 : -2, colHeight: h }); }
              else if (e.key === "ArrowDown") { e.preventDefault(); studio.dispatch({ type: "resizeRow", deltaPct: e.shiftKey ? 6 : 2, colHeight: h }); }
              else if (e.key === "Home") { e.preventDefault(); studio.dispatch({ type: "reset", paneId: "editor" }); }
            }}
            className="studio-splitter-h"
            style={{ gridColumn: "3 / 4", gridRow: "2 / 3" }}
          />
        )}

        {/* 测试用例/结果/终端/诊断/设置 模块卡片（按 slots 零卸载定位，支持拖拽交换与拖入任意标签） */}
        {showRunnerCard && (
          <div
            className={`min-h-0 min-w-0 flex flex-col ${
              isMobileStudio ? "flex-1" : isTabletStudio && runnerSlot === "right" ? "studio-drawer-slot" : ""
            }`}
            style={isMobileStudio ? undefined : studioSlotGridStyle(runnerSlot)}
          >
            {runnerCollapsed && (runnerSlot === "left" || runnerSlot === "right") ? (
              <button
                type="button"
                data-studio-uncollapse="runner"
                onClick={() => studio.dispatch({ type: "collapseSlot", slotId: runnerSlot, force: false })}
                title="点击展开测试用例与终端"
                className="studio-collapsed-strip"
              >
                <CheckSquare className="text-emerald-600 size-4" />
                <span className="studio-v-label">测试用例</span>
              </button>
            ) : (
              <StudioPane
                paneId="runner"
                slotId={runnerSlot}
                tabIds={runnerTabIds}
                activeTab={runnerActiveTab}
                tabBadges={studio.tabBadges}
                onTabChange={(id) => studio.dispatch({ type: "activateTab", paneId: "runner", tabId: id })}
                onMoveTab={onMoveTab}
                onSwapModules={onSwapModules}
                extraActions={
                  runnerActiveTab === "terminal" && !runnerCollapsed ? (
                    <>
                      <ActionButton icon={Play} title={running ? "重新运行当前文件" : "运行当前文件"} onClick={runInTerminal} disabled={!activePath || !runnable} />
                      {running && <ActionButton icon={Square} title="终止运行" onClick={() => stopRun("terminal")} />}
                      <ActionButton icon={Trash2} title="清除终端" onClick={() => setConsoleText("")} />
                    </>
                  ) : null
                }
                fullscreen={runFullscreen}
                onToggleFullscreen={(id) => studio.dispatch({ type: "fullscreen", paneId: id })}
                onReset={!isMobileStudio ? (id) => studio.dispatch({ type: "reset", paneId: id }) : undefined}
                collapseDirection={collapseDirForSlot(runnerSlot)}
                collapsed={runnerCollapsed}
                onToggleCollapse={() => studio.dispatch({ type: "collapseSlot", slotId: runnerSlot })}
                className="flex-1"
              />
            )}
          </div>
        )}

        {/* IDE 拥有的功能标签内容投影（随独立标签拖拽动态切换宿主面板） */}
        <StudioTabPortal tabId="cases" hostPane={paneOfTab(studio.layout, "cases")} active={isTabActiveInHost("cases")} className="overflow-hidden">
          <StudioTestCasesView
            filePath={activePath}
            set={sampleSet}
            onChangeCases={(nextCases) => setFileSamples({ ...sampleSet, cases: nextCases })}
            onImportProblem={importProblem}
            onUnbindProblem={() => setFileSamples({ ...sampleSet, problem: null })}
            importing={importing}
            results={cases}
            runningIdx={studioSampleRunning ? sampleRun.index : null}
            onRunOne={(i, list) => {
              studio.dispatch({ type: "activateTabAndReveal", tabId: "result" });
              runOneSample(i, list);
            }}
            onRunAll={triggerStudioSamples}
          />
        </StudioTabPortal>

        <StudioTabPortal tabId="result" hostPane={paneOfTab(studio.layout, "result")} active={isTabActiveInHost("result")} className="overflow-hidden">
          <StudioTestResultsView
            judge={problem?.judge}
            cases={sampleSet.cases}
            results={cases}
            runningIdx={studioSampleRunning ? sampleRun.index : null}
            stage={sampleStage}
            error={sampleError?.path === activePath ? sampleError : null}
            onRunAll={triggerStudioSamples}
            onStop={() => stopRun("samples")}
            onClearResults={() => {
              setResultsMap((prev) => ({ ...prev, [activePath]: [] }));
              if (sampleError?.path === activePath) setSampleError(null);
            }}
          />
        </StudioTabPortal>

        <StudioTabPortal tabId="terminal" hostPane={paneOfTab(studio.layout, "terminal")} active={isTabActiveInHost("terminal")} className="overflow-hidden">
          <TerminalPane
            text={consoleText}
            waitingInput={termRunState === "waiting-input"}
            stdin={stdinText}
            onStdinChange={setStdinText}
            onSendLine={sendLine}
            onSendEof={sendEof}
            consoleRef={consoleRef}
          />
        </StudioTabPortal>

        <StudioTabPortal tabId="problems" hostPane={paneOfTab(studio.layout, "problems")} active={isTabActiveInHost("problems")} className="overflow-hidden">
          <ProblemsList diags={diags} filePath={activePath} lang={lang} status={checkState} />
        </StudioTabPortal>

        <StudioTabPortal tabId="settings" hostPane={paneOfTab(studio.layout, "settings")} active={isTabActiveInHost("settings")} className="overflow-hidden">
          {renderModule("settings")}
        </StudioTabPortal>

        {quickOpen && (
          <QuickOpen files={files} recent={recent} onPick={openFile} onCreate={createFile} onClose={() => setQuickOpen(false)} />
        )}
        <ShortcutsHelp
          open={helpOpen}
          onClose={() => setHelpOpen(false)}
          platform={detectPlatform()}
          enabled={cp?.keymap !== false}
        />
      </div>
    );
  }

  return (
    <div className={embedded ? "h-full min-h-0 w-full" : "ide-fullbleed"}>
      <div ref={ideRef} className={shellCls} style={shellStyle}>
        {!privateContest && panelProblem?.platform !== 'private' && (!boundKey || panelProblem) && <ChatPanel open={chatOpen} problem={panelProblem} onClose={() => setChatOpen(false)} />}
        <div ref={wb.rootRef} className="relative flex min-h-0 flex-1">
          {Sidebar({ side: "left" })}

          {/* 编辑器 + 终端（VS Code 式） */}
          <div ref={wb.bodyRef} className="flex min-w-0 flex-1 flex-col" style={{ background: "var(--vsc-editor)" }}>
            <div className="flex min-h-0 flex-1 flex-col">
              <EditorPane
                problemKey={privateContest ? `private:${privateContest}` : boundKey}
                openPaths={openPaths}
                files={files}
                activePath={activePath}
                pinnedPath={pinnedPath}
                onSelectTab={setActivePath}
                onCloseTab={closeTab}
                onCloseMany={closeTabs}
                onTogglePin={togglePin}
                tabsPanelOpen={
                  (L.assign.tabs === "left" && L.leftOpen && L.leftTab === "tabs") ||
                  (L.assign.tabs === "right" && L.rightOpen && L.rightTab === "tabs")
                }
                onToggleTabsPanel={() => wb.toggleModule("tabs")}
                wordWrap={cp.wordWrap !== false}
                onToggleWordWrap={() => patchCp({ wordWrap: cp.wordWrap === false })}
                fontSize={cp.editorFontSize ?? 13}
                code={code}
                lang={lang}
                onChange={handleEditorChange}
                readOnly={lockedPaths.has(activePath)}
                onSave={saveNow}
                theme={cp.editorTheme}
                diagnostics={diags}
                languageService={languageService}
                analysisMode={analysisMode}
                monitorLag={monitorLag}
                getCppContext={() => ({ complete, path: activePath, std: cp.cppStd, auto: cp.autoCheck })}
                getAi={() => loadAiSettings()}
                onAiStatus={setAiStatus}
                onCursor={setCursor}
                isDirty={dirty}
                running={running}
                onRun={() => {
                  wb.showTerm("terminal");
                  runInTerminal();
                }}
                onStop={() => stopRun("terminal")}
                onNewFile={() => wb.showModule("files")}
                onClose={embedded ? onClose : undefined}
                showRun={L.showRun && runnable}
                onShowSamples={() => wb.showModule("samples")}
                samplesPanelOpen={
                  L.assign.samples === "left"
                    ? L.leftOpen && L.leftTab === "samples"
                    : L.rightOpen && L.rightTab === "samples"
                }
                fullscreen={fullscreen}
                pageFullscreen={pseudoFs}
                onToggleFullscreen={toggleFullscreen}
                onTogglePageFullscreen={togglePageFullscreen}
              />
            </div>

            {L.termOpen && (
              <section
                aria-label="终端面板"
                className="relative flex min-h-0 flex-col border-t"
                style={{ background: "var(--vsc-panel)", borderColor: "var(--vsc-border)", flex: `0 0 ${wb.isMobile ? Math.min(L.termH, 240) : L.termH}px` }}
              >
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="调整终端高度"
                  className="vsc-sash inset-x-0 -top-[3px] h-1 cursor-row-resize"
                  data-active={wb.dragging === "term"}
                  onPointerDown={wb.startDrag("term")}
                  onDoubleClick={() => wb.patch({ termH: LAYOUT_DEFAULTS.termH })}
                />
                <PanelHeader
                  tabs={[
                    { id: "terminal", label: "终端" },
                    { id: "problems", label: "问题", badge: diags.length || null },
                    ...(ciSlot ? [{ id: "ci", label: "CI 日志", badge: ciCount || null }] : []),
                  ]}
                  active={termTab}
                  onTab={(t) => wb.patch({ termTab: t })}
                  actions={termActions}
                  onClose={() => wb.patch({ termOpen: false })}
                />
                <div className="min-h-0 flex-1">
                  {termTab === "terminal" && (
                    <TerminalPane
                      text={consoleText}
                      waitingInput={termRunState === "waiting-input"}
                      stdin={stdinText}
                      onStdinChange={setStdinText}
                      onSendLine={sendLine}
                      onSendEof={sendEof}
                      consoleRef={consoleRef}
                    />
                  )}
                  {termTab === "problems" && <ProblemsList diags={diags} filePath={activePath} lang={lang} status={checkState} />}
                  {termTab === "ci" && ciSlot}
                </div>
              </section>
            )}
          </div>

          {Sidebar({ side: "right" })}

          {wb.isMobile && (L.leftOpen || L.rightOpen) && (
            <button
              type="button"
              aria-label="关闭侧栏"
              className="absolute inset-0 z-30 bg-black/30"
              onClick={() => wb.patch({ leftOpen: false, rightOpen: false })}
            />
          )}
        </div>

        <StatusBar
          running={running}
          left={
            <>
              {leftMods.length > 0 && (
                <StatusItem title="切换左侧栏 (⌘B)" onClick={() => wb.patch((p) => ({ leftOpen: !p.leftOpen }))}>
                  <PanelLeft className="size-3.5" strokeWidth={1.5} />
                </StatusItem>
              )}
              <StatusItem title="切换终端 (⌘J)" onClick={() => wb.patch((p) => ({ termOpen: !p.termOpen }))}>
                <PanelBottom className="size-3.5" strokeWidth={1.5} />
              </StatusItem>
              <StatusItem title={`错误: ${errCount}, 警告: ${warnCount}`} onClick={() => wb.showTerm("problems", true)}>
                <CircleX className="size-3.5" strokeWidth={1.5} /> {errCount}
                <TriangleAlert className="ml-1 size-3.5" strokeWidth={1.5} /> {warnCount}
              </StatusItem>
              {sampleSet.cases.length > 0 && (
                <StatusItem title="样例结果（点击打开样例）" onClick={() => wb.showModule("samples")}>
                  <FlaskConical className="size-3.5" strokeWidth={1.5} />
                  {cases.length ? `${passCount}/${sampleSet.cases.length}` : `${sampleSet.cases.length} 个样例`}
                </StatusItem>
              )}
              {running && (
                <StatusItem title="运行中">
                  <LoaderCircle className="size-3.5 animate-spin" strokeWidth={1.5} />
                  <span className="max-w-60 truncate">{termRunState === "waiting-input" ? "等待输入…" : termStage || "运行中…"}</span>
                </StatusItem>
              )}
            </>
          }
          right={
            <>
              {activePath && (
                <>
                  {aiStatus === "thinking" && (
                    <StatusItem title="AI 补全中">
                      <LoaderCircle className="size-3.5 animate-spin" strokeWidth={1.5} /> AI
                    </StatusItem>
                  )}
                  {aiStatus && typeof aiStatus === "object" && aiStatus.error && (
                    <StatusItem
                      title={String(aiStatus.error)}
                      onClick={() => wb.showModule("settings")}
                      className="text-[color:var(--vsc-error)]"
                    >
                      <Sparkles className="size-3.5" strokeWidth={1.5} />{" "}
                      {aiStatus.timeout || /超时/.test(String(aiStatus.error)) ? "AI 超时" : "AI 出错"}
                    </StatusItem>
                  )}
                  {cp.statusShowCharStats && (
                    <>
                      <StatusItem title="光标位置与字符统计" onClick={() => window.__ysMonaco?.editor?.focus()}>
                        行 {cursor.line}，列 {cursor.col}
                        {cursor.sel ? `（已选择 ${cursor.sel}）` : ""}
                        {` · ${code.length} 字符`}
                      </StatusItem>
                      <StatusItem title="缩进" className="hidden lg:flex">空格: 4</StatusItem>
                    </>
                  )}
                  {cp.statusShowEncoding && (
                    <StatusItem title="编码">UTF-8</StatusItem>
                  )}
                  {cp.statusShowLangVersion && (
                    <>
                      <StatusItem title="语言模式">
                        <Braces className="size-3.5" strokeWidth={1.5} /> {langLabel}
                      </StatusItem>
                      {runnable && (
                        <StatusItem title="编译器 / 运行时（在 IDE 设置中切换）" onClick={() => wb.showModule("settings")}>
                          {stdLabel}
                        </StatusItem>
                      )}
                    </>
                  )}
                  <StatusItem title={ai?.enabled ? "AI 补全已开启" : "AI 补全未开启"} onClick={() => wb.showModule("settings")} className="hidden sm:flex">
                    <Sparkles className="size-3.5" strokeWidth={1.5} style={{ opacity: ai?.enabled ? 1 : 0.45 }} />
                  </StatusItem>
                </>
              )}
              {rightMods.length > 0 && (
                <StatusItem title="切换右侧栏 (⌥⌘B)" onClick={() => wb.patch((p) => ({ rightOpen: !p.rightOpen }))}>
                  <PanelRight className="size-3.5" strokeWidth={1.5} />
                </StatusItem>
              )}
            </>
          }
        />

        {quickOpen && (
          <QuickOpen files={files} recent={recent} onPick={openFile} onCreate={createFile} onClose={() => setQuickOpen(false)} />
        )}
        <ShortcutsHelp
          open={helpOpen}
          onClose={() => setHelpOpen(false)}
          platform={detectPlatform()}
          enabled={cp?.keymap !== false}
        />
      </div>
    </div>
  );
}
