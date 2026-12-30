/**
 * LeetCode 风格多面板工作台（Studio）的纯逻辑状态引擎（零 DOM 依赖，可单测）。
 *
 * - 存储键 `ac-studio-layout-v1` 属于设备本地界面状态，不进入 `lib/settings-io.js` 设置导出；
 * - 瞬时全屏态（fullscreenPane）永不持久化，刷新后总是恢复多面板视图；
 * - 拖拽尺寸与列宽钳制严格基于像素最小宽度换算，防止任何面板被挤成不可用状态；
 * - schema v2 支持 4 个核心模块（problem / editor / runner / ai）在 4 个槽位
 *   （left / midTop / midBottom / right）之间自由拖拽交换位置，且所有功能标签页
 *   （题目描述 / 信息 / 原站 / 题单 / 测试用例 / 测试结果 / 终端 / 诊断 / 设置 / AI 助手）
 *   支持跨面板拖拽移动与同栏重排；兼容旧版 v1 数据及旧版拆分 AI 标签（deepseek/inline）自动迁移。
 */

export const STUDIO_LAYOUT_KEY = 'ac-studio-layout-v1';
export const STUDIO_LAYOUT_SCHEMA = 2;

export const UI_LAYOUTS = ['studio', 'classic'];
export const DEFAULT_UI_LAYOUT = 'studio';

export const STUDIO_SLOTS = ['left', 'midTop', 'midBottom', 'right'];
export const STUDIO_MODULES = ['problem', 'editor', 'runner', 'ai'];

export const STUDIO_MODULE_LABELS = {
  problem: '题目描述',
  editor: '代码',
  runner: '测试用例',
  ai: 'AI 助手',
};

export const STUDIO_DEFAULT_SLOTS = {
  left: 'problem',
  midTop: 'editor',
  midBottom: 'runner',
  right: 'ai',
};

/** 全部可独立拖拽的功能标签页目录（代码文件标签固定留在 editor 模块的 code 视图中）。 */
export const STUDIO_TABS = [
  { id: 'desc', label: '题目描述', defaultPane: 'problem' },
  { id: 'meta', label: '信息与标签', defaultPane: 'problem' },
  { id: 'origin', label: '原站提交', defaultPane: 'problem' },
  { id: 'list', label: '题单', defaultPane: 'problem' },
  { id: 'cases', label: '测试用例', defaultPane: 'runner' },
  { id: 'result', label: '测试结果', defaultPane: 'runner' },
  { id: 'terminal', label: '交互终端', defaultPane: 'runner' },
  { id: 'problems', label: '诊断', defaultPane: 'runner' },
  { id: 'settings', label: '设置', defaultPane: 'runner' },
  { id: 'ai', label: 'AI 助手', defaultPane: 'ai' },
];

export const STUDIO_TAB_IDS = STUDIO_TABS.map((t) => t.id);
const STUDIO_TAB_SET = new Set(STUDIO_TAB_IDS);
const LEGACY_AI_TABS = new Set(['deepseek', 'inline']);
const STUDIO_MODULE_SET = new Set(STUDIO_MODULES);
const STUDIO_SLOT_SET = new Set(STUDIO_SLOTS);

export const STUDIO_DEFAULT_TAB_ORDER = {
  problem: ['desc', 'meta', 'origin', 'list'],
  editor: [],
  runner: ['cases', 'result', 'terminal', 'problems', 'settings'],
  ai: ['ai'],
};

export const STUDIO_DEFAULT_ACTIVE_TABS = {
  problem: 'desc',
  editor: 'code',
  runner: 'cases',
  ai: 'ai',
};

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
  collapsedSlots: { left: false, midTop: false, midBottom: false, right: false },
  slots: { ...STUDIO_DEFAULT_SLOTS },
  tabOrder: {
    problem: [...STUDIO_DEFAULT_TAB_ORDER.problem],
    editor: [...STUDIO_DEFAULT_TAB_ORDER.editor],
    runner: [...STUDIO_DEFAULT_TAB_ORDER.runner],
    ai: [...STUDIO_DEFAULT_TAB_ORDER.ai],
  },
  activeTabs: { ...STUDIO_DEFAULT_ACTIVE_TABS },
  problemTab: 'desc',
  runnerTab: 'cases',
};

