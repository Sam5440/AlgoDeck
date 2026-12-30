'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  contestTimerSnapshot,
  contestTimerStore,
  formatElapsed,
} from '@/lib/contest-timer.mjs';

const SERVER_SNAPSHOT = null;

/**
 * 顶栏「检查」按钮旁的轻量双行计时器触发器（默认比赛计时器与模拟赛紧凑计时器共用同一视觉源）。
 * 第一行：当前比赛计时；第二行：当前题目用时。
 * 低对比浅色风格，不喧宾夺主，点击后展开操作浮层。
 */
export function CompactTimerPopover({
  kind = 'default',
  contestMs = 0,
  problemMs = 0,
  paused = false,
  expired = false,
  title,
  ariaLabel,
  children,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const contestText = formatElapsed(contestMs);
  const problemText = formatElapsed(problemMs);

  return (
    <div ref={rootRef} className="relative shrink-0" data-studio-timer={kind}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel || `${title ? `${title}，` : ''}比赛计时 ${contestText}，当前题目用时 ${problemText}`}
        data-studio-timer-trigger={kind}
        className={`inline-flex h-9 shrink-0 flex-col justify-center gap-0.5 rounded-[8px] border px-2 py-[3px] text-left transition-colors ${
          open
            ? 'border-border/75 bg-muted/65'
            : 'border-border/35 bg-muted/20 hover:border-border/70 hover:bg-muted/50'
        }`}
      >
        <span className="flex items-baseline justify-between gap-1.5 leading-none">
          <span className="text-muted-foreground/60 text-[9.5px] leading-[13px] font-normal select-none">
            比赛
          </span>
          <span
            data-timer-line="contest"
            className={`font-mono text-[10.5px] leading-[13px] font-medium tabular-nums ${
              expired
                ? 'text-amber-600/80 dark:text-amber-400/80'
                : paused
                  ? 'text-muted-foreground/60'
                  : 'text-muted-foreground/85'
            }`}
          >
            {contestText}
          </span>
        </span>
        <span className="flex items-baseline justify-between gap-1.5 leading-none">
          <span className="text-muted-foreground/55 text-[9.5px] leading-[13px] font-normal select-none">
            本题
          </span>
          <span
            data-timer-line="problem"
            className={`font-mono text-[10.5px] leading-[13px] font-normal tabular-nums ${
              paused ? 'text-muted-foreground/50' : 'text-muted-foreground/70'
            }`}
          >
            {problemText}
          </span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={kind === 'sim' ? '模拟赛计时控制' : '比赛计时控制'}
          data-studio-timer-popover={kind}
          className="bg-popover text-popover-foreground border-border absolute top-10 left-0 z-50 w-[min(276px,calc(100vw-20px))] rounded-[12px] border p-3 shadow-lg sm:left-1/2 sm:-translate-x-1/2"
        >
          {typeof children === 'function' ? children({ close: () => setOpen(false) }) : children}
        </div>
      )}
    </div>
  );
}

/**
 * 非模拟赛题目的默认比赛计时器：
 * 与比赛绑定，同场切题持续累计，离开/重新打开比赛或刷新页面自动重置。
 */
export default function DefaultContestTimer({ contestKey, problemKey, contestTitle = null }) {
  const state = useSyncExternalStore(
    contestTimerStore.subscribe,
    contestTimerStore.getSnapshot,
    () => SERVER_SNAPSHOT,
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!contestKey) return;
    const timestamp = Date.now();
    contestTimerStore.enterProblem(contestKey, problemKey, timestamp);
    setNow(timestamp);
  }, [contestKey, problemKey]);

  const matched = state && state.contestKey === contestKey ? state : null;
  const isRunning = Boolean(matched?.runningSince != null);

  useEffect(() => {
    if (!isRunning) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isRunning]);

  if (!contestKey) return null;

  const snap = contestTimerSnapshot(matched, now);
  const paused = matched ? !snap.running : false;
  const contestMs = snap.contestElapsedMs;
  const problemMs = problemKey ? (snap.problemTimes[problemKey] || 0) : snap.currentProblemMs;

  return (
    <CompactTimerPopover
      kind="default"
      contestMs={contestMs}
      problemMs={problemMs}
      paused={paused}
      title="默认比赛计时（同场切题累计，重新打开比赛自动重置；点击控制）"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold">
              {contestTitle || '当前比赛计时'}
            </div>
            <div className="text-muted-foreground text-[11px]">
              {paused ? '已暂停' : '计时中'} · 重新打开比赛自动重置
            </div>
          </div>
        </div>

        <div className="bg-muted/50 space-y-1.5 rounded-[6px] p-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground text-xs">当前比赛计时</span>
            <output
              aria-label="当前比赛计时"
              className="font-mono text-sm font-semibold tabular-nums"
            >
              {formatElapsed(contestMs)}
            </output>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground text-xs">当前题目用时</span>
            <output
              aria-label="当前题目用时"
              className="text-muted-foreground font-mono text-xs font-medium tabular-nums"
            >
              {formatElapsed(problemMs)}
            </output>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {paused ? (
            <Button
              type="button"
              size="sm"
              className="flex-1"
              onClick={() => {
                const t = Date.now();
                contestTimerStore.resume(t);
                setNow(t);
              }}
            >
              <Play className="size-3.5" />
              继续计时
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => {
                const t = Date.now();
                contestTimerStore.pause(t);
                setNow(t);
              }}
            >
              <Pause className="size-3.5" />
              暂停计时
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              const t = Date.now();
              contestTimerStore.reset(t);
              setNow(t);
            }}
          >
            <RotateCcw className="size-3.5" />
            重置
          </Button>
        </div>
      </div>
    </CompactTimerPopover>
  );
}
