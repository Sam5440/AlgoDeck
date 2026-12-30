'use client';

/**
 * 题目页 LeetCode 风格 Studio 工作台外壳（默认 UI）。
 *
 * - 单行 48px 高密顶栏：
 *     左侧：AC 题单抽屉 + 上一题/下一题/随机 +（模拟赛计时/私有化分享）
 *     居中：LeetCode 风格核心动作胶囊 [ 检查 | 运行 | 提交 | 笔记 | AI ]
 *     右侧：[ 工作台 | 经典 ] 布局切换 + 布局预设 + 主题切换 + 设置 + 全站导航
 * - 5×3 CSS Grid 可互换 4 槽位画布（6px 槽 + 12px/6px 等距内缩圆角，零组件卸载）：
 *     4 个模块（problem / editor / runner / ai）支持拖拽交换槽位；
 *     所有功能标签页（含独立的 DeepSeek / 站内 AI 标签）支持同栏重排与跨模块拖拽；
 *     宽屏不足时标签页自动双行折行，不溢出裁剪；
 *     点击运行/提交自动切回代码文件标签；点击提交检测浏览器扩展，未安装/过旧时弹窗并 Toast 提示。
 */

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Code2,
  Copy,
  ExternalLink,
  FileEdit,
  FileText,
  History,
  Home,
  LayoutGrid,
  LoaderCircle,
  Lock,
  MoreHorizontal,
  Play,
  Puzzle,
  RotateCcw,
  ScrollText,
  Shuffle,
  Sparkles,
  Square,
  SquareTerminal,
  Terminal,
  Timer,
  Trophy,
  X,
} from 'lucide-react';

import { DifficultyBadge, PlatformBadge, TranslatedBadge } from '@/components/Badges';
import CopyProblemButton from '@/components/CopyProblemButton';
import JudgeBadge from '@/components/JudgeBadge';
import { JudgeMeta } from '@/components/compiler/SampleChecker';
import ExtensionActions from '@/components/origin/ExtensionActions';
import OriginPanel from '@/components/origin/OriginPanel';
import ProblemMetaCard from '@/components/ProblemMetaCard';
import ProblemStatementViewer from '@/components/ProblemStatementViewer';
import SamplesSection from '@/components/SamplesSection';
import {
  channelLabel,
  LayoutToggleGroup,
  SettingsGearButton,
  ThemeToggleButton,
  useProblemLang,
  useSettings,
} from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useExtensionReady } from '@/components/useExtensionReady';
import { chatClient } from '@/lib/chat-worker-client';
import { baseChatScope } from '@/lib/chat-store';
import { getCurrentCode } from '@/lib/editor-bridge';
import {
  LATEST_EXTENSION_VERSION,
} from '@/lib/origin-bridge.mjs';
import { resolveOriginUrls } from '@/lib/origin-platforms.mjs';
import {
  normalizeUiLayout,
  paneOfTab,
  resolvePaneActiveTab,
  slotOfModule,
  STUDIO_MODULE_LABELS,
  STUDIO_PRESETS,
  studioGridTemplate,
  studioSlotGridStyle,
  tabsInPane,
} from '@/lib/studio-layout.mjs';
import { tagZh } from '@/lib/tags';
import {
  buildDefaultContestKey,
  buildDefaultProblemKey,
} from '@/lib/contest-timer.mjs';
import { toast } from '@/lib/toast';
import DefaultContestTimer from './StudioContestTimer';
import { StudioProvider, useStudio } from './StudioContext';
import {
  STUDIO_TAB_META,
  StudioTabPortal,
  useStudioDragPreview,
} from './StudioDrag';
import StudioPane from './StudioPane';

const ChatPanel = dynamic(() => import('@/components/chat/ChatPanel'), {
  ssr: false,
  loading: () => (
    <div className="text-muted-foreground grid h-full place-items-center text-xs">正在载入 AI 助手…</div>
  ),
});

const SITE_LINKS = [
  { href: '/', label: '首页仪表盘', icon: Home },
  { href: '/problems', label: '全部题库', icon: FileText },
  { href: '/contests', label: '比赛列表', icon: Trophy },
  { href: '/simulator', label: '模拟赛', icon: Timer },
  { href: '/calendar', label: '比赛日历', icon: CalendarDays },
  { href: '/ide', label: '独立 IDE', icon: SquareTerminal },
  { href: '/history', label: '浏览历史', icon: History },
  { href: '/ci', label: '抓取日志', icon: ScrollText },
  { href: '/guide', label: '使用教程', icon: BookOpen },
];

export function dispatchStudioCmd(detail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('ac-studio-cmd', { detail }));
}

function problemHref(platform, p) {
  return p.href || `/problems/${p.platform || platform}/${encodeURIComponent(p.id)}`;
}

const sameProblem = (a, b) =>
  a && b && (a.navKey != null && b.navKey != null ? a.navKey === b.navKey : a.id === b.id);

const MODULE_ICON = {
  problem: BookOpen,
  editor: Code2,
  runner: Terminal,
  ai: Sparkles,
};

