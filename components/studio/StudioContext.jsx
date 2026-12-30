'use client';

/**
 * Studio 工作台上下文：集中管理 4 槽位模块布局、独立标签归属、拖拽 HUD、全屏/恢复、折叠与移动端活跃页签。
 * 持久化数据走 `lib/studio-layout.mjs`（键 `ac-studio-layout-v1`，schema v2）；瞬时全屏态不落盘。
 */

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  applyStudioPreset,
  loadStudioLayout,
  moveStudioTab,
  normalizeStudioLayout,
  privateStudioLayout,
  paneOfTab,
  resetStudioPane,
  resizeStudioColumn,
  resizeStudioMidRow,
  saveStudioLayout,
  setStudioActiveTab,
  slotOfModule,
  STUDIO_DEFAULTS,
  STUDIO_MODULE_LABELS,
  STUDIO_TAB_IDS,
  studioBreakpoint,
  swapStudioModules,
  toggleStudioCollapse,
  toggleStudioSlotCollapse,
} from '@/lib/studio-layout.mjs';
import { toast } from '@/lib/toast';
import { claimStudioClassicTip, dismissStudioClassicTip } from '@/lib/studio-classic-tip.mjs';
import StudioClassicTipModal from './StudioClassicTipModal';
import { STUDIO_META_EVENT, STUDIO_TAB_META } from './StudioDrag';

const StudioContext = createContext(null);

export const STUDIO_EVENT = 'ac-studio-layout-sync';

const DEFAULT_AVAILABLE = [...STUDIO_TAB_IDS];

export function useStudio() {
  return useContext(StudioContext);
}

