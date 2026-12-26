'use client';

/**
 * 题目页 IDE 全屏时的「题面悬浮窗」。
 *
 * 复用站点 StatementBody 渲染当前题目题面；可拖动标题栏移动、拖动右下角缩放，
 * 在页面内全屏与浏览器全屏（题面悬浮布局）下都以固定层级浮在 IDE 上方。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripHorizontal, X } from 'lucide-react';

import StatementBody from '@/components/StatementBody';
import { pairSegments } from '@/lib/statement-segments';

const MIN_W = 300;
const MIN_H = 160;
const MARGIN = 12;

function viewportFrame() {
  const width = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const height = typeof window === 'undefined' ? 800 : window.innerHeight;
  const w = Math.min(440, Math.max(MIN_W, width - MARGIN * 2));
  const h = Math.min(620, Math.max(240, height - 96));
  // 默认靠右停放，避免一进入全屏就遮住编辑器左侧的代码行；用户仍可自由拖动。
  return { x: Math.max(MARGIN, width - w - MARGIN), y: Math.min(68, Math.max(MARGIN, height - h - MARGIN)), w, h };
}

function clampFrame(frame) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const w = Math.min(Math.max(MIN_W, frame.w), Math.max(MIN_W, width - MARGIN * 2));
  const h = Math.min(Math.max(MIN_H, frame.h), Math.max(MIN_H, height - MARGIN * 2));
  const x = Math.min(Math.max(MARGIN, frame.x), Math.max(MARGIN, width - w - MARGIN));
  const y = Math.min(Math.max(MARGIN, frame.y), Math.max(MARGIN, height - h - MARGIN));
  return { x, y, w, h };
}

export default function ProblemFloatWindow({ problem, title, onClose }) {
  const [frame, setFrame] = useState(viewportFrame);
  const [collapsed, setCollapsed] = useState(false);
  const dragRef = useRef(null);
  const resizeRef = useRef(null);

  useEffect(() => {
    const onResize = () => setFrame((prev) => clampFrame(prev));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const segments = useMemo(
    () => (problem?.statementMd ? pairSegments(problem.statementMd, problem.statementZhMd) : []),
    [problem],
  );

  const beginDrag = (event) => {
    if (event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      frame,
    };
    event.currentTarget.addEventListener('pointermove', onDragMove);
    event.currentTarget.addEventListener('pointerup', endDrag);
    event.currentTarget.addEventListener('pointercancel', endDrag);
  };

  const onDragMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    setFrame(clampFrame({ ...drag.frame, x: drag.frame.x + dx, y: drag.frame.y + dy }));
  };

  const endDrag = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    event.currentTarget.removeEventListener('pointermove', onDragMove);
    event.currentTarget.removeEventListener('pointerup', endDrag);
    event.currentTarget.removeEventListener('pointercancel', endDrag);
  };

  const beginResize = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      frame,
    };
    event.currentTarget.addEventListener('pointermove', onResizeMove);
    event.currentTarget.addEventListener('pointerup', endResize);
    event.currentTarget.addEventListener('pointercancel', endResize);
  };

  const onResizeMove = (event) => {
    const start = resizeRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.startX;
    const dy = event.clientY - start.startY;
    setFrame(clampFrame({ ...start.frame, w: start.frame.w + dx, h: start.frame.h + dy }));
  };

  const endResize = (event) => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    event.currentTarget.removeEventListener('pointermove', onResizeMove);
    event.currentTarget.removeEventListener('pointerup', endResize);
    event.currentTarget.removeEventListener('pointercancel', endResize);
  };

  const heading = problem?.titleZh || problem?.title || title || '';
  const platform = problem?.platform;
  const offlineOnly = platform === 'private';

  return (
    <aside
      role="dialog"
      aria-label="题面悬浮窗"
      data-problem-float-window=""
      className="bg-card text-card-foreground border-border fixed z-[64] flex flex-col overflow-hidden rounded-xl border shadow-2xl"
      style={{
        left: frame.x,
        top: frame.y,
        width: frame.w,
        height: collapsed ? undefined : frame.h,
      }}
    >
      <header
        onPointerDown={beginDrag}
        className="bg-muted/55 border-border flex shrink-0 cursor-move touch-none items-center gap-1.5 border-b px-2.5 py-2 select-none"
      >
        <GripHorizontal className="text-muted-foreground size-4 shrink-0" strokeWidth={1.6} />
        <span className="text-muted-foreground shrink-0 text-[11px] font-medium">题面悬浮窗</span>
        <span className="min-w-0 flex-1 truncate text-xs">
          {problem?.index ? `${problem.index}. ` : ''}
          {heading}
        </span>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          title={collapsed ? '展开题面悬浮窗' : '收起题面悬浮窗'}
          data-tip={collapsed ? '展开题面悬浮窗' : '收起题面悬浮窗'}
          aria-label={collapsed ? '展开题面悬浮窗' : '收起题面悬浮窗'}
          className="hover:bg-accent grid size-6 shrink-0 place-items-center rounded-md"
        >
          {collapsed ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={onClose}
          title="退出全屏并返回分栏"
          data-tip="退出全屏并返回分栏"
          aria-label="退出全屏并返回分栏"
          className="hover:bg-accent grid size-6 shrink-0 place-items-center rounded-md"
        >
          <X className="size-3.5" />
        </button>
      </header>
      {!collapsed && (
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {heading && (
            <h2 className="mb-1 text-[15px] leading-6 font-semibold break-words">
              {problem?.index ? <span className="mr-1.5 font-mono text-xs opacity-70">{problem.index}</span> : null}
              {heading}
            </h2>
          )}
          {problem?.timeLimitMs || problem?.memoryLimitMb ? (
            <p className="text-muted-foreground mb-3 text-[11px] opacity-80">
              {problem?.timeLimitMs ? `时间 ${problem.timeLimitMs / 1000}s` : ''}
              {problem?.memoryLimitMb ? `${problem?.timeLimitMs ? ' · ' : ''}内存 ${problem.memoryLimitMb}MB` : ''}
            </p>
          ) : null}
          {problem?.statementMd ? (
            <div className="text-[13px]">
              <StatementBody
                code={problem.id}
                platform={platform}
                segments={segments}
                title={problem.title}
                titleZh={problem.titleZh}
                zhModel={problem.translateModel}
                offlineOnly={offlineOnly}
              />
            </div>
          ) : (
            <p className="text-muted-foreground text-xs leading-5">
              该题题面尚未抓取成功，可退出全屏后在原题页面查看。
            </p>
          )}
        </div>
      )}
      {!collapsed && (
        <div
          aria-hidden="true"
          onPointerDown={beginResize}
          className="absolute right-0 bottom-0 size-4 cursor-nwse-resize touch-none"
        >
          <span className="border-muted-foreground/50 absolute right-1 bottom-1 size-2 rounded-sm border-r-2 border-b-2" />
        </div>
      )}
    </aside>
  );
}