export const STUDIO_PRESETS = {
  standard: {
    id: 'standard',
    label: '标准三栏',
    ratio: '34 / 42 / 24',
    cols: { left: 34, right: 24 },
    midSplit: 62,
    collapsed: { left: false, ai: false, runner: false },
    collapsedSlots: { left: false, midTop: false, midBottom: false, right: false },
  },
  focus: {
    id: 'focus',
    label: '专注刷题',
    ratio: '44 / 56 / 0',
    cols: { left: 44, right: 24 },
    midSplit: 64,
    collapsed: { left: false, ai: true, runner: false },
    collapsedSlots: { left: false, midTop: false, midBottom: false, right: true },
  },
  pair: {
    id: 'pair',
    label: 'AI 结对',
    ratio: '28 / 42 / 30',
    cols: { left: 28, right: 30 },
    midSplit: 60,
    collapsed: { left: false, ai: false, runner: false },
    collapsedSlots: { left: false, midTop: false, midBottom: false, right: false },
  },
};

const VALID_PROBLEM_TABS = new Set(['desc', 'meta', 'origin', 'list']);
const VALID_RUNNER_TABS = new Set(['samples', 'cases', 'result', 'terminal', 'problems', 'settings']);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round1 = (value) => Math.round(value * 10) / 10;

export function normalizeUiLayout(value) {
  return value === 'classic' ? 'classic' : DEFAULT_UI_LAYOUT;
}

/** 归一化 4 槽位模块映射，确保始终为 STUDIO_MODULES 的双射。 */
function normalizeSlots(rawSlots) {
  const src = rawSlots && typeof rawSlots === 'object' ? rawSlots : {};
  const result = {};
  const used = new Set();

  for (const slot of STUDIO_SLOTS) {
    const mod = src[slot];
    if (STUDIO_MODULE_SET.has(mod) && !used.has(mod)) {
      result[slot] = mod;
      used.add(mod);
    }
  }
  const missingMods = STUDIO_MODULES.filter((m) => !used.has(m));
  for (const slot of STUDIO_SLOTS) {
    if (!result[slot]) {
      const preferred = STUDIO_DEFAULT_SLOTS[slot];
      if (missingMods.includes(preferred)) {
        result[slot] = preferred;
        missingMods.splice(missingMods.indexOf(preferred), 1);
      } else {
        result[slot] = missingMods.shift();
      }
    }
  }
  return result;
}

function mapLegacyTabId(tabId) {
  return LEGACY_AI_TABS.has(tabId) ? 'ai' : tabId;
}

/** 归一化各面板下的标签归属与顺序，确保每个功能标签仅属于一个面板（兼容旧版 deepseek/inline 合并为 ai）。 */
function normalizeTabOrder(rawOrder) {
  const src = rawOrder && typeof rawOrder === 'object' ? rawOrder : {};
  const order = { problem: [], editor: [], runner: [], ai: [] };
  const placed = new Set();

  for (const pane of STUDIO_MODULES) {
    const list = Array.isArray(src[pane]) ? src[pane] : [];
    for (const rawTabId of list) {
      const tabId = mapLegacyTabId(rawTabId);
      if (STUDIO_TAB_SET.has(tabId) && !placed.has(tabId)) {
        order[pane].push(tabId);
        placed.add(tabId);
      }
    }
  }

  for (const tab of STUDIO_TABS) {
    if (!placed.has(tab.id)) {
      order[tab.defaultPane].push(tab.id);
      placed.add(tab.id);
    }
  }
  return order;
}

function mapLegacyRunnerTab(value) {
  if (value === 'samples') return 'cases';
  if (VALID_RUNNER_TABS.has(value)) return value;
  return 'cases';
}