/** 供跨 Portal 子组件（如 ProblemIdeHost / CompilerDock）读写共享 Studio 几何、标签归属与徽标。 */
export function useStudioSharedGeometry() {
  const [layout, setLayout] = useState(() => normalizeStudioLayout(STUDIO_DEFAULTS));
  const [fullscreenPane, setFullscreenPane] = useState(null);
  const [mobileTab, setMobileTab] = useState('problem');
  const [viewportWidth, setViewportWidth] = useState(1440);
  const [availableTabs, setAvailableTabs] = useState(DEFAULT_AVAILABLE);
  const [tabBadges, setTabBadges] = useState({});

  useEffect(() => {
    setLayout(loadStudioLayout());
    setViewportWidth(window.innerWidth);
    const onResize = () => setViewportWidth(window.innerWidth);
    const onSync = (e) => {
      const detail = e?.detail;
      if (!detail) return;
      if (detail.layout) setLayout(normalizeStudioLayout(detail.layout));
      if ('fullscreenPane' in detail) setFullscreenPane(detail.fullscreenPane);
      if ('mobileTab' in detail) setMobileTab(detail.mobileTab);
      if (typeof detail.viewportWidth === 'number') setViewportWidth(detail.viewportWidth);
    };
    const onMeta = (e) => {
      const detail = e?.detail;
      if (!detail) return;
      if (Array.isArray(detail.availableList)) setAvailableTabs(detail.availableList);
      if (detail.badges) setTabBadges(detail.badges);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener(STUDIO_EVENT, onSync);
    window.addEventListener(STUDIO_META_EVENT, onMeta);
    // 主动请求一次主壳元数据广播（防止 IDE 晚于主壳挂载错过首次同步）
    window.dispatchEvent(new CustomEvent('ac-studio-action', { detail: { type: 'requestMeta' } }));
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener(STUDIO_EVENT, onSync);
      window.removeEventListener(STUDIO_META_EVENT, onMeta);
    };
  }, []);

  const dispatch = useCallback((action) => {
    window.dispatchEvent(new CustomEvent('ac-studio-action', { detail: action }));
  }, []);

  return {
    layout,
    breakpoint: studioBreakpoint(viewportWidth),
    fullscreenPane,
    mobileTab,
    availableTabs,
    tabBadges,
    dispatch,
  };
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
  const [shellTabs, setShellTabs] = useState(['desc', 'meta', 'ai']);
  const [ideTabs, setIdeTabs] = useState(['cases', 'result', 'terminal', 'problems', 'settings']);
  const [shellBadges, setShellBadges] = useState({});
  const [ideBadges, setIdeBadges] = useState({});
  const [classicTipOpen, setClassicTipOpen] = useState(false);
  const classicTipClaimedRef = useRef(false);
  const workspaceRef = useRef(null);
  const lastFsTriggerRef = useRef(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  useEffect(() => {
    const saved = loadStudioLayout();
    setLayout(hasAi ? saved : privateStudioLayout(saved));
    setViewportWidth(window.innerWidth);
    setHydrated(true);
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [hasAi]);

  // 每次打开工作台占用一次提示机会（最多 10 次/设备）；StrictMode 重放 effect 时只计一次
  useEffect(() => {
    if (classicTipClaimedRef.current) return;
    classicTipClaimedRef.current = true;
    if (claimStudioClassicTip()) setClassicTipOpen(true);
  }, []);

  const closeClassicTip = useCallback(() => setClassicTipOpen(false), []);
  const dismissClassicTipPermanently = useCallback(() => {
    dismissStudioClassicTip();
    setClassicTipOpen(false);
  }, []);

  const breakpoint = studioBreakpoint(viewportWidth);

  useEffect(() => {
    setAiDrawerOpen(false);
    setFullscreenPane(null);
  }, [breakpoint]);

  const availableList = useMemo(() => {
    const merged = new Set([...shellTabs, ...ideTabs]);
    return [...merged];
  }, [shellTabs, ideTabs]);

  const tabBadges = useMemo(() => ({ ...shellBadges, ...ideBadges }), [shellBadges, ideBadges]);

  const broadcastMeta = useCallback((list, badges) => {
    window.dispatchEvent(
      new CustomEvent(STUDIO_META_EVENT, {
        detail: { availableList: list, badges },
      }),
    );
  }, []);

  const broadcastGeometry = useCallback(() => {
    window.dispatchEvent(
      new CustomEvent(STUDIO_EVENT, {
        detail: { layout, fullscreenPane, mobileTab, viewportWidth },
      }),
    );
  }, [layout, fullscreenPane, mobileTab, viewportWidth]);

  useLayoutEffect(() => {
    if (hydrated && hasAi) saveStudioLayout(layout);
  }, [layout, hydrated, hasAi]);

  useLayoutEffect(() => {
    if (hydrated) broadcastGeometry();
  }, [hydrated, broadcastGeometry]);

  useLayoutEffect(() => {
    if (!hydrated) return;
    broadcastMeta(availableList, tabBadges);
  }, [availableList, tabBadges, hydrated, broadcastMeta]);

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
    toast.info(paneId === 'all' || paneId === 'reset' ? '已重置全部模块位置与尺寸' : '已恢复该模块默认尺寸');
  }, [patchLayout]);

  const toggleCollapse = useCallback((key, force) => {
    setFullscreenPane(null);
    patchLayout((prev) => toggleStudioCollapse(prev, key, force));
  }, [patchLayout]);

  const toggleSlotCollapse = useCallback((slotId, force) => {
    setFullscreenPane(null);
    if (breakpoint === 'tablet' && slotId === 'right') {
      setAiDrawerOpen(force === false);
      if (force !== false) return;
    }
    patchLayout((prev) => toggleStudioSlotCollapse(prev, slotId, force));
  }, [breakpoint, patchLayout]);

  const swapModules = useCallback((modA, modB) => {
    if (!modA || !modB || modA === modB) return;
    setFullscreenPane(null);
    patchLayout((prev) => swapStudioModules(prev, modA, modB));
    toast.info(`已交换模块位置：${STUDIO_MODULE_LABELS[modA] || modA} ↔ ${STUDIO_MODULE_LABELS[modB] || modB}`);
  }, [patchLayout]);

  const moveTab = useCallback((tabId, targetPane, beforeTabId = null) => {
    if (!tabId || !targetPane) return;
    patchLayout((prev) => {
      const sourcePane = paneOfTab(prev, tabId);
      const next = moveStudioTab(prev, tabId, targetPane, beforeTabId);
      const targetSlot = slotOfModule(next, targetPane);
      const uncollapsed = toggleStudioSlotCollapse(next, targetSlot, false);
      if (sourcePane !== targetPane) {
        const label = STUDIO_TAB_META[tabId]?.label || tabId;
        toast.info(`已将「${label}」移至${STUDIO_MODULE_LABELS[targetPane] || targetPane}`);
      }
      return uncollapsed;
    });
    if (breakpoint === 'mobile') setMobileTab(targetPane);
    if (breakpoint === 'tablet' && slotOfModule(layoutRef.current, targetPane) === 'right') {
      setAiDrawerOpen(true);
    }
  }, [breakpoint, patchLayout]);

  const activateTab = useCallback((paneId, tabId) => {
    patchLayout((prev) => {
      const next = setStudioActiveTab(prev, paneId, tabId);
      const slot = slotOfModule(next, paneId);
      return toggleStudioSlotCollapse(next, slot, false);
    });
  }, [patchLayout]);

  const activateTabAndReveal = useCallback((tabId) => {
    const cur = layoutRef.current;
    const hostPane = paneOfTab(cur, tabId);
    const slot = slotOfModule(cur, hostPane);
    patchLayout((prev) => {
      const p = paneOfTab(prev, tabId);
      const s = slotOfModule(prev, p);
      return toggleStudioSlotCollapse(setStudioActiveTab(prev, p, tabId), s, false);
    });
    if (breakpoint === 'mobile') setMobileTab(hostPane);
    else if (breakpoint === 'tablet') setAiDrawerOpen(slot === 'right');
  }, [breakpoint, patchLayout]);

  const applyPreset = useCallback((presetId) => {
    setFullscreenPane(null);
    setAiDrawerOpen(false);
    patchLayout((prev) => applyStudioPreset(prev, presetId));
    toast.info(presetId === 'reset' ? '已重置全部模块位置、标签与尺寸' : '已切换工作台布局预设');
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

  // 监听来自跨 Portal 子模块（IDE 编辑器/终端卡片 / 模拟赛）的动作与状态请求
  useEffect(() => {
    const onAction = (e) => {
      const act = e?.detail;
      if (!act) return;
      if (act.type === 'fullscreen') toggleFullscreen(act.paneId);
      else if (act.type === 'reset') resetPane(act.paneId);
      else if (act.type === 'collapse') toggleCollapse(act.key, act.force);
      else if (act.type === 'collapseSlot') toggleSlotCollapse(act.slotId, act.force);
      else if (act.type === 'swapModules') swapModules(act.sourcePane, act.targetPane);
      else if (act.type === 'moveTab') moveTab(act.tabId, act.targetPane, act.beforeTabId ?? null);
      else if (act.type === 'activateTab') activateTab(act.paneId, act.tabId);
      else if (act.type === 'activateTabAndReveal') activateTabAndReveal(act.tabId);
      else if (act.type === 'midSplit') patchLayout((prev) => ({ ...prev, midSplit: act.value }));
      else if (act.type === 'resizeRow') {
        patchLayout((prev) => resizeStudioMidRow(prev, act.deltaPct, act.colHeight));
      } else if (act.type === 'hud') {
        setHud(act.hud);
      } else if (act.type === 'mobileTab') {
        setMobileTab(act.tab);
      } else if (act.type === 'registerIdeTabs' && Array.isArray(act.tabs)) {
        setIdeTabs(act.tabs);
      } else if (act.type === 'setIdeBadges' && act.badges) {
        setIdeBadges(act.badges);
      } else if (act.type === 'requestMeta') {
        broadcastGeometry();
        broadcastMeta(availableList, tabBadges);
      }
    };
    window.addEventListener('ac-studio-action', onAction);
    return () => window.removeEventListener('ac-studio-action', onAction);
  }, [
    toggleFullscreen,
    resetPane,
    toggleCollapse,
    toggleSlotCollapse,
    swapModules,
    moveTab,
    activateTab,
    activateTabAndReveal,
    patchLayout,
    broadcastGeometry,
    broadcastMeta,
    availableList,
    tabBadges,
  ]);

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
          text: `${side === 'left' ? '左侧' : '右侧'} ${Math.round(pct)}% · ${px}px`,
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
      availableList,
      tabBadges,
      setShellTabs,
      setShellBadges,
      patchLayout,
      toggleFullscreen,
      resetPane,
      toggleCollapse,
      toggleSlotCollapse,
      swapModules,
      moveTab,
      activateTab,
      activateTabAndReveal,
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
      availableList,
      tabBadges,
      patchLayout,
      toggleFullscreen,
      resetPane,
      toggleCollapse,
      toggleSlotCollapse,
      swapModules,
      moveTab,
      activateTab,
      activateTabAndReveal,
      applyPreset,
      startDragCol,
      nudgeCol,
    ],
  );

  return (
    <StudioContext.Provider value={value}>
      {children}
      {classicTipOpen && (
        <StudioClassicTipModal
          onClose={closeClassicTip}
          onDismissPermanently={dismissClassicTipPermanently}
        />
      )}
    </StudioContext.Provider>
  );
}