/** 题面内嵌语言切换条（替代经典模式左下角浮标，复用全局 settings.lang）。 */
function StudioLangBar({ platform, offlineOnly }) {
  const { setLang, settings, openSettings, aiReady } = useSettings();
  const lang = useProblemLang(platform);
  const channels = (settings.sidebarChannels || []).filter((id) =>
    ['deepl', 'youdao', 'caiyun', 'iflyrec', 'ai', 'ai_custom'].includes(id),
  );
  const pickChannel = (id) => {
    if (id === 'ai_custom' && !aiReady) {
      openSettings('ai');
      return;
    }
    setLang({ mode: 'zh', channel: id });
  };

  return (
    <div className="bg-muted/70 border-border/70 mt-3 flex flex-wrap items-center gap-1 rounded-[8px] border p-1">
      {[
        { id: 'both', label: '对照' },
        { id: 'zh', label: '中文' },
        { id: 'en', label: platform === 'nowcoder' ? '原文' : '英文' },
      ].map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => setLang((prev) => ({ mode: m.id, channel: prev.channel }))}
          aria-pressed={lang.mode === m.id}
          className={`h-6 rounded-[6px] px-2 text-[11px] font-medium transition-colors ${
            lang.mode === m.id
              ? 'bg-card dark:bg-accent text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {m.label}
        </button>
      ))}
      {!offlineOnly && channels.length > 0 && (
        <select
          value={lang.channel}
          onChange={(e) => pickChannel(e.target.value)}
          aria-label="翻译渠道"
          className="border-border bg-card text-foreground ml-1 h-6 rounded-[6px] border px-1.5 text-[11px] outline-none"
        >
          {channels.map((id) => (
            <option key={id} value={id}>
              {channelLabel(id)}
            </option>
          ))}
        </select>
      )}
      {offlineOnly && (
        <span className="text-muted-foreground ml-auto px-1.5 text-[11px]">离线解密 · 零网络外泄</span>
      )}
    </div>
  );
}

/** 拖拽中的全局跟随幽灵胶囊。 */
function StudioDragGhost() {
  const drag = useStudioDragPreview();
  if (!drag) return null;
  const text =
    drag.kind === 'pane'
      ? drag.targetPane
        ? `交换：${STUDIO_MODULE_LABELS[drag.sourcePane] || drag.sourcePane} ↔ ${STUDIO_MODULE_LABELS[drag.targetPane] || drag.targetPane}`
        : `拖动模块：${STUDIO_MODULE_LABELS[drag.sourcePane] || drag.sourcePane}`
      : drag.targetPane
        ? `移至「${STUDIO_MODULE_LABELS[drag.targetPane] || drag.targetPane}」：${STUDIO_TAB_META[drag.tabId]?.label || drag.tabId}`
        : `拖动标签：${STUDIO_TAB_META[drag.tabId]?.label || drag.tabId}`;

  return (
    <div
      aria-hidden="true"
      className="bg-foreground text-background pointer-events-none fixed z-[220] -translate-x-1/2 -translate-y-[150%] rounded-[8px] px-3 py-1.5 text-xs font-semibold shadow-xl"
      style={{ left: drag.x, top: drag.y }}
    >
      {text}
    </div>
  );
}

/** 点击顶部「提交」时检测到未安装或旧版扩展的引导弹窗。 */
function SubmitExtensionModal({ open, status, ext, originProps, onClose }) {
  if (!open || !originProps) return null;
  const outdated = status === 'outdated';
  const urls = resolveOriginUrls(originProps.platform, originProps.problemId, {
    url: originProps.url,
    contestId: originProps.contestId,
    index: originProps.index,
  });

  const handleCopyAndOpen = async () => {
    const code = getCurrentCode(`${originProps.platform}:${originProps.problemId}`, { requireMatch: true });
    if (code && code.trim()) {
      try {
        await navigator.clipboard.writeText(code);
        toast.success('已复制当前代码，正在打开原站提交页');
      } catch {
        toast.info('正在打开原站提交页');
      }
    }
    window.open(urls.submitUrl || urls.statementUrl, '_blank', 'noopener,noreferrer');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[130] grid place-items-center bg-black/40 p-4 backdrop-blur-[1px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={outdated ? '请更新浏览器扩展' : '请先安装浏览器扩展'}
        data-submit-ext-prompt="true"
        className="bg-card text-card-foreground border-border w-full max-w-md rounded-[12px] border p-5 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300">
            {outdated ? <AlertTriangle className="size-5" /> : <Puzzle className="size-5" />}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-base font-semibold">
              {outdated ? '浏览器扩展版本过旧' : '未检测到「原站联动」浏览器扩展'}
            </h2>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {outdated
                ? `当前已安装扩展版本 ${ext?.version ? `v${ext.version}` : '较旧'}，一键提交需要 v${LATEST_EXTENSION_VERSION} 及以上。更新扩展后刷新本页即可提交。`
                : `站内一键提交到 ${urls.label} 需要先安装并启用「AlgoDeck · 原站内嵌与一键提交」浏览器扩展。你也可以直接复制代码前往原站提交。`}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭提示" className="studio-act-btn -mt-1 -mr-1">
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-4">
          <ExtensionActions />
        </div>

        <div className="border-border mt-4 flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          <Button type="button" size="sm" variant="secondary" onClick={handleCopyAndOpen}>
            <Copy className="size-3.5" />
            复制代码去原站提交
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            知道了
          </Button>
        </div>
      </section>
    </div>
  );
}

/**
 * 单行 48px 工作台顶栏：
 *   左侧：AC 题单抽屉 + 上一题 / 下一题 / 随机 + 比赛/计时器
 *   居中：LeetCode 风格核心动作胶囊 [ 检查 | 运行 | 提交 | 笔记 | AI ]
 *   右侧：[ 工作台 | 经典 ] + 布局预设 + 主题切换 + 设置 + 更多页面
 */
function StudioTopbar({
  platform,
  contestHref,
  contestTitle,
  contestBackLabel,
  notesEnabled,
  problemsList,
  current,
  topExtra,
  timerNode,
  hasAi,
  hasOrigin,
  chatScope,
  onOpenDrawer,
  onTriggerSubmit,
}) {
  const router = useRouter();
  const {
    availableList,
    breakpoint,
    applyPreset,
    aiDrawerOpen,
    setAiDrawerOpen,
    layout,
    toggleSlotCollapse,
    mobileTab,
    setMobileTab,
    activateTabAndReveal,
  } = useStudio();

  const [presetOpen, setPresetOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [runStatus, setRunStatus] = useState({ running: false, diagCount: 0 });
  const [aiActivity, setAiActivity] = useState({ running: false, unread: false });
  const presetRef = useRef(null);
  const moreRef = useRef(null);

  useEffect(() => {
    const onStatus = (e) => {
      if (e?.detail) setRunStatus((prev) => ({ ...prev, ...e.detail }));
    };
    window.addEventListener('ac-studio-status', onStatus);
    return () => window.removeEventListener('ac-studio-status', onStatus);
  }, []);

  useEffect(() => {
    if (!hasAi || !chatScope) return undefined;
    return chatClient.subscribeActivity((payload) => {
      const runningScopes = Array.isArray(payload?.runningScopes) ? payload.runningScopes : [];
      const unreadScopes = Array.isArray(payload?.unreadScopes) ? payload.unreadScopes : [];
      const sameScope = (scope) => baseChatScope(scope) === chatScope;
      const running = runningScopes.some(sameScope);
      setAiActivity({
        running,
        unread: !running && unreadScopes.some(sameScope),
      });
    });
  }, [hasAi, chatScope]);

  useEffect(() => {
    if (!presetOpen && !moreOpen) return undefined;
    const onDown = (e) => {
      if (presetOpen && !presetRef.current?.contains(e.target)) setPresetOpen(false);
      if (moreOpen && !moreRef.current?.contains(e.target)) setMoreOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setPresetOpen(false);
        setMoreOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [presetOpen, moreOpen]);

  const idx = problemsList.findIndex((p) => sameProblem(p, current));
  const prev = idx > 0 ? problemsList[idx - 1] : null;
  const next = idx >= 0 && idx < problemsList.length - 1 ? problemsList[idx + 1] : null;

  const pickRandom = () => {
    if (problemsList.length <= 1) return;
    const candidates = problemsList.filter((_, i) => i !== idx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (chosen) router.push(problemHref(platform, chosen));
  };

  const hasAiTab = (availableList || []).includes('ai');
  const activeAiPane = hasAiTab ? paneOfTab(layout, 'ai') : null;
  const activeAiSlot = activeAiPane ? slotOfModule(layout, activeAiPane) : null;
  const aiTabSelected =
    Boolean(activeAiPane) &&
    tabsInPane(layout, activeAiPane, availableList).includes('ai') &&
    resolvePaneActiveTab(layout, activeAiPane, availableList) === 'ai';
  const aiActive = Boolean(aiTabSelected) && (
    breakpoint === 'mobile'
      ? mobileTab === activeAiPane
      : breakpoint === 'tablet' && activeAiSlot === 'right'
        ? aiDrawerOpen
        : !layout.collapsedSlots?.[activeAiSlot]
  );

  const toggleAi = () => {
    if (!hasAi) return;
    if (!aiActive) {
      activateTabAndReveal('ai');
      return;
    }
    if (breakpoint === 'mobile') {
      setMobileTab(activeAiPane);
    } else if (breakpoint === 'tablet' && activeAiSlot === 'right') {
      setAiDrawerOpen((v) => !v);
    } else {
      toggleSlotCollapse(activeAiSlot);
    }
  };

  const isMobile = breakpoint === 'mobile';
  const drawerPane = layout.slots.right;
  const showDrawerAction = breakpoint === 'tablet' && drawerPane !== activeAiPane && (hasAi || drawerPane !== 'ai');

  return (
    <header
      role="banner"
      data-studio-topbar="true"
      className="bg-background border-border/60 sticky top-0 z-40 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b px-2.5 py-1.5 md:flex-nowrap md:py-0"
    >
      {/* 左侧：AC 题单抽屉 + 切题箭头 + 随机 + 模拟赛计时/私有化分享 */}
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          onClick={onOpenDrawer}
          data-studio-drawer-btn="true"
          title="打开导航菜单（本场比赛题目与全站导航）"
          className="hover:bg-accent inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] pr-2 pl-1 text-[13px] font-semibold transition-colors"
        >
          <span className="bg-foreground text-background grid size-6 shrink-0 place-items-center rounded-[6px] text-[11px] font-extrabold tracking-tight">
            AD
          </span>
          <span className="hidden sm:inline">导航菜单</span>
        </button>

        {problemsList.length > 1 && (
          <>
            <span className="bg-border mx-0.5 hidden h-4 w-px sm:inline-block" aria-hidden />
            {prev ? (
              <Link
                href={problemHref(platform, prev)}
                prefetch={false}
                title={`上一题：${prev.index}. ${prev.titleZh || prev.title}`}
                aria-label="上一题"
                className="studio-act-btn size-7"
              >
                <ChevronLeft className="size-4" />
              </Link>
            ) : (
              <span className="studio-act-btn size-7 opacity-30">
                <ChevronLeft className="size-4" />
              </span>
            )}
            {next ? (
              <Link
                href={problemHref(platform, next)}
                prefetch={false}
                title={`下一题：${next.index}. ${next.titleZh || next.title}`}
                aria-label="下一题"
                className="studio-act-btn size-7"
              >
                <ChevronRight className="size-4" />
              </Link>
            ) : (
              <span className="studio-act-btn size-7 opacity-30">
                <ChevronRight className="size-4" />
              </span>
            )}
            <button
              type="button"
              onClick={pickRandom}
              title="随机切换本场一题"
              aria-label="随机一题"
              className="studio-act-btn hidden size-7 sm:grid"
            >
              <Shuffle className="size-3.5" />
            </button>
          </>
        )}

        {contestTitle ? (
          <Link
            href={contestHref || '/contests'}
            prefetch={false}
            title={contestTitle}
            className="text-muted-foreground hover:text-foreground ml-1 inline-flex min-w-0 max-w-[7rem] items-center gap-0.5 rounded-[6px] px-1.5 py-1 text-xs font-medium transition-colors sm:px-2.5 xl:max-w-[11rem]"
          >
            <ChevronLeft className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{contestBackLabel || contestTitle}</span>
          </Link>
        ) : null}
        {topExtra ? (
          <div className="ml-1 hidden min-w-0 items-center lg:flex">{topExtra}</div>
        ) : null}
      </div>

      {/* 居中：双行轻量计时器（仅置于「检查」按钮旁） + 核心动作胶囊群 [ 检查 | 运行 | 提交 | 笔记 | AI ] */}
      <div
        data-studio-center-actions="true"
        className={`flex shrink-0 items-center justify-center gap-1.5 ${isMobile ? 'order-3 w-full' : ''}`}
      >
        {timerNode}
        <div
          className={`bg-card border-border inline-flex items-center gap-0.5 rounded-[8px] border p-[3px] shadow-xs ${
            isMobile ? 'min-w-0 flex-1 justify-around' : ''
          }`}
        >
          <button
            type="button"
            data-studio-action="check"
            onClick={() => {
              activateTabAndReveal('problems');
              dispatchStudioCmd({ type: 'check' });
            }}
            title="运行语法检查并查看诊断（行内 Error Lens 实时标红/标黄）"
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-semibold transition-colors sm:px-2.5"
          >
            <CheckCircle2 className="size-3.5" />
            <span className="hidden lg:inline">检查</span>
            {runStatus.diagCount > 0 && (
              <span className="rounded-full bg-amber-500/15 px-1 text-[10px] text-amber-600 dark:text-amber-300">
                {runStatus.diagCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-studio-action="run"
            onClick={() => {
              if (runStatus.running) {
                dispatchStudioCmd({ type: 'stop-samples' });
              } else {
                activateTabAndReveal('result');
                dispatchStudioCmd({ type: 'run-samples' });
              }
            }}
            title={runStatus.running ? '停止样例运行' : '切回代码标签并运行全部测试用例（⌘Enter）'}
            className={`inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-xs font-semibold transition-colors sm:px-2.5 ${
              runStatus.running
                ? 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300'
                : 'text-foreground hover:bg-muted'
            }`}
          >
            {runStatus.running ? (
              <>
                <Square className="size-3 fill-current" />
                <span>运行中…</span>
              </>
            ) : (
              <>
                <Play className="size-3 fill-current" />
                <span>运行</span>
              </>
            )}
          </button>

          {hasOrigin && (
            <button
              type="button"
              data-studio-action="submit"
              onClick={onTriggerSubmit}
              title="切回代码标签并切换至原站提交面板（自动检测扩展）"
              className="inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-emerald-500/12 px-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 sm:px-2.5 dark:text-emerald-300"
            >
              <CloudUpload className="size-3.5" />
              <span>提交</span>
            </button>
          )}

          {notesEnabled && (
            <button
              type="button"
              data-studio-action="notes"
              onClick={() => dispatchStudioCmd({ type: 'open-notes' })}
              title="打开本题 Markdown 笔记（.md）"
              aria-label="打开本题笔记"
              className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-7 items-center gap-1 rounded-[6px] px-1.5 text-xs font-semibold transition-colors sm:px-2"
            >
              <FileEdit className="size-3.5" />
            </button>
          )}

          {hasAi && (
            <button
              type="button"
              data-studio-action="ai"
              data-studio-ai-toggle="true"
              aria-pressed={aiActive}
              onClick={toggleAi}
              title="展开/收起 AI 助手面板"
              className={`relative inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-semibold transition-colors sm:px-2.5 ${
                aiActive
                  ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                  : 'text-violet-600 hover:bg-violet-500/10 dark:text-violet-400'
              }`}
            >
              {aiActivity.running ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <Sparkles className="size-3.5" />
              )}
              <span className="hidden sm:inline">AI</span>
              {aiActivity.unread && (
                <span className="absolute top-1 right-1 size-1.5 rounded-full bg-emerald-500" aria-hidden />
              )}
            </button>
          )}
        </div>
      </div>

      {/* 右侧：双布局切换 + 布局预设 + 主题切换 + 设置 + 更多站点导航 */}
      <div className="flex shrink-0 items-center gap-1.5">
        <LayoutToggleGroup compact={breakpoint !== 'desktop'} />

        {!isMobile && (
          <div ref={presetRef} className="relative">
            <button
              type="button"
              onClick={() => setPresetOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={presetOpen}
              data-studio-presets-btn="true"
              title="工作台布局预设与全部复位"
              aria-label="布局预设"
              className="text-muted-foreground hover:text-foreground bg-card border-border inline-flex size-8 items-center justify-center rounded-md border transition-colors"
            >
              <LayoutGrid className="size-4" />
            </button>
            {presetOpen && (
              <div
                role="menu"
                className="bg-popover text-popover-foreground border-border absolute top-9 right-0 z-50 w-56 rounded-[10px] border p-1.5 shadow-lg"
              >
                {showDrawerAction && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleSlotCollapse('right', aiDrawerOpen);
                      setPresetOpen(false);
                    }}
                    className="hover:bg-accent flex w-full items-center rounded-[6px] px-2.5 py-1.5 text-left text-xs"
                  >
                    {aiDrawerOpen ? '收起' : '展开'}右侧{STUDIO_MODULE_LABELS[drawerPane]}
                  </button>
                )}
                {Object.values(STUDIO_PRESETS).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      applyPreset(preset.id);
                      setPresetOpen(false);
                    }}
                    className="hover:bg-accent flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-xs"
                  >
                    <span>{preset.label}</span>
                    <span className="text-muted-foreground font-mono text-[10px]">{preset.ratio}</span>
                  </button>
                ))}
                <div className="bg-border my-1 h-px" />
                <button
                  type="button"
                  role="menuitem"
                  data-studio-reset-all="true"
                  onClick={() => {
                    applyPreset('reset');
                    setPresetOpen(false);
                  }}
                  className="text-primary hover:bg-accent flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-xs font-medium"
                >
                  <span>重置全部模块位置与尺寸</span>
                  <RotateCcw className="size-3" />
                </button>
              </div>
            )}
          </div>
        )}

        <ThemeToggleButton />
        <SettingsGearButton />

        <div ref={moreRef} className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            title="更多页面"
            aria-label="更多页面"
            className="text-muted-foreground hover:text-foreground bg-card border-border inline-flex size-8 items-center justify-center rounded-md border transition-colors"
          >
            <MoreHorizontal className="size-4" />
          </button>
          {moreOpen && (
            <div
              role="menu"
              className="bg-popover text-popover-foreground border-border absolute top-9 right-0 z-50 w-52 rounded-[10px] border p-1.5 shadow-lg"
            >
              {SITE_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    role="menuitem"
                    onClick={() => setMoreOpen(false)}
                    className="hover:bg-accent flex items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-xs transition-colors"
                  >
                    <Icon className="text-muted-foreground size-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/** 左侧滑出导航菜单 & 全站快捷抽屉（点击左上角 AC 导航菜单按钮打开）。 */
function StudioProblemDrawer({ open, onClose, platform, contestTitle, contestHref, problemsList, current }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[110] bg-black/35 backdrop-blur-[1px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-label="比赛题单与全站导航菜单"
        className="bg-card border-border fixed inset-y-0 left-0 flex w-[min(360px,90vw)] flex-col border-r shadow-2xl"
      >
        <header className="border-border flex h-12 shrink-0 items-center justify-between border-b px-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{contestTitle || 'AlgoDeck导航'}</div>
            {problemsList.length > 1 && (
              <div className="text-muted-foreground text-[11px]">共 {problemsList.length} 道题目</div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="关闭导航菜单抽屉" className="studio-act-btn">
            <X className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {problemsList.length > 1 && (
            <div className="mb-3 space-y-1">
              <div className="text-muted-foreground flex items-center justify-between px-2 py-1 text-[11px] font-semibold">
                <span>本场比赛题目</span>
                {contestHref && (
                  <Link href={contestHref} prefetch={false} onClick={onClose} className="text-primary hover:underline">
                    比赛详情 ↗
                  </Link>
                )}
              </div>
              {problemsList.map((p) => {
                const active = sameProblem(p, current);
                return (
                  <Link
                    key={p.navKey ?? p.id}
                    href={problemHref(platform, p)}
                    prefetch={false}
                    onClick={onClose}
                    className={`hover:bg-accent/70 flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 transition-colors ${
                      active ? 'bg-primary/12' : ''
                    }`}
                  >
                    <span
                      className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-[6px] px-1 font-mono text-xs font-bold ${
                        active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {p.index}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium">
                      {p.titleZh || p.title}
                    </span>
                    <DifficultyBadge difficulty={p.difficulty} platform={p.platform || platform} />
                  </Link>
                );
              })}
            </div>
          )}

          <div className="border-border border-t pt-2">
            <div className="text-muted-foreground px-2 py-1 text-[11px] font-semibold">全站页面</div>
            <div className="grid grid-cols-2 gap-1">
              {SITE_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={onClose}
                    className="hover:bg-accent flex items-center gap-2 rounded-[6px] px-2.5 py-2 text-xs transition-colors"
                  >
                    <Icon className="text-muted-foreground size-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

function StudioInner({
  platform,
  problem,
  current,
  contestId = null,
  contestHref,
  contestTitle,
  contestBackLabel = null,
  notesEnabled = true,
  problemsList = [],
  segments = [],
  originProps = null,
  chatProblem = null,
  issueHref = null,
  metaStartTime = null,
  offlineOnly = false,
  topExtra = null,
  timerSlot = null,
  headerBadges = null,
  displayTitle = null,
  displaySubtitle = null,
  problemError = null,
  loadingProblem = false,
  copyrightNote = null,
  trackers = null,
}) {
  const {
    layout,
    breakpoint,
    hasAi,
    fullscreenPane,
    mobileTab,
    setMobileTab,
    aiDrawerOpen,
    setAiDrawerOpen,
    dragging,
    hud,
    workspaceRef,
    availableList,
    tabBadges,
    setShellTabs,
    setShellBadges,
    toggleFullscreen,
    resetPane,
    toggleSlotCollapse,
    swapModules,
    moveTab,
    activateTab,
    activateTabAndReveal,
    startDragCol,
    nudgeCol,
  } = useStudio();

  const ext = useExtensionReady();
  const [poppedChat, setPoppedChat] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [submitPromptOpen, setSubmitPromptOpen] = useState(false);
  const pendingSubmitCheckRef = useRef(null);
  const poppedRestoreRef = useRef(null);

  const isMobile = breakpoint === 'mobile';
  const isTablet = breakpoint === 'tablet';

  // 注册主壳提供的功能标签（私有化隐藏 origin 与 AI 标签；AI 作为统一单标签，内部切换 DeepSeek / 站内 AI）
  const shellTabIds = useMemo(() => {
    const list = ['desc', 'meta'];
    if (originProps) list.push('origin');
    if (problemsList.length > 1) list.push('list');
    if (hasAi) list.push('ai');
    return list;
  }, [originProps, problemsList.length, hasAi]);

  useLayoutEffect(() => {
    setShellTabs(shellTabIds);
  }, [shellTabIds, setShellTabs]);

  useLayoutEffect(() => {
    setShellBadges(problemsList.length > 1 ? { list: { badge: problemsList.length } } : {});
  }, [problemsList.length, setShellBadges]);

  // 扩展检查若正在进行中且用户点击了提交，就绪后自动取消或提示
  useEffect(() => {
    if (!pendingSubmitCheckRef.current) return;
    if (ext.status === 'ready') {
      pendingSubmitCheckRef.current = null;
      setSubmitPromptOpen(false);
    } else if (ext.status === 'missing' || ext.status === 'outdated') {
      pendingSubmitCheckRef.current = null;
      setSubmitPromptOpen(true);
      toast.error(
        ext.status === 'outdated'
          ? `扩展版本过旧（需 v${LATEST_EXTENSION_VERSION}+），请更新后再一键提交`
          : '未检测到「AlgoDeck · 原站联动」浏览器扩展，请先安装后再一键提交',
      );
    }
  }, [ext.status]);

  const handleTopSubmit = useCallback(() => {
    if (!originProps) return;
    // 1. 立即切回代码文件标签 & code 视图，确保读取的是代码文件而不是笔记
    dispatchStudioCmd({ type: 'prepare-submit' });
    // 2. 打开并展开「原站提交」标签所在面板
    activateTabAndReveal('origin');
    // 3. 检测浏览器扩展状态，未安装或过旧时明确提示用户
    if (ext.status === 'missing' || ext.status === 'outdated') {
      setSubmitPromptOpen(true);
      toast.error(
        ext.status === 'outdated'
          ? `扩展版本过旧（需 v${LATEST_EXTENSION_VERSION}+），请更新后再一键提交`
          : '未检测到「AlgoDeck · 原站联动」浏览器扩展，请先安装后再一键提交',
      );
    } else if (ext.status === 'checking') {
      pendingSubmitCheckRef.current = true;
      toast.info('正在检测浏览器扩展连接状态…');
    }
  }, [originProps, ext.status, activateTabAndReveal]);

  const grid = useMemo(
    () => studioGridTemplate(layout, breakpoint, { hasAi }),
    [layout, breakpoint, hasAi],
  );

  const problemSlot = slotOfModule(layout, 'problem');
  const aiSlot = slotOfModule(layout, 'ai');
  const problemCollapsed = !isMobile && Boolean(layout.collapsedSlots?.[problemSlot]);
  const aiCollapsed = !isMobile && Boolean(layout.collapsedSlots?.[aiSlot]);

  const problemTabIds = useMemo(
    () => tabsInPane(layout, 'problem', availableList),
    [layout, availableList],
  );
  const problemActiveTab = useMemo(
    () => resolvePaneActiveTab(layout, 'problem', availableList),
    [layout, availableList],
  );
  const aiTabIds = useMemo(
    () => tabsInPane(layout, 'ai', availableList),
    [layout, availableList],
  );
  const aiActiveTab = useMemo(
    () => resolvePaneActiveTab(layout, 'ai', availableList),
    [layout, availableList],
  );

  const collapseDirForSlot = (slot) => {
    if (isMobile) return null;
    if (slot === 'left') return 'left';
    if (slot === 'right') return 'right';
    return 'down';
  };

  const titleText = displayTitle || problem?.titleZh || problem?.title || current?.title || '';
  const subtitleText =
    displaySubtitle !== null
      ? displaySubtitle
      : problem?.titleZh && problem?.titleZh !== problem?.title
        ? problem.title
        : null;

  const showProblemModule = !isMobile || mobileTab === 'problem';
  const showAiModule = hasAi && (!isMobile || mobileTab === 'ai');

  const renderCollapsedStrip = (moduleId, slotId) => {
    const Icon = MODULE_ICON[moduleId] || BookOpen;
    return (
      <button
        type="button"
        data-studio-uncollapse={slotId === 'left' ? 'left' : slotId === 'right' ? 'ai' : moduleId}
        onClick={() => toggleSlotCollapse(slotId, false)}
        title={`点击展开${STUDIO_MODULE_LABELS[moduleId] || moduleId}`}
        className="studio-collapsed-strip"
        style={studioSlotGridStyle(slotId)}
      >
        <Icon className="text-primary size-4" />
        <span className="studio-v-label">{STUDIO_MODULE_LABELS[moduleId] || moduleId}</span>
      </button>
    );
  };

  // 计算主壳拥有的每个标签当前所在的宿主面板及激活态
  const tabHostOf = (tabId) => {
    const order = layout.tabOrder || {};
    for (const pane of ['problem', 'editor', 'runner', 'ai']) {
      if (Array.isArray(order[pane]) && order[pane].includes(tabId)) return pane;
    }
    return STUDIO_TAB_META[tabId] ? (tabId === 'ai' ? 'ai' : 'problem') : 'problem';
  };

  const isTabActiveInHost = (tabId) => {
    const hostPane = tabHostOf(tabId);
    if (!hasAi && tabId === 'ai') return false;
    if (tabId === 'origin' && !originProps) return false;
    if (tabId === 'list' && problemsList.length <= 1) return false;
    const hostSlot = slotOfModule(layout, hostPane);
    if (!isMobile && layout.collapsedSlots?.[hostSlot]) return false;
    return resolvePaneActiveTab(layout, hostPane, availableList) === tabId;
  };

  const workspaceStyle = isMobile
    ? undefined
    : {
        gridTemplateColumns: grid.gridTemplateColumns,
        gridTemplateRows: grid.gridTemplateRows,
      };

  const aiPopoutButton = (
    <button
      type="button"
      onClick={() => {
        poppedRestoreRef.current = { slot: aiSlot, drawerOpen: aiDrawerOpen };
        setPoppedChat(true);
        if (isTablet && aiSlot === 'right') setAiDrawerOpen(false);
        else toggleSlotCollapse(aiSlot, true);
      }}
      title="弹出为独立可拖拽浮窗（会话不中断）"
      aria-label="弹出 AI 独立浮窗"
      className="studio-act-btn"
    >
      <ExternalLink className="size-3.5" />
    </button>
  );

  const resolvedContestId = contestId ?? problem?.contestId ?? current?.contestId ?? null;
  const resolvedProblemId = problem?.id ?? current?.id ?? null;
  const defaultContestKey = useMemo(
    () =>
      buildDefaultContestKey({
        platform,
        contestId: resolvedContestId,
        problemId: resolvedProblemId,
      }),
    [platform, resolvedContestId, resolvedProblemId],
  );
  const defaultProblemKey = useMemo(
    () =>
      buildDefaultProblemKey({
        platform,
        contestId: resolvedContestId,
        problemId: resolvedProblemId,
      }),
    [platform, resolvedContestId, resolvedProblemId],
  );
  const timerNode = timerSlot ?? (
    <DefaultContestTimer
      contestKey={defaultContestKey}
      problemKey={defaultProblemKey}
      contestTitle={contestTitle}
    />
  );

  return (
    <div className="studio-fullbleed" data-studio-root="true" data-studio-breakpoint={breakpoint}>
      {trackers}

      <StudioTopbar
        platform={platform}
        contestHref={contestHref}
        contestTitle={contestTitle}
        contestBackLabel={contestBackLabel}
        notesEnabled={notesEnabled}
        problemsList={problemsList}
        current={current}
        topExtra={topExtra}
        timerNode={timerNode}
        hasAi={hasAi}
        hasOrigin={Boolean(originProps)}
        chatScope={chatProblem?.id ? String(chatProblem.id) : null}
        onOpenDrawer={() => setDrawerOpen(true)}
        onTriggerSubmit={handleTopSubmit}
      />

      <StudioProblemDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        platform={platform}
        contestTitle={contestTitle}
        contestHref={contestHref}
        problemsList={problemsList}
        current={current}
      />

      <SubmitExtensionModal
        open={submitPromptOpen}
        status={ext.status}
        ext={ext}
        originProps={originProps}
        onClose={() => setSubmitPromptOpen(false)}
      />

      <div
        ref={workspaceRef}
        className={`studio-workspace ${isMobile ? '' : 'studio-workspace-grid'}`}
        style={workspaceStyle}
        data-has-fullscreen={fullscreenPane ? 'true' : undefined}
        data-drawer-open={isTablet && aiDrawerOpen ? 'true' : undefined}
      >
        {/* ======================== 题目模块（随 slots.left/midTop/midBottom/right 零卸载定位） ======================== */}
        {showProblemModule && (
          <div
            className={`studio-slot-contents ${isTablet && problemSlot === 'right' ? '' : ''}`}
            data-module-slot={problemSlot}
          >
            {problemCollapsed && (problemSlot === 'left' || problemSlot === 'right') ? (
              renderCollapsedStrip('problem', problemSlot)
            ) : (
              <div
                className={`min-h-0 min-w-0 flex flex-col ${
                  isMobile ? 'flex-1' : isTablet && problemSlot === 'right' ? 'studio-drawer-slot' : ''
                }`}
                style={isMobile ? undefined : studioSlotGridStyle(problemSlot)}
              >
                <StudioPane
                  paneId="problem"
                  slotId={problemSlot}
                  tabIds={problemTabIds}
                  activeTab={problemActiveTab}
                  tabBadges={tabBadges}
                  onTabChange={(id) => activateTab('problem', id)}
                  onMoveTab={moveTab}
                  onSwapModules={swapModules}
                  fullscreen={fullscreenPane === 'problem'}
                  onToggleFullscreen={toggleFullscreen}
                  onReset={!isMobile ? resetPane : undefined}
                  collapseDirection={collapseDirForSlot(problemSlot)}
                  collapsed={problemCollapsed}
                  onToggleCollapse={() => toggleSlotCollapse(problemSlot)}
                  className="flex-1"
                  footer={
                    problemsList.length > 1 ? (
                      <footer className="border-border bg-muted/40 flex h-8 shrink-0 items-center justify-between gap-2 border-t px-2.5 text-[11px]">
                        <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
                          {problemsList.map((p) => {
                            const active = sameProblem(p, current);
                            return (
                              <Link
                                key={p.navKey ?? p.id}
                                href={problemHref(platform, p)}
                                prefetch={false}
                                aria-current={active ? 'page' : undefined}
                                title={`${p.index}. ${p.titleZh || p.title}`}
                                className={`inline-flex h-[22px] min-w-[24px] shrink-0 items-center justify-center rounded-[5px] px-1.5 font-mono text-[11px] font-bold transition-colors ${
                                  active
                                    ? 'bg-foreground text-background'
                                    : 'bg-muted text-muted-foreground hover:bg-accent hover:text-foreground'
                                }`}
                              >
                                {p.index}
                              </Link>
                            );
                          })}
                        </div>
                        <span className="text-muted-foreground hidden shrink-0 sm:inline">
                          共 {problemsList.length} 题
                        </span>
                      </footer>
                    ) : null
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* 拖拽手柄 1：left 列 ↔ 中列 */}
        {!isMobile && grid.showLeftSplitter && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动调整左侧与中央宽度"
            title="拖动调整宽度，双击恢复默认"
            tabIndex={0}
            data-studio-splitter="left"
            data-dragging={dragging === 'left' ? 'true' : undefined}
            onPointerDown={startDragCol('left')}
            onDoubleClick={() => resetPane('left')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeCol('left', e.shiftKey ? -6 : -2); }
              else if (e.key === 'ArrowRight') { e.preventDefault(); nudgeCol('left', e.shiftKey ? 6 : 2); }
              else if (e.key === 'Home') { e.preventDefault(); resetPane('left'); }
            }}
            className="studio-splitter-v"
            style={{ gridColumn: '2 / 3', gridRow: '1 / 4' }}
          />
        )}

        {/* ======================== 中列 IDE / 编译器挂载槽（display:contents 让 editor 与 runner 直接参与 5×3 Grid） ======================== */}
        <div
          id="studio-ide-slot"
          className={isMobile ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden' : 'studio-slot-contents'}
          style={isMobile && mobileTab !== 'editor' && mobileTab !== 'runner' ? { display: 'none' } : undefined}
        />

        {/* 拖拽手柄 2：中列 ↔ right 列 */}
        {!isMobile && grid.showRightSplitter && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动调整中央与右侧宽度"
            title="拖动调整宽度，双击恢复默认"
            tabIndex={0}
            data-studio-splitter="right"
            data-dragging={dragging === 'right' ? 'true' : undefined}
            onPointerDown={startDragCol('right')}
            onDoubleClick={() => resetPane('right')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeCol('right', e.shiftKey ? -6 : -2); }
              else if (e.key === 'ArrowRight') { e.preventDefault(); nudgeCol('right', e.shiftKey ? 6 : 2); }
              else if (e.key === 'Home') { e.preventDefault(); resetPane('right'); }
            }}
            className="studio-splitter-v"
            style={{ gridColumn: '4 / 5', gridRow: '1 / 4' }}
          />
        )}

        {/* ======================== AI 模块（独立标签页：DeepSeek / 站内 AI，可自由拖拽交换槽位） ======================== */}
        {showAiModule && (
          aiCollapsed && (aiSlot === 'left' || aiSlot === 'right') ? (
            renderCollapsedStrip('ai', aiSlot)
          ) : (
            <div
              className={`min-h-0 min-w-0 flex flex-col ${
                isMobile ? 'flex-1' : isTablet && aiSlot === 'right' ? 'studio-drawer-slot' : ''
              }`}
              style={isMobile ? undefined : studioSlotGridStyle(aiSlot)}
            >
              <StudioPane
                paneId="ai"
                slotId={aiSlot}
                tabIds={aiTabIds}
                activeTab={aiActiveTab}
                tabBadges={tabBadges}
                onTabChange={(id) => activateTab('ai', id)}
                onMoveTab={moveTab}
                onSwapModules={swapModules}
                extraActions={aiPopoutButton}
                fullscreen={fullscreenPane === 'ai'}
                onToggleFullscreen={toggleFullscreen}
                onReset={!isMobile ? resetPane : undefined}
                collapseDirection={collapseDirForSlot(aiSlot)}
                collapsed={aiCollapsed}
                onToggleCollapse={() => {
                  if (isTablet && aiSlot === 'right') setAiDrawerOpen(false);
                  else toggleSlotCollapse(aiSlot);
                }}
                className="flex-1"
              />
            </div>
          )
        )}

        {/* ======================== 主壳拥有的功能标签内容投影（随拖拽动态切换宿主面板） ======================== */}
        <StudioTabPortal tabId="desc" hostPane={tabHostOf('desc')} active={isTabActiveInHost('desc')} lazy={false}>
          <div className="space-y-4 p-[18px]" data-problem-card="">
            {topExtra && <div className="lg:hidden">{topExtra}</div>}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-52">
                <div className="flex items-start gap-2.5">
                  <span className="bg-primary text-primary-foreground grid h-9 min-w-9 shrink-0 place-items-center rounded-[8px] px-1.5 font-mono text-base font-bold">
                    {current?.index ?? problem?.index ?? '?'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h1 className="text-lg leading-snug font-bold tracking-tight break-words">{titleText}</h1>
                    {subtitleText ? (
                      <p className="text-muted-foreground mt-0.5 font-mono text-xs break-words">{subtitleText}</p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {platform === 'private' ? (
                    <Badge variant="secondary" className="gap-1">
                      <Lock className="size-3" />
                      私有化
                    </Badge>
                  ) : (
                    <PlatformBadge platform={platform} />
                  )}
                  {problem?.judge?.type && <JudgeBadge type={problem.judge.type} />}
                  {problem?.difficulty != null && (
                    <DifficultyBadge difficulty={problem.difficulty} platform={platform} />
                  )}
                  {problem?.reuseOf && (
                    <Link
                      href={`/problems/codeforces/${problem.reuseOf}`}
                      className="text-foreground hover:bg-muted inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium"
                    >
                      复用 {problem.reuseOf}
                    </Link>
                  )}
                  {headerBadges}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {problem?.statementMd ? (
                  <CopyProblemButton
                    platform={platform}
                    index={problem.index}
                    title={problem.title}
                    titleZh={problem.titleZh}
                    url={problem.url}
                    timeLimitMs={problem.timeLimitMs}
                    memoryLimitMb={problem.memoryLimitMb}
                    statementMd={problem.statementMd}
                    statementZhMd={problem.statementZhMd ?? null}
                    samples={problem.samples ?? []}
                  />
                ) : null}
                {problem?.url ? (
                  <Button asChild size="sm" variant="outline">
                    <a href={problem.url} target="_blank" rel="noreferrer">
                      原题
                      <ExternalLink className="size-3.5" />
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>

            <StudioLangBar platform={platform} offlineOnly={offlineOnly} />

            {problemError ? (
              <p className="text-muted-foreground text-sm">{problemError}</p>
            ) : loadingProblem ? (
              <p className="text-muted-foreground text-sm">正在加载题面…</p>
            ) : problem?.statementMd || problem?.statementPdf ? (
              <>
                <ProblemStatementViewer
                  platform={platform}
                  code={problem.id}
                  segments={segments}
                  title={problem.title}
                  titleZh={problem.titleZh}
                  zhModel={problem.translateModel}
                  hasPdf={Boolean(problem.statementPdf)}
                  hasText={Boolean(problem.statementMd)}
                  pdfUrl={problem.statementPdf}
                  pdfFormatted={Boolean(problem.pdfFormattedAt)}
                  pdfFormatModel={problem.pdfFormatModel ?? null}
                  offlineOnly={offlineOnly}
                />
                {problem.statementMd && (
                  <div className="pt-2">
                    <SamplesSection platform={platform} samples={problem.samples} />
                  </div>
                )}
              </>
            ) : (
              <div className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
                题面尚未拉取成功，可点击「原题」前往原站查看。
              </div>
            )}

            {copyrightNote && (
              <p className="text-muted-foreground border-border/70 border-t pt-3 text-[11px] leading-5">
                {copyrightNote}
              </p>
            )}
          </div>
        </StudioTabPortal>

        {problem && (
          <StudioTabPortal tabId="meta" hostPane={tabHostOf('meta')} active={isTabActiveInHost('meta')}>
            <div className="space-y-4 p-[18px]">
              <ProblemMetaCard
                problem={problem}
                contestHref={contestHref}
                contestTitle={contestTitle}
                issueHref={issueHref}
                startTime={metaStartTime}
              >
                <JudgeMeta judge={problem.judge} />
              </ProblemMetaCard>
              {problem.tags?.length > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">标签</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-1.5">
                    {problem.tags.map((t) => (
                      <Badge key={t} variant="secondary" className="font-normal">
                        {tagZh(t)}
                      </Badge>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          </StudioTabPortal>
        )}

        {originProps && (
          <StudioTabPortal tabId="origin" hostPane={tabHostOf('origin')} active={isTabActiveInHost('origin')}>
            <div className="p-3">
              <OriginPanel {...originProps} />
            </div>
          </StudioTabPortal>
        )}

        {problemsList.length > 1 && (
          <StudioTabPortal tabId="list" hostPane={tabHostOf('list')} active={isTabActiveInHost('list')}>
            <div className="divide-y p-2">
              {problemsList.map((p) => {
                const active = sameProblem(p, current);
                return (
                  <Link
                    key={p.navKey ?? p.id}
                    href={problemHref(platform, p)}
                    prefetch={false}
                    className={`hover:bg-accent/60 flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 transition-colors ${
                      active ? 'bg-primary/10' : ''
                    }`}
                  >
                    <span
                      className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-[6px] px-1 font-mono text-xs font-bold ${
                        active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {p.index}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium">
                      {p.titleZh || p.title}
                    </span>
                    <DifficultyBadge difficulty={p.difficulty} platform={p.platform || platform} />
                    <TranslatedBadge translated={p.translated ?? Boolean(p.statementZhMd)} />
                  </Link>
                );
              })}
            </div>
          </StudioTabPortal>
        )}

        {hasAi && !poppedChat && (
          <StudioTabPortal
            tabId="ai"
            hostPane={tabHostOf('ai')}
            active={isTabActiveInHost('ai')}
            className="overflow-hidden"
          >
            <ChatPanel
              open
              docked
              active={isTabActiveInHost('ai')}
              problem={chatProblem}
              onClose={() => {
                const slot = slotOfModule(layout, tabHostOf('ai'));
                if (isTablet && slot === 'right') setAiDrawerOpen(false);
                else toggleSlotCollapse(slot, true);
              }}
            />
          </StudioTabPortal>
        )}

        {/* 独立弹出 AI 浮窗（与停靠模式共享同一 chatClient Web Worker） */}
        {hasAi && poppedChat && (
          <ChatPanel
            open
            problem={chatProblem}
            onClose={() => {
              const restore = poppedRestoreRef.current;
              poppedRestoreRef.current = null;
              setPoppedChat(false);
              if (!restore) return;
              if (restore.drawerOpen) setAiDrawerOpen(true);
              if (layout.collapsedSlots?.[restore.slot]) toggleSlotCollapse(restore.slot, false);
            }}
          />
        )}
      </div>

      {/* 移动端底部 4 模块切换导航 */}
      {isMobile && (
        <nav
          aria-label="移动端工作台切换"
          className="border-border bg-card grid shrink-0 border-t px-1.5 py-1"
          style={{
            gridTemplateColumns: `repeat(${hasAi ? 4 : 3}, minmax(0, 1fr))`,
            paddingBottom: 'max(4px, env(safe-area-inset-bottom))',
          }}
        >
          {[
            { id: 'problem', label: '题面', icon: FileText },
            { id: 'editor', label: '代码', icon: Code2 },
            { id: 'runner', label: '测试', icon: Terminal },
            ...(hasAi ? [{ id: 'ai', label: 'AI', icon: Sparkles }] : []),
          ].map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-mobile-tab={item.id}
                aria-pressed={active}
                onClick={() => setMobileTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-[6px] py-1 text-[11px] font-medium transition-colors ${
                  active ? 'bg-primary/12 text-primary' : 'text-muted-foreground'
                }`}
              >
                <Icon className="size-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* 拖拽实时尺寸胶囊 */}
      {hud && (
        <div
          aria-hidden="true"
          className="bg-foreground text-background pointer-events-none fixed z-[200] -translate-x-1/2 -translate-y-[135%] rounded-[6px] px-2.5 py-1 font-mono text-[11px] font-semibold shadow-md"
          style={{ left: hud.x, top: hud.y }}
        >
          {hud.text}
        </div>
      )}

      <StudioDragGhost />
    </div>
  );
}

export default function StudioProblemShell({ children, ...props }) {
  const { settings } = useSettings();
  const mode = normalizeUiLayout(settings?.uiLayout);
  const hasAi = props.platform !== 'private' && Boolean(props.chatProblem);

  if (mode === 'classic') return children;

  return (
    <StudioProvider key={hasAi ? 'public' : 'private'} hasAi={hasAi}>
      <StudioInner {...props} />
    </StudioProvider>
  );
}
