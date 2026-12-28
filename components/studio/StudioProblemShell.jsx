'use client';

/**
 * 题目页 LeetCode 风格 Studio 工作台外壳（默认 UI）。
 *
 * 1:1 复刻 Demo 布局与交互：
 * - 单行 48px 高密顶栏：
 *     左侧：AC 题单抽屉 + 上一题/下一题/随机 +（模拟赛计时/私有化分享）
 *     居中：LeetCode 风格核心动作胶囊 [ ✓ 检查 | ▶ 运行 | ☁ 提交 | 📝 笔记 | ✨ AI ]
 *     右侧：[ 工作台 | 经典 ] 布局切换 + 布局预设 + 主题切换 + 设置 + 全站导航
 * - 三栏 Bento 可拖拽画布（6px 槽 + 12px/6px 等距内缩圆角）：
 *     左列（题目描述 / 信息与标签 / 原站提交 / 题单，底部快捷题号条）
 *     中列（`#studio-ide-slot`：真实 Monaco 代码卡片 + LeetCode 风格测试用例/结果/终端卡片）
 *     右列（真实 ChatPanel 停靠模式，支持弹出浮窗、历史侧栏、HTML 产物与 Agent 沙盒；私有化自动隐藏）
 */

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Code2,
  ExternalLink,
  FileEdit,
  FileText,
  Globe,
  History,
  Home,
  Info,
  LayoutGrid,
  List,
  LoaderCircle,
  Lock,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Play,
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
import { chatClient } from '@/lib/chat-worker-client';
import { computeStudioColumns, normalizeUiLayout, STUDIO_PRESETS } from '@/lib/studio-layout.mjs';
import { tagZh } from '@/lib/tags';
import { StudioProvider, useStudio } from './StudioContext';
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

/**
 * Demo 1:1 单行 48px 工作台顶栏：
 *   左侧：AC 题单抽屉 + 上一题 / 下一题 / 随机 + 比赛/计时器
 *   居中：LeetCode 风格核心动作胶囊 [ 检查 | 运行 | 提交 | 笔记 | AI ]
 *   右侧：[ 工作台 | 经典 ] + 布局预设 + 主题切换 + 设置 + 更多页面
 */