/** 归一化持久化工作台布局，容忍脏数据 / 旧 schema v1 / 缺失字段。 */
export function normalizeStudioLayout(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const colsSrc = src.cols && typeof src.cols === 'object' ? src.cols : {};
  const colSrc = src.collapsed && typeof src.collapsed === 'object' ? src.collapsed : {};
  const slotColSrc = src.collapsedSlots && typeof src.collapsedSlots === 'object' ? src.collapsedSlots : null;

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

  const slots = normalizeSlots(src.slots);
  const tabOrder = normalizeTabOrder(src.tabOrder);

  const collapsedSlots = slotColSrc
    ? {
        left: Boolean(slotColSrc.left),
        midTop: Boolean(slotColSrc.midTop),
        midBottom: Boolean(slotColSrc.midBottom),
        right: Boolean(slotColSrc.right),
      }
    : {
        left: Boolean(colSrc.left),
        midTop: false,
        midBottom: Boolean(colSrc.runner),
        right: Boolean(colSrc.ai),
      };
  if (collapsedSlots.midTop && collapsedSlots.midBottom) collapsedSlots.midTop = false;

  const collapsed = {
    left: collapsedSlots.left,
    ai: collapsedSlots.right,
    runner: collapsedSlots.midBottom,
  };

  const activeSrc = src.activeTabs && typeof src.activeTabs === 'object' ? src.activeTabs : {};
  const legacyProblemTab = VALID_PROBLEM_TABS.has(src.problemTab) ? src.problemTab : 'desc';
  const legacyRunnerTab = mapLegacyRunnerTab(src.runnerTab);
  const mappedActive = {
    problem: mapLegacyTabId(activeSrc.problem),
    editor: mapLegacyTabId(activeSrc.editor),
    runner: mapLegacyTabId(activeSrc.runner),
    ai: mapLegacyTabId(activeSrc.ai),
  };

  const activeTabs = {
    problem:
      mappedActive.problem && tabOrder.problem.includes(mappedActive.problem)
        ? mappedActive.problem
        : tabOrder.problem.includes(legacyProblemTab)
          ? legacyProblemTab
          : tabOrder.problem[0] || null,
    editor:
      mappedActive.editor === 'code' || !mappedActive.editor
        ? 'code'
        : tabOrder.editor.includes(mappedActive.editor)
          ? mappedActive.editor
          : 'code',
    runner:
      mappedActive.runner && tabOrder.runner.includes(mappedActive.runner)
        ? mappedActive.runner
        : tabOrder.runner.includes(legacyRunnerTab)
          ? legacyRunnerTab
          : tabOrder.runner[0] || null,
    ai:
      mappedActive.ai && tabOrder.ai.includes(mappedActive.ai)
        ? mappedActive.ai
        : tabOrder.ai[0] || null,
  };

  const problemTab = VALID_PROBLEM_TABS.has(activeTabs.problem) ? activeTabs.problem : 'desc';
  const runnerTab = VALID_RUNNER_TABS.has(activeTabs.runner) ? activeTabs.runner : 'cases';

  return {
    schema: STUDIO_LAYOUT_SCHEMA,
    cols: { left, right },
    midSplit,
    collapsed,
    collapsedSlots,
    slots,
    tabOrder,
    activeTabs,
    problemTab,
    runnerTab,
  };
}

/** 返回指定模块当前所在槽位。 */
export function slotOfModule(layout, moduleId) {
  const slots = layout?.slots || STUDIO_DEFAULT_SLOTS;
  for (const slot of STUDIO_SLOTS) {
    if (slots[slot] === moduleId) return slot;
  }
  return STUDIO_SLOTS.find((s) => STUDIO_DEFAULT_SLOTS[s] === moduleId) || 'midTop';
}

/** 返回指定槽位当前放置的模块。 */
export function moduleInSlot(layout, slotId) {
  return layout?.slots?.[slotId] || STUDIO_DEFAULT_SLOTS[slotId] || 'editor';
}

/** 返回某个功能标签当前归属的面板 ID。 */
export function paneOfTab(layout, tabId) {
  const order = layout?.tabOrder || STUDIO_DEFAULT_TAB_ORDER;
  for (const pane of STUDIO_MODULES) {
    if (Array.isArray(order[pane]) && order[pane].includes(tabId)) return pane;
  }
  return STUDIO_TABS.find((t) => t.id === tabId)?.defaultPane || 'problem';
}

