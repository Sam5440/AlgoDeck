/**
 * LeetCode 风格多面板工作台（Studio）的纯逻辑状态引擎（零 DOM 依赖，可单测）。
 *
 * - 存储键 `ac-studio-layout-v1` 属于设备本地界面状态，不进入 `lib/settings-io.js` 设置导出；
 * - 瞬时全屏态（fullscreenPane）永不持久化，刷新后总是恢复多面板视图；
 * - 拖拽尺寸与列宽钳制严格基于像素最小宽度换算，防止任何面板被挤成不可用状态；
 * - 支持三种视口形态：desktop（≥1200px 三栏）、tablet/foldable（768–1199px 二栏 + AI 抽屉）、mobile（<768px 单面板 + 底部栏）。
 */

export const STUDIO_LAYOUT_KEY = 'ac-studio-layout-v1';
export const STUDIO_LAYOUT_SCHEMA = 1;

export const UI_LAYOUTS = ['studio', 'classic'];
export const DEFAULT_UI_LAYOUT = 'studio';

export const STUDIO_LIMITS = {
  leftMinPx: 260,
  midMinPx: 320,
  rightMinPx: 240,
  minPct: 16,
  maxPct: 68,
  editorMinPct: 22,
  editorMaxPct: 82,
  editorMinPx: 150,
  runnerMinPx: 110,
};

export const STUDIO_DEFAULTS = {
  schema: STUDIO_LAYOUT_SCHEMA,
  cols: { left: 34, right: 24 },
  midSplit: 62,
  collapsed: { left: false, ai: false, runner: false },
  problemTab: 'desc',
  runnerTab: 'samples',
};

export const STUDIO_PRESETS = {
  standard: {
    id: 'standard',
    label: '标准三栏',
    ratio: '34 / 42 / 24',
    cols: { left: 34, right: 24 },
    midSplit: 62,
    collapsed: { left: false, ai: false, runner: false },
  },
  focus: {
    id: 'focus',
    label: '专注刷题',
    ratio: '44 / 56 / 0',
    cols: { left: 44, right: 24 },
    midSplit: 64,
    collapsed: { left: false, ai: true, runner: false },
  },
  pair: {
    id: 'pair',
    label: 'AI 结对',
    ratio: '28 / 42 / 30',
    cols: { left: 28, right: 30 },
    midSplit: 60,
    collapsed: { left: false, ai: false, runner: false },
  },
};

const VALID_PROBLEM_TABS = new Set(['desc', 'meta', 'origin', 'list']);
const VALID_RUNNER_TABS = new Set(['samples', 'terminal', 'problems', 'settings']);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round1 = (value) => Math.round(value * 10) / 10;

export function normalizeUiLayout(value) {
  return value === 'classic' ? 'classic' : DEFAULT_UI_LAYOUT;
}

/** 归一化持久化工作台布局，容忍脏数据 / 旧 schema / 缺失字段。 */
export function normalizeStudioLayout(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const colsSrc = src.cols && typeof src.cols === 'object' ? src.cols : {};
  const colSrc = src.collapsed && typeof src.collapsed === 'object' ? src.collapsed : {};

  let left = Number.isFinite(Number(colsSrc.left)) ? Number(colsSrc.left) : STUDIO_DEFAULTS.cols.left;
  let right = Number.isFinite(Number(colsSrc.right)) ? Number(colsSrc.right) : STUDIO_DEFAULTS.cols.right;
  left = round1(clamp(left, STUDIO_LIMITS.minPct, STUDIO_LIMITS.maxPct));
  right = round1(clamp(right, STUDIO_LIMITS.minPct, STUDIO_LIMITS.maxPct));
  if (left + right > 78) {
    const scale = 78 / (left + right);
    left = round1(left * scale);
    right = round1(right * scale);
  }

  const rawMid = Number.isFinite(Number(src.midSplit)) ? Number(src.midSplit) : STUDIO_DEFAULTS.midSplit;
  const midSplit = round1(clamp(rawMid, STUDIO_LIMITS.editorMinPct, STUDIO_LIMITS.editorMaxPct));

  const collapsed = {
    left: Boolean(colSrc.left),
    ai: Boolean(colSrc.ai),
    runner: Boolean(colSrc.runner),
  };

  const problemTab = VALID_PROBLEM_TABS.has(src.problemTab) ? src.problemTab : STUDIO_DEFAULTS.problemTab;
  const runnerTab = VALID_RUNNER_TABS.has(src.runnerTab) ? src.runnerTab : STUDIO_DEFAULTS.runnerTab;

  return {
    schema: STUDIO_LAYOUT_SCHEMA,
    cols: { left, right },
    midSplit,
    collapsed,
    problemTab,
    runnerTab,
  };
}

/** 根据视口宽度判定设备断点形态（含平板与正方形折叠屏）。 */
export function studioBreakpoint(viewportWidth) {
  const w = Number(viewportWidth) || 1440;
  if (w < 768) return 'mobile';
  if (w < 1200) return 'tablet';
  return 'desktop';
}

/**
 * 拖拽调整左/右列宽（百分比增量），按像素最小宽度安全钳制。
 * @param {object} layout 当前布局
 * @param {'left' | 'right'} side 拖拽侧
 * @param {number} deltaPct 向右拖拽为正的百分比增量
 * @param {number} viewportWidth 工作区总宽度（px）
 * @param {{ hasAi?: boolean }} [options]
 */