function StudioTopbar({
  platform,
  contestHref,
  contestTitle,
  problemsList,
  current,
  topExtra,
  hasAi,
  hasOrigin,
  chatScope,
  onOpenDrawer,
  onTriggerSubmit,
}) {
  const router = useRouter();
  const {
    breakpoint,
    applyPreset,
    aiDrawerOpen,
    setAiDrawerOpen,
    layout,
    toggleCollapse,
    mobileTab,
    setMobileTab,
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
      setAiActivity({
        running: runningScopes.includes(chatScope),
        unread: !runningScopes.includes(chatScope) && unreadScopes.includes(chatScope),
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

  const aiActive =
    breakpoint === 'mobile'
      ? mobileTab === 'ai'
      : breakpoint === 'tablet'
        ? aiDrawerOpen
        : !layout.collapsed.ai;

  const toggleAi = () => {
    if (breakpoint === 'mobile') setMobileTab('ai');
    else if (breakpoint === 'tablet') setAiDrawerOpen((v) => !v);
    else toggleCollapse('ai');
  };

  const isMobile = breakpoint === 'mobile';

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
          title="打开本比赛题单与全站导航"
          className="hover:bg-accent inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] pr-2 pl-1 text-[13px] font-semibold transition-colors"
        >
          <span className="bg-foreground text-background grid size-6 shrink-0 place-items-center rounded-[6px] text-[11px] font-extrabold tracking-tight">
            AC
          </span>
          <span className="hidden sm:inline">{problemsList.length > 1 ? '题单' : '题库'}</span>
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

        {topExtra ? (
          <div className="ml-1 hidden min-w-0 items-center lg:flex">{topExtra}</div>
        ) : contestTitle ? (
          <Link
            href={contestHref || '/contests'}
            prefetch={false}
            title={contestTitle}
            className="text-muted-foreground hover:text-foreground ml-1 hidden max-w-[11rem] truncate rounded-[6px] px-2 py-1 text-xs font-medium transition-colors xl:inline-block"
          >
            {contestTitle}
          </Link>
        ) : null}
      </div>

      {/* 居中：Demo 核心 LeetCode 动作胶囊群 [ 检查 | 运行 | 提交 | 笔记 | AI ] */}
      <div
        data-studio-center-actions="true"
        className={`flex shrink-0 items-center justify-center ${isMobile ? 'order-3 w-full' : ''}`}
      >
        <div
          className={`bg-card border-border inline-flex items-center gap-0.5 rounded-[8px] border p-[3px] shadow-xs ${
            isMobile ? 'w-full justify-around' : ''
          }`}
        >
          <button
            type="button"
            data-studio-action="check"
            onClick={() => dispatchStudioCmd({ type: 'check' })}
            title="运行语法检查并查看诊断"
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-7 items-center gap-1 rounded-[6px] px-2.5 text-xs font-semibold transition-colors"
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
            onClick={() =>
              dispatchStudioCmd({ type: runStatus.running ? 'stop-samples' : 'run-samples' })
            }
            title={runStatus.running ? '停止样例运行' : '运行全部测试用例（独立样例通道，⌘Enter）'}
            className={`inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-semibold transition-colors ${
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
              title="切换至原站提交面板并通过扩展一键提交"
              className="inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-emerald-500/12 px-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <CloudUpload className="size-3.5" />
              <span>提交</span>
            </button>
          )}

          <button
            type="button"
            data-studio-action="notes"
            onClick={() => dispatchStudioCmd({ type: 'open-notes' })}
            title="打开本题 Markdown 笔记（.md）"
            aria-label="打开本题笔记"
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-semibold transition-colors"
          >
            <FileEdit className="size-3.5" />
          </button>

          {hasAi && (
            <button
              type="button"
              data-studio-action="ai"
              data-studio-ai-toggle="true"
              aria-pressed={aiActive}
              onClick={toggleAi}
              title="展开/收起 AI 助手面板"
              className={`relative inline-flex h-7 items-center gap-1 rounded-[6px] px-2.5 text-xs font-semibold transition-colors ${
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
                className="bg-popover text-popover-foreground border-border absolute top-9 right-0 z-50 w-52 rounded-[10px] border p-1.5 shadow-lg"
              >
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
                  onClick={() => {
                    applyPreset('reset');
                    setPresetOpen(false);
                  }}
                  className="text-primary hover:bg-accent flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-xs font-medium"
                >
                  <span>重置全部模块尺寸</span>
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

/** 左侧滑出题单 & 全站快捷抽屉（点击左上角 AC 题单按钮打开）。 */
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
        aria-label="比赛题单与导航"
        className="bg-card border-border fixed inset-y-0 left-0 flex w-[min(360px,90vw)] flex-col border-r shadow-2xl"
      >
        <header className="border-border flex h-12 shrink-0 items-center justify-between border-b px-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">
              {contestTitle || 'AC 题库导航'}
            </div>
            {problemsList.length > 1 && (
              <div className="text-muted-foreground text-[11px]">共 {problemsList.length} 道题目</div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="关闭题单抽屉" className="studio-act-btn">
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
  contestHref,
  contestTitle,
  problemsList = [],
  segments = [],
  originProps = null,
  chatProblem = null,
  metaStartTime = null,
  offlineOnly = false,
  topExtra = null,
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
    patchLayout,
    toggleFullscreen,
    resetPane,
    toggleCollapse,
    startDragCol,
    nudgeCol,
  } = useStudio();

  const [poppedChat, setPoppedChat] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const problemTab =
    layout.problemTab === 'origin' && !originProps
      ? 'desc'
      : layout.problemTab === 'list' && problemsList.length <= 1
        ? 'desc'
        : layout.problemTab;

  const cols = useMemo(
    () => computeStudioColumns(layout, breakpoint === 'mobile' ? 390 : breakpoint === 'tablet' ? 900 : 1440, { hasAi }),
    [layout, breakpoint, hasAi],
  );

  const problemTabs = useMemo(() => {
    const list = [
      { id: 'desc', label: '题目描述', icon: FileText, iconClass: 'text-primary' },
      { id: 'meta', label: '信息与标签', icon: Info },
    ];
    if (originProps) {
      list.push({ id: 'origin', label: '原站提交', icon: Globe });
    }
    if (problemsList.length > 1) {
      list.push({ id: 'list', label: '题单', icon: List, badge: problemsList.length });
    }
    return list;
  }, [originProps, problemsList.length]);

  const handleTopSubmit = () => {
    if (!originProps) return;
    if (layout.collapsed.left) toggleCollapse('left', false);
    if (breakpoint === 'mobile') setMobileTab('problem');
    patchLayout({ problemTab: 'origin' });
  };

  const titleText = displayTitle || problem?.titleZh || problem?.title || current?.title || '';
  const subtitleText =
    displaySubtitle !== null
      ? displaySubtitle
      : problem?.titleZh && problem?.titleZh !== problem?.title
        ? problem.title
        : null;

  const isMobile = breakpoint === 'mobile';
  const isTablet = breakpoint === 'tablet';
  const showLeftCol = !isMobile || mobileTab === 'problem';
  const showMidCol = !isMobile || mobileTab === 'editor' || mobileTab === 'runner';
  const showAiCol = hasAi && (!isMobile || mobileTab === 'ai');

  return (
    <div className="studio-fullbleed" data-studio-root="true" data-studio-breakpoint={breakpoint}>
      {trackers}

      <StudioTopbar
        platform={platform}
        contestHref={contestHref}
        contestTitle={contestTitle}
        problemsList={problemsList}
        current={current}
        topExtra={topExtra}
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

      <div
        ref={workspaceRef}
        className="studio-workspace"
        data-has-fullscreen={fullscreenPane ? 'true' : undefined}
      >
        {/* ======================== 左列：题面 / 信息 / 原站 / 题单 ======================== */}
        {showLeftCol && (
          <section
            aria-label="题目面板"
            className={`studio-col ${!isMobile && layout.collapsed.left ? 'studio-col-collapsed' : ''}`}
            style={
              isMobile
                ? { flex: '1 1 0%' }
                : layout.collapsed.left
                  ? undefined
                  : { flex: `0 0 ${cols.leftPct}%` }
            }
          >
            {!isMobile && layout.collapsed.left ? (
              <button
                type="button"
                data-studio-uncollapse="left"
                onClick={() => toggleCollapse('left', false)}
                title="点击展开左侧题目面板"
                className="studio-collapsed-strip"
              >
                <BookOpen className="size-4" />
                <span className="studio-v-label">题目描述</span>
              </button>
            ) : (
              <StudioPane
                paneId="problem"
                tabs={problemTabs}
                activeTab={problemTab}
                onTabChange={(id) => patchLayout({ problemTab: id })}
                fullscreen={fullscreenPane === 'problem'}
                onToggleFullscreen={toggleFullscreen}
                onReset={!isMobile ? resetPane : undefined}
                collapseDirection={!isMobile ? 'left' : null}
                onToggleCollapse={() => toggleCollapse('left', true)}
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
              >
                {problemTab === 'desc' && (
                  <div className="space-y-4 p-[18px]" data-problem-card="">
                    {topExtra && <div className="lg:hidden">{topExtra}</div>}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-52">
                        <div className="flex items-start gap-2.5">
                          <span className="bg-primary text-primary-foreground grid h-9 min-w-9 shrink-0 place-items-center rounded-[8px] px-1.5 font-mono text-base font-bold">
                            {current?.index ?? problem?.index ?? '?'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <h1 className="text-lg leading-snug font-bold tracking-tight break-words">
                              {titleText}
                            </h1>
                            {subtitleText ? (
                              <p className="text-muted-foreground mt-0.5 font-mono text-xs break-words">
                                {subtitleText}
                              </p>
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
                )}

                {problemTab === 'meta' && problem && (
                  <div className="space-y-4 p-[18px]">
                    <ProblemMetaCard
                      problem={problem}
                      contestHref={contestHref}
                      contestTitle={contestTitle}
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
                )}

                {problemTab === 'origin' && originProps && (
                  <div className="p-3">
                    <OriginPanel {...originProps} />
                  </div>
                )}

                {problemTab === 'list' && problemsList.length > 1 && (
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
                              active
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted text-muted-foreground'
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
                )}
              </StudioPane>
            )}
          </section>
        )}

        {/* 拖拽手柄 1：左 ↔ 中 */}
        {!isMobile && !layout.collapsed.left && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动调整左侧题目区与中央编程区宽度"
            title="拖动调整宽度，双击恢复默认"
            tabIndex={0}
            data-studio-splitter="left"
            data-dragging={dragging === 'left' ? 'true' : undefined}
            onPointerDown={startDragCol('left')}
            onDoubleClick={() => resetPane('problem')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeCol('left', e.shiftKey ? -6 : -2); }
              else if (e.key === 'ArrowRight') { e.preventDefault(); nudgeCol('left', e.shiftKey ? 6 : 2); }
              else if (e.key === 'Home') { e.preventDefault(); resetPane('problem'); }
            }}
            className="studio-splitter-v"
          />
        )}

        {/* ======================== 中列：IDE / 编译器真实挂载槽（上代码 + 下测试终端） ======================== */}
        <section
          aria-label="代码与测试工作区"
          id="studio-ide-slot"
          className="studio-col flex-1"
          style={{
            display: showMidCol ? 'flex' : 'none',
            flex: '1 1 0%',
          }}
        />

        {/* 拖拽手柄 2：中 ↔ 右 AI */}
        {breakpoint === 'desktop' && hasAi && !layout.collapsed.ai && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动调整中央编程区与右侧 AI 面板宽度"
            title="拖动调整宽度，双击恢复默认"
            tabIndex={0}
            data-studio-splitter="right"
            data-dragging={dragging === 'right' ? 'true' : undefined}
            onPointerDown={startDragCol('right')}
            onDoubleClick={() => resetPane('ai')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeCol('right', e.shiftKey ? -6 : -2); }
              else if (e.key === 'ArrowRight') { e.preventDefault(); nudgeCol('right', e.shiftKey ? 6 : 2); }
              else if (e.key === 'Home') { e.preventDefault(); resetPane('ai'); }
            }}
            className="studio-splitter-v"
          />
        )}

        {/* ======================== 右列：AI 协作面板（共享 chatClient Web Worker） ======================== */}
        {showAiCol && (
          <section
            aria-label="AI 协作面板"
            data-drawer-open={isTablet && aiDrawerOpen ? 'true' : undefined}
            className={`studio-col ${isTablet ? 'studio-ai-col' : ''} ${
              breakpoint === 'desktop' && layout.collapsed.ai ? 'studio-col-collapsed' : ''
            }`}
            style={
              isMobile
                ? { flex: '1 1 0%' }
                : breakpoint === 'desktop' && !layout.collapsed.ai
                  ? { flex: `0 0 ${cols.rightPct}%` }
                  : undefined
            }
          >
            {breakpoint === 'desktop' && layout.collapsed.ai ? (
              <button
                type="button"
                data-studio-uncollapse="ai"
                onClick={() => toggleCollapse('ai', false)}
                title="点击展开右侧 AI 协作面板"
                className="studio-collapsed-strip"
              >
                <Sparkles className="text-primary size-4" />
                <span className="studio-v-label">AI 助手</span>
              </button>
            ) : (
              <article
                data-studio-pane="ai"
                data-fullscreen={fullscreenPane === 'ai' ? 'true' : undefined}
                className={`studio-pane flex-1 ${fullscreenPane === 'ai' ? 'studio-pane-fullscreen' : ''}`}
              >
                <ChatPanel
                  open={!poppedChat}
                  docked
                  problem={chatProblem}
                  onClose={() => {
                    if (isTablet) setAiDrawerOpen(false);
                    else toggleCollapse('ai', true);
                  }}
                  extraActions={
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPoppedChat(true);
                          if (breakpoint === 'desktop') toggleCollapse('ai', true);
                          if (isTablet) setAiDrawerOpen(false);
                        }}
                        title="弹出为独立可拖拽浮窗（会话不中断）"
                        aria-label="弹出 AI 独立浮窗"
                        className="studio-act-btn"
                      >
                        <ExternalLink className="size-3.5" />
                      </button>
                      {!isMobile && (
                        <button
                          type="button"
                          data-studio-reset="ai"
                          onClick={() => resetPane('ai')}
                          title="恢复 AI 面板默认宽度"
                          aria-label="恢复ai默认尺寸"
                          className="studio-act-btn"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        data-studio-fullscreen="ai"
                        data-active={fullscreenPane === 'ai' ? 'true' : undefined}
                        onClick={(e) => toggleFullscreen('ai', e.currentTarget)}
                        title={fullscreenPane === 'ai' ? '恢复 AI 面板大小（Esc）' : '全屏展开 AI 面板'}
                        aria-label={fullscreenPane === 'ai' ? '恢复ai大小' : '全屏ai'}
                        className="studio-act-btn"
                      >
                        {fullscreenPane === 'ai' ? (
                          <Minimize2 className="size-3.5" />
                        ) : (
                          <Maximize2 className="size-3.5" />
                        )}
                      </button>
                      {!isMobile && (
                        <button
                          type="button"
                          data-studio-collapse="ai"
                          onClick={() => {
                            if (isTablet) setAiDrawerOpen(false);
                            else toggleCollapse('ai', true);
                          }}
                          title="折叠 AI 面板"
                          aria-label="折叠ai"
                          className="studio-act-btn"
                        >
                          <ChevronRight className="size-3.5" />
                        </button>
                      )}
                    </div>
                  }
                />
              </article>
            )}
          </section>
        )}

        {/* 独立弹出 AI 浮窗（与停靠模式共享同一 chatClient Web Worker） */}
        {hasAi && poppedChat && (
          <ChatPanel
            open
            problem={chatProblem}
            onClose={() => setPoppedChat(false)}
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
    </div>
  );
}

export default function StudioProblemShell({ children, ...props }) {
  const { settings } = useSettings();
  const mode = normalizeUiLayout(settings?.uiLayout);
  const hasAi = props.platform !== 'private' && Boolean(props.chatProblem) && settings?.chat?.floatingButton !== false;

  if (mode === 'classic') return children;

  return (
    <StudioProvider hasAi={hasAi}>
      <StudioInner {...props} />
    </StudioProvider>
  );
}