/** 返回某面板中当前可用的标签列表（保持用户拖拽顺序）。 */
export function tabsInPane(layout, paneId, availableTabIds = STUDIO_TAB_IDS) {
  const allow = availableTabIds instanceof Set ? availableTabIds : new Set(availableTabIds);
  const order = layout?.tabOrder?.[paneId] || STUDIO_DEFAULT_TAB_ORDER[paneId] || [];
  return order.filter((id) => allow.has(id));
}

/** 计算某面板当前应当展示的活跃标签（不可用时回退首个可用标签或 editor 的 code 视图）。 */
export function resolvePaneActiveTab(layout, paneId, availableTabIds = STUDIO_TAB_IDS) {
  const visible = tabsInPane(layout, paneId, availableTabIds);
  const desired = layout?.activeTabs?.[paneId];
  if (paneId === 'editor') {
    if (!desired || desired === 'code') return 'code';
    return visible.includes(desired) ? desired : 'code';
  }
  if (desired && visible.includes(desired)) return desired;
  return visible[0] || null;
}

/** 交换两个槽位中的模块（如 left ↔ right 或 midBottom ↔ right）。 */
export function swapStudioSlots(layout, slotA, slotB) {
  const base = normalizeStudioLayout(layout);
  if (!STUDIO_SLOT_SET.has(slotA) || !STUDIO_SLOT_SET.has(slotB) || slotA === slotB) return base;
  const nextSlots = {
    ...base.slots,
    [slotA]: base.slots[slotB],
    [slotB]: base.slots[slotA],
  };
  return normalizeStudioLayout({ ...base, slots: nextSlots });
}

/** 交换两个模块所在的位置（如 swapStudioModules(layout, 'runner', 'ai')）。 */
export function swapStudioModules(layout, moduleA, moduleB) {
  const base = normalizeStudioLayout(layout);
  if (!STUDIO_MODULE_SET.has(moduleA) || !STUDIO_MODULE_SET.has(moduleB) || moduleA === moduleB) return base;
  return swapStudioSlots(base, slotOfModule(base, moduleA), slotOfModule(base, moduleB));
}

export function privateStudioLayout(layout) {
  const base = swapStudioSlots(layout, slotOfModule(layout, 'ai'), 'right');
  const tabOrder = { ...base.tabOrder, ai: [] };
  const activeTabs = { ...base.activeTabs };
  for (const { id, defaultPane } of STUDIO_TABS) {
    if (defaultPane === 'ai' || !base.tabOrder.ai.includes(id)) continue;
    tabOrder[defaultPane] = [...tabOrder[defaultPane], id];
    if (id === 'desc' || id === 'cases') activeTabs[defaultPane] = id;
  }
  return normalizeStudioLayout({ ...base, tabOrder, activeTabs });
}

/**
 * 移动或重排功能标签页。
 * @param {object} layout 当前布局
 * @param {string} tabId 被拖拽的标签 ID
 * @param {'problem'|'editor'|'runner'|'ai'} targetPane 目标面板
 * @param {string|null} [beforeTabId=null] 插入到目标面板中该标签之前；null 则追加到末尾
 */
export function moveStudioTab(layout, tabId, targetPane, beforeTabId = null) {
  const base = normalizeStudioLayout(layout);
  if (!STUDIO_TAB_SET.has(tabId) || !STUDIO_MODULE_SET.has(targetPane)) return base;

  const sourcePane = paneOfTab(base, tabId);
  const nextOrder = {
    problem: base.tabOrder.problem.filter((id) => id !== tabId),
    editor: base.tabOrder.editor.filter((id) => id !== tabId),
    runner: base.tabOrder.runner.filter((id) => id !== tabId),
    ai: base.tabOrder.ai.filter((id) => id !== tabId),
  };

  const targetList = [...nextOrder[targetPane]];
  if (beforeTabId && beforeTabId !== tabId) {
    const idx = targetList.indexOf(beforeTabId);
    if (idx >= 0) targetList.splice(idx, 0, tabId);
    else targetList.push(tabId);
  } else {
    targetList.push(tabId);
  }
  nextOrder[targetPane] = targetList;

  const nextActive = { ...base.activeTabs, [targetPane]: tabId };
  if (sourcePane !== targetPane && nextActive[sourcePane] === tabId) {
    nextActive[sourcePane] =
      sourcePane === 'editor' ? 'code' : nextOrder[sourcePane][0] || null;
  }

  return normalizeStudioLayout({
    ...base,
    tabOrder: nextOrder,
    activeTabs: nextActive,
  });
}

