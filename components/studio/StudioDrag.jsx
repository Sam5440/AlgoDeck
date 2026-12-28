'use client';

/**
 * Studio 工作台跨模块拖拽与标签投影引擎：
 * - 基于 Pointer Events（越过 6px 阈值后激活），在 Monaco 与跨域 iframe 上均稳定工作；
 * - 模块级拖拽：交换 4 个槽位中的模块（CSS Grid 坐标变更，零组件卸载）；
 * - 标签级拖拽：同面板内重排或跨面板移动功能标签页；
 * - `StudioTabPortal`：将任意功能标签内容无缝投影至其当前宿主面板的 `[data-studio-tab-host]` 容器。
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  CheckSquare,
  CircleX,
  FileText,
  FlaskConical,
  Globe,
  Info,
  List,
  Settings2,
  Sparkles,
  Terminal,
} from 'lucide-react';

export const STUDIO_DRAG_EVENT = 'ac-studio-drag-preview';
export const STUDIO_META_EVENT = 'ac-studio-meta';

export const STUDIO_TAB_META = {
  desc: { label: '题目描述', icon: FileText, iconClass: 'text-primary' },
  meta: { label: '信息与标签', icon: Info },
  origin: { label: '原站提交', icon: Globe },
  list: { label: '题单', icon: List },
  cases: { label: '测试用例', icon: CheckSquare, iconClass: 'text-emerald-600 dark:text-emerald-400' },
  result: { label: '测试结果', icon: Terminal },
  terminal: { label: '交互终端', icon: FlaskConical },
  problems: { label: '诊断', icon: CircleX },
  settings: { label: '设置', icon: Settings2 },
  deepseek: { label: 'DeepSeek', icon: Bot, iconClass: 'text-sky-600 dark:text-sky-400' },
  inline: { label: '站内 AI', icon: Sparkles, iconClass: 'text-violet-600 dark:text-violet-400' },
};

const DRAG_THRESHOLD_PX = 6;

function emitDrag(detail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STUDIO_DRAG_EVENT, { detail }));
}

function suppressNextClick() {
  if (typeof window === 'undefined') return;
  window.__acStudioSuppressClickAt = Date.now();
}

export function shouldSuppressTabClick() {
  if (typeof window === 'undefined') return false;
  return Date.now() - (window.__acStudioSuppressClickAt || 0) < 180;
}

/** 启动模块级交换拖拽（从 Grip 手柄或标题栏空白区域触发）。 */
export function startPaneSwapDrag(event, sourcePane, onSwap) {
  if (event.button !== 0 || !sourcePane) return;
  const startX = event.clientX;
  const startY = event.clientY;
  let active = false;
  let lastTarget = null;

  const cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', cleanup);
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('studio-dragging-pane');
    if (active) emitDrag(null);
  };

  const onKey = (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      cleanup();
    }
  };

  const onMove = (ev) => {
    const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
    if (!active && dist < DRAG_THRESHOLD_PX) return;
    if (!active) {
      active = true;
      document.body.classList.add('studio-dragging-pane');
      suppressNextClick();
    }
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const paneEl = el instanceof Element ? el.closest('[data-studio-pane]') : null;
    const hit = paneEl?.getAttribute('data-studio-pane') || null;
    lastTarget = hit && hit !== sourcePane ? hit : null;
    emitDrag({
      kind: 'pane',
      sourcePane,
      targetPane: lastTarget,
      x: ev.clientX,
      y: ev.clientY,
    });
  };

  const onUp = () => {
    const target = lastTarget;
    const didDrag = active;
    cleanup();
    if (didDrag && target && target !== sourcePane) {
      suppressNextClick();
      onSwap?.(sourcePane, target);
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', cleanup);
  document.addEventListener('keydown', onKey);
}

/** 启动独立标签拖拽（支持同面板重排 + 跨面板移动停靠）。 */
export function startTabMoveDrag(event, tabId, sourcePane, onMoveTab) {
  if (event.button !== 0 || !tabId) return;
  const startX = event.clientX;
  const startY = event.clientY;
  let active = false;
  let dropTarget = null; // { targetPane, beforeTabId, overTabId, side }

  const cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', cleanup);
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('studio-dragging-tab');
    if (active) emitDrag(null);
  };

  const onKey = (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      cleanup();
    }
  };

  const onMove = (ev) => {
    const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
    if (!active && dist < DRAG_THRESHOLD_PX) return;
    if (!active) {
      active = true;
      document.body.classList.add('studio-dragging-tab');
      suppressNextClick();
    }

    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const overTabEl = el instanceof Element ? el.closest('[data-studio-draggable-tab]') : null;
    const paneEl = el instanceof Element ? el.closest('[data-studio-pane]') : null;
    const targetPane = paneEl?.getAttribute('data-studio-pane') || null;

    if (overTabEl && targetPane) {
      const overTabId = overTabEl.getAttribute('data-studio-draggable-tab');
      const rect = overTabEl.getBoundingClientRect();
      const side = ev.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
      let beforeTabId = null;
      if (side === 'before') {
        beforeTabId = overTabId;
      } else {
        let next = overTabEl.nextElementSibling;
        while (next && !next.hasAttribute('data-studio-draggable-tab')) {
          next = next.nextElementSibling;
        }
        beforeTabId = next?.getAttribute('data-studio-draggable-tab') || null;
      }
      dropTarget = { targetPane, beforeTabId, overTabId, side };
    } else if (targetPane) {
      dropTarget = { targetPane, beforeTabId: null, overTabId: null, side: null };
    } else {
      dropTarget = null;
    }

    emitDrag({
      kind: 'tab',
      tabId,
      sourcePane,
      targetPane: dropTarget?.targetPane || null,
      overTabId: dropTarget?.overTabId || null,
      side: dropTarget?.side || null,
      x: ev.clientX,
      y: ev.clientY,
    });
  };

  const onUp = () => {
    const final = dropTarget;
    const didDrag = active;
    cleanup();
    if (didDrag && final?.targetPane) {
      suppressNextClick();
      onMoveTab?.(tabId, final.targetPane, final.beforeTabId);
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', cleanup);
  document.addEventListener('keydown', onKey);
}

/** 订阅当前拖拽预览状态（用于渲染放置高亮与跟随幽灵胶囊）。 */
export function useStudioDragPreview() {
  const [drag, setDrag] = useState(null);
  useEffect(() => {
    const onDrag = (e) => setDrag(e?.detail || null);
    window.addEventListener(STUDIO_DRAG_EVENT, onDrag);
    return () => window.removeEventListener(STUDIO_DRAG_EVENT, onDrag);
  }, []);
  return drag;
}

/** 订阅共享 Studio 标签宿主可用列表与徽标（跨 Portal 同步）。 */
export function useStudioMetaSync() {
  const [meta, setMeta] = useState({ available: {}, badges: {} });
  useEffect(() => {
    const onMeta = (e) => {
      if (e?.detail) setMeta(e.detail);
    };
    window.addEventListener(STUDIO_META_EVENT, onMeta);
    return () => window.removeEventListener(STUDIO_META_EVENT, onMeta);
  }, []);
  return meta;
}

/** 解析目标面板的 `[data-studio-tab-host="<paneId>"]` 容器节点。 */
export function useStudioTabHost(hostPane) {
  const [el, setEl] = useState(null);

  useLayoutEffect(() => {
    if (!hostPane || typeof document === 'undefined') {
      setEl(null);
      return undefined;
    }
    const query = () => document.querySelector(`[data-studio-tab-host="${hostPane}"]`);
    const found = query();
    setEl(found);
    const mo = new MutationObserver(() => {
      const next = query();
      setEl((prev) => (prev === next ? prev : next));
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [hostPane]);

  return el;
}

/**
 * 将某个功能标签的内容投影至它当前所在面板的宿主槽位中：
 * - 首次激活后再挂载（lazy mount），切换走时仅隐藏 `display: none`，保留表单/终端/验证状态；
 * - 拖拽到其他面板时自动切换 portal 目标，无需改变业务组件所有权。
 */
export function StudioTabPortal({ tabId, hostPane, active, lazy = true, className = '', children }) {
  const hostEl = useStudioTabHost(hostPane);
  const visitedRef = useRef(!lazy || active);
  if (active) visitedRef.current = true;

  if (!hostEl || !visitedRef.current) return null;

  return createPortal(
    <div
      data-studio-tab-panel={tabId}
      data-active={active ? 'true' : undefined}
      className={`min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden ${className}`}
      style={{ display: active ? 'flex' : 'none', flexDirection: 'column', height: '100%' }}
    >
      {children}
    </div>,
    hostEl,
  );
}

/** 渲染单个可拖拽功能标签按钮（含图标、动态徽标与插入指示）。 */
export function StudioDraggableTabButton({
  tabId,
  paneId,
  active,
  badgeInfo = null,
  drag = null,
  onActivate,
  onMoveTab,
}) {
  const meta = STUDIO_TAB_META[tabId] || { label: tabId };
  const Icon = meta.icon;
  const label = badgeInfo?.label || meta.label;
  const badge = badgeInfo?.badge;
  const badgeTone = badgeInfo?.tone;
  const dropSide = drag?.kind === 'tab' && drag.overTabId === tabId ? drag.side : null;

  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      data-active={active ? 'true' : undefined}
      data-studio-tab={tabId}
      data-studio-draggable-tab={tabId}
      data-drop-side={dropSide || undefined}
      onPointerDown={(e) => startTabMoveDrag(e, tabId, paneId, onMoveTab)}
      onClick={() => {
        if (shouldSuppressTabClick()) return;
        onActivate?.(tabId);
      }}
      title={`${label}（拖动可排序或移至其他模块）`}
      className="studio-tab-btn cursor-grab active:cursor-grabbing"
    >
      {Icon ? <Icon className={`size-3.5 shrink-0 ${meta.iconClass || ''}`} /> : null}
      <span>{label}</span>
      {badge != null && badge !== '' ? (
        <span
          className={`rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${
            badgeTone === 'ok'
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : badgeTone === 'fail'
                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                : 'bg-muted text-muted-foreground'
          }`}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}
