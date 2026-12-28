'use client';

/**
 * 题目页 LeetCode 风格 Studio 工作台外壳（默认 UI）。
 *
 * - 当 `settings.uiLayout === 'classic'` 时，原样渲染 `children`（经典居中阅读 + 滑出 IDE + 悬浮球）；
 * - 当 `settings.uiLayout === 'studio'`（默认）时，渲染全视口 3 列可拖拽 Bento 工作台：
 *     左列（题目描述 / 信息与标签 / 原站提交 / 比赛题单）
 *     中列（`#studio-ide-slot`：ProblemIdeHost 或 CompilerDock 经 Portal 挂载真实编辑器 + 样例/终端双卡）
 *     右列（真实 ChatPanel 停靠模式，支持弹出浮窗、历史侧栏、HTML 产物预览与 Agent 沙盒；私有化自动隐藏）
 * - 支持全模块拖拽调大小、双击复位、独立全屏与 Esc 恢复、折叠为 36px 窄条，并适配桌面/平板/正方形折叠屏/手机。
 */

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Code2,
  ExternalLink,
  FileText,
  Globe,
  Info,
  LayoutGrid,
  List,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Terminal,
} from 'lucide-react';

import { DifficultyBadge, PlatformBadge, TranslatedBadge } from '@/components/Badges';
import CopyProblemButton from '@/components/CopyProblemButton';
import JudgeBadge from '@/components/JudgeBadge';
import { JudgeMeta } from '@/components/compiler/SampleChecker';
import OriginPanel from '@/components/origin/OriginPanel';
import ProblemMetaCard from '@/components/ProblemMetaCard';
import ProblemStatementViewer from '@/components/ProblemStatementViewer';
import SamplesSection from '@/components/SamplesSection';
import { channelLabel, useProblemLang, useSettings } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

function problemHref(platform, p) {
  return p.href || `/problems/${p.platform || platform}/${encodeURIComponent(p.id)}`;
}

const sameProblem = (a, b) =>
  a && b && (a.navKey != null && b.navKey != null ? a.navKey === b.navKey : a.id === b.id);

/** 题面内嵌语言切换条（工作台模式替代左下角浮标，复用全局 settings.lang）。 */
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
              {id === 'ai' || id === 'ai_custom' ? channelLabel(id) : `${channelLabel(id)}`}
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

/** 工作台顶部紧凑子条：比赛导航、切题、模拟赛计时/私有化分享、预设菜单与折叠屏 AI 按钮。 */
function StudioSubbar({
  platform,
  contestHref,
  contestTitle,
  problemsList,
  current,
  topExtra,
  hasAi,
}) {
  const { breakpoint, applyPreset, aiDrawerOpen, setAiDrawerOpen, layout, toggleCollapse } = useStudio();
  const [presetOpen, setPresetOpen] = useState(false);
  const presetRef = useRef(null);

  useEffect(() => {
    if (!presetOpen) return undefined;
    const onDown = (e) => {
      if (!presetRef.current?.contains(e.target)) setPresetOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [presetOpen]);

  const idx = problemsList.findIndex((p) => sameProblem(p, current));
  const prev = idx > 0 ? problemsList[idx - 1] : null;
  const next = idx >= 0 && idx < problemsList.length - 1 ? problemsList[idx + 1] : null;

  return (
    <div className="border-border/80 bg-card/80 flex min-h-10 shrink-0 flex-wrap items-center gap-1.5 border-b px-2.5 py-1">
      <Link
        href={contestHref || '/problems'}
        prefetch={false}
        className="text-muted-foreground hover:bg-accent hover:text-foreground inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-medium transition-colors"
      >
        <ArrowLeft className="size-3.5" />
        <span className="max-w-[14rem] truncate">{contestTitle || '题库'}</span>
      </Link>

      {problemsList.length > 1 && (
        <div className="flex items-center gap-0.5">
          {prev ? (
            <Link
              href={problemHref(platform, prev)}
              prefetch={false}
              title={`上一题：${prev.index}. ${prev.titleZh || prev.title}`}
              aria-label="上一题"
              className="studio-act-btn"
            >
              <ChevronLeft className="size-3.5" />
            </Link>
          ) : (
            <span className="studio-act-btn opacity-30">
              <ChevronLeft className="size-3.5" />
            </span>
          )}
          <span className="bg-muted text-foreground rounded-[6px] px-2 py-0.5 font-mono text-[11px] font-semibold">
            {current?.index || '—'}
          </span>
          {next ? (
            <Link
              href={problemHref(platform, next)}
              prefetch={false}
              title={`下一题：${next.index}. ${next.titleZh || next.title}`}
              aria-label="下一题"
              className="studio-act-btn"
            >
              <ChevronRight className="size-3.5" />
            </Link>
          ) : (
            <span className="studio-act-btn opacity-30">
              <ChevronRight className="size-3.5" />
            </span>
          )}
        </div>
      )}

      {topExtra ? <div className="min-w-0 flex-1">{topExtra}</div> : <div className="flex-1" />}

      <div className="flex shrink-0 items-center gap-1">
        {hasAi && breakpoint !== 'mobile' && (
          <button
            type="button"
            onClick={() => {
              if (breakpoint === 'tablet') setAiDrawerOpen((v) => !v);
              else toggleCollapse('ai');
            }}
            data-studio-ai-toggle="true"
            className={`inline-flex h-7 items-center gap-1 rounded-[6px] border px-2 text-xs font-medium transition-colors ${
              (breakpoint === 'tablet' ? aiDrawerOpen : !layout.collapsed.ai)
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            }`}
            title="展开/收起 AI 协作面板"
          >
            <Sparkles className="size-3.5" />
            <span className="hidden sm:inline">AI 助手</span>
          </button>
        )}

        {breakpoint !== 'mobile' && (
          <div ref={presetRef} className="relative">
            <button
              type="button"
              onClick={() => setPresetOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={presetOpen}
              data-studio-presets-btn="true"
              title="工作台布局预设与全部复位"
              className="border-border bg-card text-muted-foreground hover:text-foreground inline-flex h-7 items-center gap-1 rounded-[6px] border px-2 text-xs font-medium transition-colors"
            >
              <LayoutGrid className="size-3.5" />
              <span className="hidden md:inline">预设</span>
            </button>
            {presetOpen && (
              <div
                role="menu"
                className="bg-popover text-popover-foreground border-border absolute top-8 right-0 z-50 w-52 rounded-[10px] border p-1.5 shadow-lg"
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
                  <span>重置全部尺寸</span>
                  <RotateCcw className="size-3" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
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

      <StudioSubbar
        platform={platform}
        contestHref={contestHref}
        contestTitle={contestTitle}
        problemsList={problemsList}
        current={current}
        topExtra={topExtra}
        hasAi={hasAi}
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
                                  ? 'bg-primary text-primary-foreground'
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
