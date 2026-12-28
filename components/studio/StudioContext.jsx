'use client';

/**
 * Studio 工作台上下文：集中管理多面板尺寸、拖拽 HUD、全屏/恢复、折叠与移动端活跃页签。
 * 持久化数据走 `lib/studio-layout.mjs`（键 `ac-studio-layout-v1`）；瞬时全屏态不落盘。
 */

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  applyStudioPreset,
  loadStudioLayout,
  normalizeStudioLayout,
  resetStudioPane,
  resizeStudioColumn,
  resizeStudioMidRow,
  saveStudioLayout,
  STUDIO_DEFAULTS,
  studioBreakpoint,
  toggleStudioCollapse,
} from '@/lib/studio-layout.mjs';
import { toast } from '@/lib/toast';

const StudioContext = createContext(null);

export const STUDIO_EVENT = 'ac-studio-layout-sync';

export function useStudio() {
  return useContext(StudioContext);
}

/** 供跨 Portal 子组件（如 ProblemIdeHost / CompilerDock）读写共享 Studio 几何的轻量钩子。 */
export function useStudioSharedGeometry() {
  const [layout, setLayout] = useState(() => normalizeStudioLayout(STUDIO_DEFAULTS));
  const [fullscreenPane, setFullscreenPane] = useState(null);
  const [mobileTab, setMobileTab] = useState('problem');

  useEffect(() => {
    setLayout(loadStudioLayout());
    const onSync = (e) => {
      const detail = e?.detail;
      if (!detail) return;
      if (detail.layout) setLayout(normalizeStudioLayout(detail.layout));
      if ('fullscreenPane' in detail) setFullscreenPane(detail.fullscreenPane);
      if ('mobileTab' in detail) setMobileTab(detail.mobileTab);
    };
    window.addEventListener(STUDIO_EVENT, onSync);
    return () => window.removeEventListener(STUDIO_EVENT, onSync);
  }, []);

  const dispatch = useCallback((action) => {
    window.dispatchEvent(new CustomEvent('ac-studio-action', { detail: action }));
  }, []);

  return { layout, fullscreenPane, mobileTab, dispatch };
}