/** 切换某面板的活跃标签。 */
export function setStudioActiveTab(layout, paneId, tabId) {
  const base = normalizeStudioLayout(layout);
  if (!STUDIO_MODULE_SET.has(paneId)) return base;
  if (paneId === 'editor' && tabId === 'code') {
    return normalizeStudioLayout({
      ...base,
      activeTabs: { ...base.activeTabs, editor: 'code' },
    });
  }
  if (!base.tabOrder[paneId]?.includes(tabId)) return base;
  return normalizeStudioLayout({
    ...base,
    activeTabs: { ...base.activeTabs, [paneId]: tabId },
  });
}

/** 根据视口宽度判定设备断点形态（含平板与正方形折叠屏）。 */
export function studioBreakpoint(viewportWidth) {
  const w = Number(viewportWidth) || 1440;
  if (w < 768) return 'mobile';
  if (w < 1200) return 'tablet';
  return 'desktop';
}

/** 切换槽位折叠状态。 */
export function toggleStudioSlotCollapse(layout, slotId, force) {
  const base = normalizeStudioLayout(layout);
  if (!STUDIO_SLOT_SET.has(slotId)) return base;
  const nextVal = typeof force === 'boolean' ? force : !base.collapsedSlots[slotId];
  const nextSlots = { ...base.collapsedSlots, [slotId]: nextVal };
  // 防止中列上下两个槽位同时被折叠导致空白
  if (slotId === 'midTop' && nextVal && nextSlots.midBottom) nextSlots.midBottom = false;
  if (slotId === 'midBottom' && nextVal && nextSlots.midTop) nextSlots.midTop = false;
  return normalizeStudioLayout({
    ...base,
    collapsedSlots: nextSlots,
  });
}

/** 切换模块折叠状态（兼容旧 API：left/ai/runner 与 slot 名均映射到对应槽位）。 */
export function toggleStudioCollapse(layout, key, force) {
  const base = normalizeStudioLayout(layout);
  if (STUDIO_SLOT_SET.has(key)) return toggleStudioSlotCollapse(base, key, force);
  if (key === 'left') return toggleStudioSlotCollapse(base, 'left', force);
  if (key === 'ai') return toggleStudioSlotCollapse(base, slotOfModule(base, 'ai'), force);
  if (key === 'runner') return toggleStudioSlotCollapse(base, slotOfModule(base, 'runner'), force);
  if (key === 'editor') return toggleStudioSlotCollapse(base, slotOfModule(base, 'editor'), force);
  if (key === 'problem') return toggleStudioSlotCollapse(base, slotOfModule(base, 'problem'), force);
  return base;
}

/**
 * 拖拽调整左/右列宽（百分比增量），按像素最小宽度安全钳制。
 */
