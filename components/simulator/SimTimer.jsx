'use client';

import { useEffect, useState } from 'react';
import { Flag, Pause, Play, RotateCcw } from 'lucide-react';
import { CompactTimerPopover } from '@/components/studio/StudioContestTimer';
import { Button } from '@/components/ui/button';
import { clockSnapshot, formatElapsed } from '@/lib/sim-contest.mjs';

export default function SimTimer({ contest, update, problemKey = null, variant = 'full' }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const clock = clockSnapshot(contest, now);
  useEffect(() => {
    if (clock.expired && contest.runningSince) update((old) => ({ ...old, ...clockSnapshot(old, Date.now()), runningSince: null, activeProblemSince: null }));
  }, [clock.expired, contest.runningSince, update]);
  const start = () => update((old) => {
    const time = Date.now();
    return { ...old, startedAt: old.startedAt || time, runningSince: time, activeProblemSince: old.activeProblem ? time : null };
  });
  const pause = () => update((old) => ({ ...old, ...clockSnapshot(old, Date.now()), runningSince: null, activeProblemSince: null }));
  const reset = () => {
    if (!window.confirm('重置本场比赛和各题计时及完成状态？')) return;
    update((old) => ({ ...old, elapsedMs: 0, runningSince: null, startedAt: null, activeProblem: null, activeProblemSince: null, problemTimes: {}, completed: {} }));
  };
  const activate = () => update((old) => {
    const time = Date.now();
    const snapshot = clockSnapshot(old, time);
    if (!old.runningSince || snapshot.expired) return old;
    const activeProblem = old.activeProblem === problemKey ? null : problemKey;
    return { ...old, problemTimes: snapshot.problemTimes, activeProblem, activeProblemSince: activeProblem ? time : null };
  });
  const complete = () => update((old) => {
    const time = Date.now();
    const snapshot = clockSnapshot(old, time);
    return { ...old, problemTimes: snapshot.problemTimes, activeProblem: old.activeProblem === problemKey ? null : old.activeProblem, activeProblemSince: old.activeProblem === problemKey ? null : old.activeProblemSince && old.runningSince ? time : old.activeProblemSince, completed: { ...old.completed, [problemKey]: !old.completed?.[problemKey] } };
  });

  if (variant === 'compact') {
    const problemMs = problemKey ? (clock.problemTimes[problemKey] || 0) : 0;
    const isRunning = Boolean(contest.runningSince);
    const statusText = clock.expired
      ? '时间到'
      : isRunning
        ? (contest.minutes > 0 ? `剩余 ${formatElapsed(contest.minutes * 60000 - clock.elapsedMs)}` : '计时中')
        : (clock.elapsedMs ? '已暂停' : '未开始');

    return (
      <CompactTimerPopover
        kind="sim"
        contestMs={clock.elapsedMs}
        problemMs={problemMs}
        paused={!isRunning}
        expired={clock.expired}
        title={`模拟赛计时（${statusText}，点击展开计时控制）`}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold">
                模拟赛计时{contest.minutes ? ` · 限时 ${contest.minutes} 分钟` : ''}
              </div>
              <div className="text-muted-foreground text-[11px]">{statusText}</div>
            </div>
            {problemKey && contest.completed?.[problemKey] && (
              <span className="shrink-0 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                已完成
              </span>
            )}
          </div>

          <div className="bg-muted/50 space-y-1.5 rounded-[6px] p-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-muted-foreground text-xs">当前比赛计时</span>
              <output aria-label="比赛计时" className="font-mono text-sm font-semibold tabular-nums">
                {formatElapsed(clock.elapsedMs)}
              </output>
            </div>
            {problemKey && (
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-muted-foreground text-xs">当前题目用时</span>
                <output aria-label="当前题目用时" className="text-muted-foreground font-mono text-xs font-medium tabular-nums">
                  {formatElapsed(problemMs)}
                </output>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              {!contest.runningSince ? (
                <Button size="sm" className="flex-1" disabled={clock.expired || !contest.problems.length} onClick={start}>
                  <Play className="size-3.5" />
                  {clock.elapsedMs ? '继续比赛' : '开始比赛'}
                </Button>
              ) : (
                <Button size="sm" variant="outline" className="flex-1" onClick={pause}>
                  <Pause className="size-3.5" />
                  暂停计时
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={reset}>
                <RotateCcw className="size-3.5" />
                重置
              </Button>
            </div>

            {problemKey && (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  disabled={!contest.runningSince || clock.expired}
                  onClick={activate}
                >
                  {contest.activeProblem === problemKey ? '暂停本题' : '开始本题'}
                </Button>
                <Button size="sm" variant="ghost" className="flex-1" onClick={complete}>
                  <Flag className="size-3.5" />
                  {contest.completed?.[problemKey] ? '撤销完成' : '标记完成'}
                </Button>
              </div>
            )}
          </div>
        </div>
      </CompactTimerPopover>
    );
  }

  return <section aria-label="比赛计时器" className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 sm:px-4">
    <div><span className="text-muted-foreground block text-xs">比赛计时{contest.minutes ? ` · 限时 ${contest.minutes} 分钟` : ''}</span><output aria-label="比赛计时" className="font-mono text-xl font-semibold tabular-nums">{formatElapsed(clock.elapsedMs)}</output></div>
    {contest.minutes > 0 && <span className="text-muted-foreground text-xs">{clock.expired ? '时间到' : `剩余 ${formatElapsed(contest.minutes * 60000 - clock.elapsedMs)}`}</span>}
    {!contest.runningSince ? <Button size="sm" disabled={clock.expired || !contest.problems.length} onClick={start}><Play className="size-3.5" />{clock.elapsedMs ? '继续比赛' : '开始比赛'}</Button> : <Button size="sm" variant="outline" onClick={pause}><Pause className="size-3.5" />暂停计时</Button>}
    <Button size="sm" variant="ghost" onClick={reset}><RotateCcw className="size-3.5" />重置</Button>
    {problemKey && <div className="flex flex-wrap items-center gap-2 sm:ml-auto"><span className="text-muted-foreground text-xs">本题 <span className="font-mono tabular-nums">{formatElapsed(clock.problemTimes[problemKey] || 0)}</span></span><Button size="sm" variant="outline" disabled={!contest.runningSince || clock.expired} onClick={activate}>{contest.activeProblem === problemKey ? '暂停本题' : '开始本题'}</Button><Button size="sm" variant="ghost" onClick={complete}><Flag className="size-3.5" />{contest.completed?.[problemKey] ? '撤销完成' : '标记完成'}</Button></div>}
  </section>;
}
