'use client';

/**
 * Studio 面板通用标题栏：
 * - 展开态采用右侧按钮浮动环绕布局（float: right + flow-root），第 2 行起标签自动占满 100% 宽度，
 *   不再为右侧没有按钮的空区域预留空白；
 * - 实时检测展开后的标签视觉行数：超过 1 行时显示折叠/展开按钮，超过 3 行时默认自动折叠为单行横向滚动，
 *   除非用户手动点击展开；
 * - 折叠态支持鼠标滚轮横向滚动，并自动将当前激活标签滚入视口（只调整内部 scrollLeft，不影响整页滚动）。
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronsDown, ChevronsUp, GripVertical } from 'lucide-react';
import { STUDIO_MODULE_LABELS } from '@/lib/studio-layout.mjs';
import {
  AUTO_COLLAPSE_TAB_ROWS,
  countVisualRows,
  estimateWrappedRows,
  nextTabBarOverride,
  resolveTabBarCollapsed,
} from '@/lib/studio-tab-rows.mjs';
import { startPaneSwapDrag } from './StudioDrag';

const FOLD_THRESHOLD = AUTO_COLLAPSE_TAB_ROWS;

export default function StudioTabHeader({
  paneId,
  enableSwapDrag = true,
  onSwapModules,
  onToggleFullscreen,
  leading = null,
  actions = null,
  hasTabs = true,
  /** 标签集合变化指纹（增删/重排标签时触发重新测行）。 */
  measureKey = '',
  /** 当前激活标签标识（折叠态下切换时自动滚入可视区域）。 */
  activeKey = '',
  children,
}) {
  const headerRef = useRef(null);
  const gripWrapRef = useRef(null);
  const leadingWrapRef = useRef(null);
  const tabsRef = useRef(null);
  const actionsRef = useRef(null);

  const [rowCount, setRowCount] = useState(1);
  const [manualOverride, setManualOverride] = useState(null); // null | 'expanded' | 'collapsed'

  const tabsCollapsed = resolveTabBarCollapsed({
    rowCount,
    threshold: FOLD_THRESHOLD,
    manualOverride,
  });
  const collapsedRef = useRef(tabsCollapsed);
  collapsedRef.current = tabsCollapsed;

  const measureRows = useCallback(() => {
    const header = headerRef.current;
    const tabsEl = tabsRef.current;
    if (!header || !tabsEl) return;

    const cs = getComputedStyle(header);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const containerW = header.clientWidth - padL - padR;
    if (containerW <= 0) return;

    let rows = 1;
    if (!collapsedRef.current) {
      const tops = [];
      for (const child of tabsEl.children) {
        if (!(child instanceof HTMLElement)) continue;
        const rect = child.getBoundingClientRect();
        if (rect.width <= 0 && rect.height <= 0) continue;
        tops.push(rect.top);
      }
      rows = Math.max(1, countVisualRows(tops));
    } else {
      const widths = [];
      const gripRect = gripWrapRef.current?.getBoundingClientRect();
      if (gripRect && gripRect.width > 0) widths.push(gripRect.width);
      if (leadingWrapRef.current) {
        for (const child of leadingWrapRef.current.children) {
          if (!(child instanceof HTMLElement)) continue;
          const r = child.getBoundingClientRect();
          if (r.width > 0) widths.push(r.width);
        }
      }
      for (const child of tabsEl.children) {
        if (!(child instanceof HTMLElement)) continue;
        const r = child.getBoundingClientRect();
        if (r.width > 0) widths.push(r.width);
      }
      const actionsW = (actionsRef.current?.getBoundingClientRect().width || 0) + 6;
      rows = Math.max(
        1,
        estimateWrappedRows({
          itemWidths: widths,
          containerWidth: containerW,
          firstLineReservedWidth: actionsW,
          gap: 3,
        }),
      );
    }

    setRowCount((prev) => (prev === rows ? prev : rows));
    if (rows <= 1) {
      setManualOverride((prev) => (prev === 'collapsed' ? null : prev));
    }
  }, []);

  useLayoutEffect(() => {
    measureRows();
  }, [measureRows, measureKey]);

  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0;
    let lastW = Math.round(header.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const nextW = Math.round(entries[0]?.contentRect?.width ?? header.getBoundingClientRect().width);
      if (Math.abs(nextW - lastW) < 2) return;
      lastW = nextW;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measureRows);
    });
    ro.observe(header);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [measureRows]);

  // 折叠态下自动将激活标签滚入横向容器可视范围
  useEffect(() => {
    if (!tabsCollapsed) return;
    const scroller = tabsRef.current;
    if (!scroller) return;
    const activeEl = scroller.querySelector('[data-active="true"]');
    if (!(activeEl instanceof HTMLElement)) return;
    const sRect = scroller.getBoundingClientRect();
    const aRect = activeEl.getBoundingClientRect();
    if (aRect.left < sRect.left) {
      scroller.scrollLeft -= sRect.left - aRect.left + 8;
    } else if (aRect.right > sRect.right) {
      scroller.scrollLeft += aRect.right - sRect.right + 8;
    }
  }, [tabsCollapsed, activeKey, measureKey]);

  const paneLabel = STUDIO_MODULE_LABELS[paneId] || paneId;
  const showFoldBtn = rowCount > 1 || tabsCollapsed;

  const foldButton = showFoldBtn ? (
    <button
      type="button"
      data-studio-tab-fold={paneId}
      data-collapsed={tabsCollapsed ? 'true' : 'false'}
      aria-expanded={!tabsCollapsed}
      onClick={() => setManualOverride(nextTabBarOverride(tabsCollapsed))}
      title={
        tabsCollapsed
          ? `展开全部标签行（共 ${rowCount} 行；超过 ${FOLD_THRESHOLD} 行默认折叠）`
          : `折叠标签行（当前 ${rowCount} 行）`
      }
      aria-label={tabsCollapsed ? `展开${paneLabel}标签行` : `折叠${paneLabel}标签行`}
      className={`studio-act-btn studio-tab-fold-btn ${tabsCollapsed ? 'studio-tab-fold-btn-collapsed' : ''}`}
    >
      {tabsCollapsed ? (
        <>
          <ChevronsDown className="size-3.5 shrink-0" />
          <span className="text-[10.5px] leading-none font-semibold tabular-nums">{rowCount}行</span>
        </>
      ) : (
        <ChevronsUp className="size-3.5" />
      )}
    </button>
  ) : null;

  const gripButton =
    enableSwapDrag && onSwapModules ? (
      <button
        type="button"
        data-studio-drag-handle={paneId}
        onPointerDown={(e) => {
          e.stopPropagation();
          startPaneSwapDrag(e, paneId, onSwapModules);
        }}
        title={`拖动「${paneLabel}」到其他模块上以交换位置`}
        aria-label={`拖动交换${paneLabel}模块位置`}
        className="studio-grip-btn"
      >
        <GripVertical className="size-3.5" />
      </button>
    ) : null;

  const handleHeaderPointerDown = (e) => {
    if (!enableSwapDrag || !onSwapModules) return;
    if (e.target.closest('button,a,input,select,[data-studio-draggable-tab],[data-studio-file-tab]')) return;
    startPaneSwapDrag(e, paneId, onSwapModules);
  };

  const handleHeaderDoubleClick = (e) => {
    if (!onToggleFullscreen) return;
    if (e.target.closest('button,a,input,select,[data-studio-draggable-tab],[data-studio-file-tab]')) return;
    onToggleFullscreen(paneId);
  };

  const handleWheelScroll = (e) => {
    if (!tabsCollapsed) return;
    const scroller = tabsRef.current;
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      scroller.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  };

  if (tabsCollapsed) {
    return (
      <header
        ref={headerRef}
        data-studio-pane-header={paneId}
        data-tabs-collapsed="true"
        data-tab-rows={rowCount}
        className="studio-pane-header studio-pane-header-collapsed"
        onPointerDown={handleHeaderPointerDown}
        onDoubleClick={handleHeaderDoubleClick}
      >
        {gripButton ? (
          <span ref={gripWrapRef} className="inline-flex shrink-0 items-center">
            {gripButton}
          </span>
        ) : null}
        {leading ? (
          <span ref={leadingWrapRef} className="inline-flex shrink-0 items-center gap-0.5">
            {leading}
          </span>
        ) : null}
        <div
          ref={tabsRef}
          className="studio-pane-tabs-scroll"
          role={hasTabs ? 'tablist' : undefined}
          onWheel={handleWheelScroll}
        >
          {children}
        </div>
        <div ref={actionsRef} className="studio-pane-actions-bar">
          {foldButton}
          {actions}
        </div>
      </header>
    );
  }

  return (
    <header
      ref={headerRef}
      data-studio-pane-header={paneId}
      data-tabs-collapsed="false"
      data-tab-rows={rowCount}
      className="studio-pane-header studio-pane-header-flow"
      onPointerDown={handleHeaderPointerDown}
      onDoubleClick={handleHeaderDoubleClick}
    >
      <div ref={actionsRef} className="studio-pane-actions-float">
        {foldButton}
        {actions}
      </div>
      <div ref={tabsRef} className="studio-pane-tabs studio-pane-tabs-flow" role={hasTabs ? 'tablist' : undefined}>
        {gripButton}
        {leading}
        {children}
      </div>
    </header>
  );
}