export function resizeStudioColumn(layout, side, deltaPct, viewportWidth, { hasAi = true } = {}) {
  const base = normalizeStudioLayout(layout);
  const w = Math.max(640, Number(viewportWidth) || 1440);
  const bp = studioBreakpoint(w);
  const minLeft = Math.max(STUDIO_LIMITS.minPct, (STUDIO_LIMITS.leftMinPx / w) * 100);
  const minMid = Math.max(24, (STUDIO_LIMITS.midMinPx / w) * 100);
  const minRight = Math.max(STUDIO_LIMITS.minPct, (STUDIO_LIMITS.rightMinPx / w) * 100);
  const rightMod = moduleInSlot(base, 'right');
  const rightPresent = bp === 'desktop' && (hasAi || rightMod !== 'ai');

  if (side === 'left') {
    const rightOccupied = rightPresent && !base.collapsedSlots.right ? base.cols.right : 0;
    const maxLeft = Math.max(minLeft, 100 - rightOccupied - minMid);
    const nextLeft = round1(clamp(base.cols.left + deltaPct, minLeft, maxLeft));
    return { ...base, cols: { ...base.cols, left: nextLeft } };
  }

  if (side === 'right') {
    const leftOccupied = base.collapsedSlots.left ? (42 / w) * 100 : base.cols.left;
    const maxRight = Math.max(minRight, 100 - leftOccupied - minMid);
    const nextRight = round1(clamp(base.cols.right - deltaPct, minRight, maxRight));
    return { ...base, cols: { ...base.cols, right: nextRight } };
  }

  return base;
}

/** 拖拽调整中列上下高度比例（midTop vs midBottom）。 */
export function resizeStudioMidRow(layout, deltaPct, colHeight) {
  const base = normalizeStudioLayout(layout);
  const h = Math.max(320, Number(colHeight) || 760);
  const minTop = Math.max(STUDIO_LIMITS.editorMinPct, (STUDIO_LIMITS.editorMinPx / h) * 100);
  const maxTop = Math.min(STUDIO_LIMITS.editorMaxPct, 100 - (STUDIO_LIMITS.runnerMinPx / h) * 100);
  const nextMid = round1(clamp(base.midSplit + deltaPct, minTop, Math.max(minTop, maxTop)));
  return { ...base, midSplit: nextMid };
}

/** 重置单个模块尺寸与折叠态，或 `all`/`reset` 恢复全部槽位与标签。 */
export function resetStudioPane(layout, paneId) {
  const base = normalizeStudioLayout(layout);
  if (paneId === 'all' || paneId === 'reset') {
    return normalizeStudioLayout(STUDIO_DEFAULTS);
  }
  const slot = STUDIO_SLOT_SET.has(paneId) ? paneId : slotOfModule(base, paneId);
  if (slot === 'left') {
    return normalizeStudioLayout({
      ...base,
      cols: { ...base.cols, left: STUDIO_DEFAULTS.cols.left },
      collapsedSlots: { ...base.collapsedSlots, left: false },
    });
  }
  if (slot === 'right') {
    return normalizeStudioLayout({
      ...base,
      cols: { ...base.cols, right: STUDIO_DEFAULTS.cols.right },
      collapsedSlots: { ...base.collapsedSlots, right: false },
    });
  }
  return normalizeStudioLayout({
    ...base,
    midSplit: STUDIO_DEFAULTS.midSplit,
    collapsedSlots: { ...base.collapsedSlots, midTop: false, midBottom: false },
  });
}

/** 应用布局预设（`reset` 同时重置模块槽位与标签位置）。 */
export function applyStudioPreset(layout, presetId) {
  const base = normalizeStudioLayout(layout);
  if (presetId === 'reset') return normalizeStudioLayout(STUDIO_DEFAULTS);
  const preset = STUDIO_PRESETS[presetId];
  if (!preset) return base;
  return normalizeStudioLayout({
    ...base,
    cols: { ...preset.cols },
    midSplit: preset.midSplit,
    collapsedSlots: { ...preset.collapsedSlots },
  });
}

/** 计算给定断点与业务能力下的有效列宽与显示模式。 */
export function computeStudioColumns(layout, viewportWidth, { hasAi = true } = {}) {
  const base = normalizeStudioLayout(layout);
  const bp = studioBreakpoint(viewportWidth);
  const rightMod = moduleInSlot(base, 'right');
  const rightActive = hasAi || rightMod !== 'ai';
  const leftMod = moduleInSlot(base, 'left');
  const leftActive = hasAi || leftMod !== 'ai';

  if (bp === 'mobile') {
    return { breakpoint: bp, showLeft: leftActive, showAiInline: false, leftPct: 100, rightPct: 0 };
  }
  if (bp === 'tablet') {
    const leftPct = base.collapsedSlots.left ? 0 : round1(clamp(Math.max(38, base.cols.left), 30, 56));
    return { breakpoint: bp, showLeft: leftActive && !base.collapsedSlots.left, showAiInline: false, leftPct, rightPct: 0 };
  }
  return {
    breakpoint: bp,
    showLeft: leftActive && !base.collapsedSlots.left,
    showAiInline: rightActive && !base.collapsedSlots.right,
    leftPct: leftActive && !base.collapsedSlots.left ? base.cols.left : 0,
    rightPct: rightActive && !base.collapsedSlots.right ? base.cols.right : 0,
  };
}