export function StudioProvider({ children, hasAi = true }) {
  const [layout, setLayout] = useState(() => normalizeStudioLayout(STUDIO_DEFAULTS));
  const [hydrated, setHydrated] = useState(false);
  const [fullscreenPane, setFullscreenPane] = useState(null);
  const [mobileTab, setMobileTab] = useState('problem'); // problem | editor | runner | ai
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(1440);
  const [hud, setHud] = useState(null); // { x, y, text } | null
  const [dragging, setDragging] = useState(null); // 'left' | 'right' | 'row' | null
  const workspaceRef = useRef(null);
  const lastFsTriggerRef = useRef(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  useEffect(() => {
    setLayout(loadStudioLayout());
    setViewportWidth(window.innerWidth);
    setHydrated(true);
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useLayoutEffect(() => {
    if (!hydrated) return;
    saveStudioLayout(layout);
    window.dispatchEvent(
      new CustomEvent(STUDIO_EVENT, {
        detail: { layout, fullscreenPane, mobileTab },
      }),
    );
  }, [layout, fullscreenPane, mobileTab, hydrated]);

  const breakpoint = studioBreakpoint(viewportWidth);

  const patchLayout = useCallback((updater) => {
    setLayout((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      return normalizeStudioLayout(next);
    });
  }, []);

  const toggleFullscreen = useCallback((paneId, triggerEl) => {
    setFullscreenPane((prev) => {
      if (prev === paneId) {
        requestAnimationFrame(() => lastFsTriggerRef.current?.focus?.());
        return null;
      }
      lastFsTriggerRef.current = triggerEl || document.activeElement;
      return paneId;
    });
  }, []);

  const resetPane = useCallback((paneId) => {
    setFullscreenPane((prev) => (prev === paneId ? null : prev));
    patchLayout((prev) => resetStudioPane(prev, paneId));
    toast.info('已恢复该模块默认尺寸');
  }, [patchLayout]);

  const toggleCollapse = useCallback((key, force) => {
    setFullscreenPane(null);
    patchLayout((prev) => toggleStudioCollapse(prev, key, force));
  }, [patchLayout]);

  const applyPreset = useCallback((presetId) => {
    setFullscreenPane(null);
    patchLayout((prev) => applyStudioPreset(prev, presetId));
    toast.info(presetId === 'reset' ? '已重置全部模块尺寸' : '已切换工作台布局预设');
  }, [patchLayout]);

  // Esc 退出全屏（不拦截弹窗 / 下拉菜单 / Monaco 内部弹层）
  useEffect(() => {
    if (!fullscreenPane) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('dialog,[role="dialog"],[role="menu"],[role="listbox"],.find-widget')) return;
      e.preventDefault();
      setFullscreenPane(null);
      requestAnimationFrame(() => lastFsTriggerRef.current?.focus?.());
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [fullscreenPane]);

  // 监听来自跨 Portal 子模块（IDE 编辑器/终端卡片）的动作请求
  useEffect(() => {
    const onAction = (e) => {
      const act = e?.detail;
      if (!act) return;
      if (act.type === 'fullscreen') toggleFullscreen(act.paneId);
      else if (act.type === 'reset') resetPane(act.paneId);
      else if (act.type === 'collapse') toggleCollapse(act.key, act.force);
      else if (act.type === 'midSplit') patchLayout((prev) => ({ ...prev, midSplit: act.value }));
      else if (act.type === 'resizeRow') {
        patchLayout((prev) => resizeStudioMidRow(prev, act.deltaPct, act.colHeight));
      } else if (act.type === 'hud') {
        setHud(act.hud);
      } else if (act.type === 'mobileTab') {
        setMobileTab(act.tab);
      }
    };
    window.addEventListener('ac-studio-action', onAction);
    return () => window.removeEventListener('ac-studio-action', onAction);
  }, [toggleFullscreen, resetPane, toggleCollapse, patchLayout]);

  const startDragCol = useCallback(
    (side) => (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const ws = workspaceRef.current?.getBoundingClientRect();
      if (!ws || ws.width <= 0) return;
      const startX = e.clientX;
      const startLayout = layoutRef.current;
      setDragging(side);
      document.body.classList.add('studio-resizing');

      const onMove = (ev) => {
        const dxPct = ((ev.clientX - startX) / ws.width) * 100;
        const next = resizeStudioColumn(startLayout, side, dxPct, ws.width, { hasAi });
        setLayout(next);
        const pct = side === 'left' ? next.cols.left : next.cols.right;
        const px = Math.round((pct / 100) * ws.width);
        setHud({
          x: ev.clientX,
          y: ev.clientY,
          text: `${side === 'left' ? '左侧' : 'AI 栏'} ${Math.round(pct)}% · ${px}px`,
        });
      };

      const onUp = () => {
        setDragging(null);
        setHud(null);
        document.body.classList.remove('studio-resizing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [hasAi],
  );

  const nudgeCol = useCallback(
    (side, deltaPct) => {
      const ws = workspaceRef.current?.getBoundingClientRect();
      patchLayout((prev) => resizeStudioColumn(prev, side, deltaPct, ws?.width || window.innerWidth, { hasAi }));
    },
    [hasAi, patchLayout],
  );

  const value = useMemo(
    () => ({
      layout,
      hydrated,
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
      applyPreset,
      startDragCol,
      nudgeCol,
    }),
    [
      layout,
      hydrated,
      breakpoint,
      hasAi,
      fullscreenPane,
      mobileTab,
      aiDrawerOpen,
      dragging,
      hud,
      patchLayout,
      toggleFullscreen,
      resetPane,
      toggleCollapse,
      applyPreset,
      startDragCol,
      nudgeCol,
    ],
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}