export function resizeStudioColumn(layout, side, deltaPct, viewportWidth, { hasAi = true } = {}) {
  const base = normalizeStudioLayout(layout);
  const w = Math.max(640, Number(viewportWidth) || 1440);
  const bp = studioBreakpoint(w);
  const minLeft = Math.max(STUDIO_LIMITS.minPct, (STUDIO_LIMITS.leftMinPx / w) * 100);
  const minMid = Math.max(24, (STUDIO_LIMITS.midMinPx / w) * 100);
  const minRight = Math.max(STUDIO_LIMITS.minPct, (STUDIO_LIMITS.rightMinPx / w) * 100);

  if (side === 'left') {
    const rightOccupied = bp === 'desktop' && hasAi && !base.collapsed.ai ? base.cols.right : 0;
    const maxLeft = Math.max(minLeft, 100 - rightOccupied - minMid);
    const nextLeft = round1(clamp(base.cols.left + deltaPct, minLeft, maxLeft));
    return { ...base, cols: { ...base.cols, left: nextLeft } };
  }

  if (side === 'right') {
    const leftOccupied = base.collapsed.left ? (42 / w) * 100 : base.cols.left;
    const maxRight = Math.max(minRight, 100 - leftOccupied - minMid);
    const nextRight = round1(clamp(base.cols.right - deltaPct, minRight, maxRight));
    return { ...base, cols: { ...base.cols, right: nextRight } };
  }

  return base;
}

/**
 * 拖拽调整中间列上下高度比例（编辑器 vs 测试/终端）。
 */
export function resizeStudioMidRow(layout, deltaPct, colHeight) {
  const base = normalizeStudioLayout(layout);
  const h = Math.max(320, Number(colHeight) || 760);
  const minTop = Math.max(STUDIO_LIMITS.editorMinPct, (STUDIO_LIMITS.editorMinPx / h) * 100);
  const maxTop = Math.min(STUDIO_LIMITS.editorMaxPct, 100 - (STUDIO_LIMITS.runnerMinPx / h) * 100);
  const nextMid = round1(clamp(base.midSplit + deltaPct, minTop, Math.max(minTop, maxTop)));
  return { ...base, midSplit: nextMid };
}

/** 切换模块折叠状态。 */
export function toggleStudioCollapse(layout, key, force) {
  const base = normalizeStudioLayout(layout);
  if (!(key in base.collapsed)) return base;
  const nextVal = typeof force === 'boolean' ? force : !base.collapsed[key];
  return {
    ...base,
    collapsed: { ...base.collapsed, [key]: nextVal },
  };
}

/** 重置单个模块尺寸与折叠态。 */
export function resetStudioPane(layout, paneId) {
  const base = normalizeStudioLayout(layout);
  if (paneId === 'problem' || paneId === 'left') {
    return {
      ...base,
      cols: { ...base.cols, left: STUDIO_DEFAULTS.cols.left },
      collapsed: { ...base.collapsed, left: false },
    };
  }
  if (paneId === 'ai' || paneId === 'right') {
    return {
      ...base,
      cols: { ...base.cols, right: STUDIO_DEFAULTS.cols.right },
      collapsed: { ...base.collapsed, ai: false },
    };
  }
  if (paneId === 'editor' || paneId === 'runner') {
    return {
      ...base,
      midSplit: STUDIO_DEFAULTS.midSplit,
      collapsed: { ...base.collapsed, runner: false },
    };
  }
  return normalizeStudioLayout(STUDIO_DEFAULTS);
}

/** 应用布局预设。 */
export function applyStudioPreset(layout, presetId) {
  const base = normalizeStudioLayout(layout);
  if (presetId === 'reset') return normalizeStudioLayout(STUDIO_DEFAULTS);
  const preset = STUDIO_PRESETS[presetId];
  if (!preset) return base;
  return normalizeStudioLayout({
    ...base,
    cols: { ...preset.cols },
    midSplit: preset.midSplit,
    collapsed: { ...preset.collapsed },
  });
}

/** 计算给定断点与业务能力下的有效列宽与显示模式。 */
export function computeStudioColumns(layout, viewportWidth, { hasAi = true } = {}) {
  const base = normalizeStudioLayout(layout);
  const bp = studioBreakpoint(viewportWidth);
  if (bp === 'mobile') {
    return { breakpoint: bp, showLeft: true, showAiInline: false, leftPct: 100, rightPct: 0 };
  }
  if (bp === 'tablet') {
    const leftPct = base.collapsed.left ? 0 : round1(clamp(Math.max(38, base.cols.left), 30, 56));
    return { breakpoint: bp, showLeft: !base.collapsed.left, showAiInline: false, leftPct, rightPct: 0 };
  }
  return {
    breakpoint: bp,
    showLeft: !base.collapsed.left,
    showAiInline: hasAi && !base.collapsed.ai,
    leftPct: base.collapsed.left ? 0 : base.cols.left,
    rightPct: hasAi && !base.collapsed.ai ? base.cols.right : 0,
  };
}

/** 从浏览器存储安全读取工作台布局。 */
export function loadStudioLayout(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return normalizeStudioLayout(STUDIO_DEFAULTS);
  try {
    const raw = storage.getItem(STUDIO_LAYOUT_KEY);
    if (!raw) return normalizeStudioLayout(STUDIO_DEFAULTS);
    return normalizeStudioLayout(JSON.parse(raw));
  } catch {
    return normalizeStudioLayout(STUDIO_DEFAULTS);
  }
}

/** 将工作台布局安全写入浏览器存储（排除任何瞬时态）。 */
export function saveStudioLayout(layout, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return;
  try {
    const clean = normalizeStudioLayout(layout);
    storage.setItem(STUDIO_LAYOUT_KEY, JSON.stringify(clean));
  } catch {}
}