/** 计算桌面 5×3 / 平板 3×3 CSS Grid 的轨道模板字符串。 */
export function studioGridTemplate(layout, breakpoint, { hasAi = true } = {}) {
  const base = normalizeStudioLayout(layout);
  const leftMod = moduleInSlot(base, 'left');
  const rightMod = moduleInSlot(base, 'right');
  const topMod = moduleInSlot(base, 'midTop');
  const botMod = moduleInSlot(base, 'midBottom');

  const showLeft = hasAi || leftMod !== 'ai';
  const showRight = breakpoint === 'desktop' && (hasAi || rightMod !== 'ai');
  const showTop = hasAi || topMod !== 'ai';
  const showBot = hasAi || botMod !== 'ai';

  const leftCollapsed = showLeft && base.collapsedSlots.left;
  const rightCollapsed = showRight && base.collapsedSlots.right;
  const topCollapsed = showTop && base.collapsedSlots.midTop;
  const botCollapsed = showBot && base.collapsedSlots.midBottom;

  const col1 = !showLeft ? '0px' : leftCollapsed ? '36px' : `minmax(${STUDIO_LIMITS.leftMinPx}px, ${base.cols.left}fr)`;
  const col2 = !showLeft || leftCollapsed ? '0px' : '6px';
  const midWeight = Math.max(
    18,
    100 - (showLeft && !leftCollapsed ? base.cols.left : 0) - (showRight && !rightCollapsed ? base.cols.right : 0),
  );
  const col3 = `minmax(${STUDIO_LIMITS.midMinPx}px, ${midWeight}fr)`;
  const col4 = !showRight || rightCollapsed ? '0px' : '6px';
  const col5 = !showRight ? '0px' : rightCollapsed ? '36px' : `minmax(${STUDIO_LIMITS.rightMinPx}px, ${base.cols.right}fr)`;

  let gridTemplateRows;
  if (!showTop) gridTemplateRows = '0px 0px minmax(0, 1fr)';
  else if (!showBot) gridTemplateRows = 'minmax(0, 1fr) 0px 0px';
  else if (topCollapsed) gridTemplateRows = '38px 6px minmax(0, 1fr)';
  else if (botCollapsed) gridTemplateRows = 'minmax(0, 1fr) 6px 38px';
  else gridTemplateRows = `minmax(${STUDIO_LIMITS.editorMinPx}px, ${base.midSplit}fr) 6px minmax(${STUDIO_LIMITS.runnerMinPx}px, ${round1(100 - base.midSplit)}fr)`;

  return {
    gridTemplateColumns: `${col1} ${col2} ${col3} ${col4} ${col5}`,
    gridTemplateRows,
    showLeftSplitter: showLeft && !leftCollapsed,
    showRightSplitter: showRight && !rightCollapsed,
    showRowSplitter: showTop && showBot && !topCollapsed && !botCollapsed,
  };
}

/** 槽位在 5×3 CSS Grid 中的固定坐标样式。 */
export function studioSlotGridStyle(slotId) {
  switch (slotId) {
    case 'left':
      return { gridColumn: '1 / 2', gridRow: '1 / 4' };
    case 'midTop':
      return { gridColumn: '3 / 4', gridRow: '1 / 2' };
    case 'midBottom':
      return { gridColumn: '3 / 4', gridRow: '3 / 4' };
    case 'right':
      return { gridColumn: '5 / 6', gridRow: '1 / 4' };
    default:
      return { gridColumn: '3 / 4', gridRow: '1 / 2' };
  }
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
