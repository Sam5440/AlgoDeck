import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  applyStudioPreset,
  computeStudioColumns,
  DEFAULT_UI_LAYOUT,
  loadStudioLayout,
  moduleInSlot,
  moveStudioTab,
  normalizeStudioLayout,
  normalizeUiLayout,
  privateStudioLayout,
  paneOfTab,
  resetStudioPane,
  resizeStudioColumn,
  resizeStudioMidRow,
  resolvePaneActiveTab,
  saveStudioLayout,
  setStudioActiveTab,
  slotOfModule,
  STUDIO_DEFAULTS,
  STUDIO_LAYOUT_KEY,
  STUDIO_MODULES,
  STUDIO_TAB_IDS,
  studioBreakpoint,
  studioGridTemplate,
  swapStudioModules,
  swapStudioSlots,
  tabsInPane,
  toggleStudioCollapse,
  toggleStudioSlotCollapse,
} from '../lib/studio-layout.mjs';
import { DEFAULT_THEME_CANDIDATES, DEFAULT_THEME_ID, mappedIdeTheme, STUDIO_THEMES } from '../lib/themes.js';

describe('Studio Nova 主题体系', () => {
  test('默认亮色 Studio Nova 且包含亮/暗双套主题与配套编辑器配色', () => {
    assert.equal(DEFAULT_THEME_ID, 'studio-light');
    assert.deepEqual(DEFAULT_THEME_CANDIDATES, ['studio-light', 'studio-dark', 'eink']);
    assert.deepEqual(STUDIO_THEMES.map((t) => t.id), ['studio-light', 'studio-dark']);
    assert.equal(mappedIdeTheme('studio-light'), 'github-light');
    assert.equal(mappedIdeTheme('studio-dark'), 'onedark-dark');
  });
});

describe('Studio 工作台布局纯逻辑', () => {
  test('默认布局为 studio，非法值回落到 studio', () => {
    assert.equal(DEFAULT_UI_LAYOUT, 'studio');
    assert.equal(normalizeUiLayout(undefined), 'studio');
    assert.equal(normalizeUiLayout('unknown'), 'studio');
    assert.equal(normalizeUiLayout('classic'), 'classic');
  });

  test('normalizeStudioLayout 兼容 v1 数据并容忍损坏/越界字段', () => {
    const clean = normalizeStudioLayout({
      schema: 1,
      cols: { left: 95, right: 90 },
      midSplit: 5,
      collapsed: { left: 1, ai: 0, runner: 'yes' },
      problemTab: 'origin',
      runnerTab: 'samples',
    });
    assert.equal(clean.schema, 2);
    assert.ok(clean.cols.left + clean.cols.right <= 78.1);
    assert.equal(clean.midSplit, 22);
    assert.deepEqual(clean.collapsed, { left: true, ai: false, runner: true });
    assert.deepEqual(clean.collapsedSlots, { left: true, midTop: false, midBottom: true, right: false });
    assert.equal(clean.activeTabs.problem, 'origin');
    assert.equal(clean.activeTabs.runner, 'cases');
    assert.equal(clean.activeTabs.ai, 'ai');

    // 旧版拆分的 deepseek / inline 自动合并迁移为单个 ai 标签并保留位置
    const legacySplit = normalizeStudioLayout({
      schema: 2,
      tabOrder: {
        problem: ['desc', 'meta', 'origin', 'list'],
        editor: [],
        runner: ['deepseek', 'cases', 'result', 'terminal', 'problems', 'settings'],
        ai: ['inline'],
      },
      activeTabs: { runner: 'deepseek', ai: 'inline' },
    });
    assert.equal(paneOfTab(legacySplit, 'ai'), 'runner');
    assert.equal(legacySplit.tabOrder.runner[0], 'ai');
    assert.deepEqual(legacySplit.tabOrder.ai, []);
    assert.equal(legacySplit.activeTabs.runner, 'ai');
    assert.equal(legacySplit.activeTabs.ai, null);

    const badSlots = normalizeStudioLayout({
      slots: { left: 'ai', midTop: 'ai', midBottom: 'hack', right: 'ai' },
    });
    assert.equal(new Set(Object.values(badSlots.slots)).size, 4);
    for (const mod of STUDIO_MODULES) {
      assert.ok(Object.values(badSlots.slots).includes(mod));
    }
  });

  test('4 个模块拖拽交换保持双射且更新槽位查询', () => {
    const base = normalizeStudioLayout(STUDIO_DEFAULTS);
    const swapped = swapStudioModules(base, 'runner', 'ai');
    assert.equal(slotOfModule(swapped, 'runner'), 'right');
    assert.equal(slotOfModule(swapped, 'ai'), 'midBottom');
    assert.equal(moduleInSlot(swapped, 'right'), 'runner');
    assert.equal(moduleInSlot(swapped, 'midBottom'), 'ai');

    const back = swapStudioSlots(swapped, 'right', 'midBottom');
    assert.deepEqual(back.slots, STUDIO_DEFAULTS.slots);
  });

  test('私有题恢复拖入隐藏 AI 面板的题面与测试，不改写公开布局', () => {
    const swapped = swapStudioModules(STUDIO_DEFAULTS, 'editor', 'ai');
    const moved = moveStudioTab(moveStudioTab(swapped, 'desc', 'ai'), 'cases', 'ai');
    const original = structuredClone(moved);
    const layout = privateStudioLayout(moved);
    assert.equal(layout.slots.right, 'ai');
    assert.equal(layout.activeTabs.problem, 'desc');
    assert.equal(layout.activeTabs.runner, 'cases');
    assert.deepEqual(layout.tabOrder.ai, ['ai']);
    assert.deepEqual(Object.values(layout.tabOrder).flat().sort(), [...STUDIO_TAB_IDS].sort());
    assert.deepEqual(moved, original);
    assert.deepEqual(privateStudioLayout(layout), layout);
  });

  test('恢复异常布局时至少保留中央一个可用模块', () => {
    const layout = normalizeStudioLayout({ collapsedSlots: { midTop: true, midBottom: true } });
    assert.equal(layout.collapsedSlots.midTop, false);
    assert.equal(layout.collapsedSlots.midBottom, true);
  });

  test('独立标签页跨面板移动、重排、唯一归属与活跃回退', () => {
    const base = normalizeStudioLayout(STUDIO_DEFAULTS);
    // 将统一 AI 标签从 ai 拖到 runner 的 cases 前面
    const moved = moveStudioTab(base, 'ai', 'runner', 'cases');
    assert.equal(paneOfTab(moved, 'ai'), 'runner');
    assert.equal(moved.tabOrder.runner[0], 'ai');
    assert.equal(moved.tabOrder.runner[1], 'cases');
    assert.equal(moved.activeTabs.runner, 'ai');
    assert.equal(moved.activeTabs.ai, null);

    // 验证所有标签恰好只归属一个面板
    const flat = Object.values(moved.tabOrder).flat();
    assert.equal(flat.length, STUDIO_TAB_IDS.length);
    assert.equal(new Set(flat).size, STUDIO_TAB_IDS.length);

    // 同一面板内重排
    const reordered = moveStudioTab(moved, 'settings', 'runner', 'cases');
    assert.equal(reordered.tabOrder.runner[0], 'ai');
    assert.equal(reordered.tabOrder.runner[1], 'settings');
    assert.equal(reordered.tabOrder.runner[2], 'cases');

    // 拖入 editor 后活跃为该功能标签，再切回 code
    const inEd = moveStudioTab(reordered, 'problems', 'editor');
    assert.equal(inEd.activeTabs.editor, 'problems');
    assert.deepEqual(tabsInPane(inEd, 'editor'), ['problems']);
    const backCode = setStudioActiveTab(inEd, 'editor', 'code');
    assert.equal(backCode.activeTabs.editor, 'code');

    // 私有模式隐藏 ai / origin 后自动回退活跃标签
    const visible = ['desc', 'meta', 'cases', 'result', 'terminal', 'problems', 'settings'];
    assert.equal(resolvePaneActiveTab(base, 'ai', visible), null);
    assert.equal(resolvePaneActiveTab(setStudioActiveTab(base, 'problem', 'origin'), 'problem', visible), 'desc');
  });

  test('拖拽列宽与行高遵循像素最小边界，防止面板挤压白屏', () => {
    const base = normalizeStudioLayout(STUDIO_DEFAULTS);
    const widerLeft = resizeStudioColumn(base, 'left', 80, 1440, { hasAi: true });
    assert.ok(widerLeft.cols.left <= 100 - base.cols.right - 24);

    const narrowerLeft = resizeStudioColumn(base, 'left', -80, 1440, { hasAi: true });
    assert.ok(narrowerLeft.cols.left >= (260 / 1440) * 100 - 0.2);

    const widerRight = resizeStudioColumn(base, 'right', -80, 1440, { hasAi: true });
    assert.ok(widerRight.cols.right <= 100 - base.cols.left - 24);

    const rowUp = resizeStudioMidRow(base, -80, 760);
    assert.ok(rowUp.midSplit >= 22);
    const rowDown = resizeStudioMidRow(base, 80, 760);
    assert.ok(rowDown.midSplit <= 82);
  });

  test('折叠防全隐、重置、预设与网格轨道计算', () => {
    const base = normalizeStudioLayout(STUDIO_DEFAULTS);
    const both = toggleStudioSlotCollapse(toggleStudioSlotCollapse(base, 'midTop', true), 'midBottom', true);
    assert.equal(both.collapsedSlots.midBottom, true);
    assert.equal(both.collapsedSlots.midTop, false);

    const collapsed = toggleStudioCollapse(base, 'ai', true);
    assert.equal(collapsed.collapsedSlots.right, true);

    const focused = applyStudioPreset(base, 'focus');
    assert.equal(focused.cols.left, 44);
    assert.equal(focused.collapsedSlots.right, true);

    const resetAi = resetStudioPane(focused, 'ai');
    assert.equal(resetAi.collapsedSlots.right, false);
    assert.equal(resetAi.cols.right, STUDIO_DEFAULTS.cols.right);

    assert.equal(studioBreakpoint(1440), 'desktop');
    assert.equal(studioBreakpoint(840), 'tablet');
    assert.equal(studioBreakpoint(390), 'mobile');

    const privateDesktop = computeStudioColumns(base, 1440, { hasAi: false });
    assert.equal(privateDesktop.showAiInline, false);
    assert.equal(privateDesktop.rightPct, 0);

    const tpl = studioGridTemplate(base, 'desktop', { hasAi: true });
    assert.equal(tpl.showLeftSplitter, true);
    assert.equal(tpl.showRightSplitter, true);
    assert.equal(tpl.showRowSplitter, true);
    assert.match(tpl.gridTemplateColumns, /fr/);
    assert.match(tpl.gridTemplateRows, /fr/);

    const privateTpl = studioGridTemplate(swapStudioModules(base, 'runner', 'ai'), 'desktop', { hasAi: false });
    assert.equal(privateTpl.showRightSplitter, true);
    assert.equal(privateTpl.showRowSplitter, false);

    const foldable = computeStudioColumns(base, 840, { hasAi: true });
    assert.equal(foldable.breakpoint, 'tablet');
    assert.equal(foldable.showAiInline, false);
    assert.ok(foldable.leftPct >= 38);
  });

  test('本地存储读写往返且不写入瞬时全屏字段', () => {
    const map = new Map();
    const store = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, String(v)),
    };
    const custom = moveStudioTab(swapStudioModules(STUDIO_DEFAULTS, 'runner', 'ai'), 'ai', 'problem');
    saveStudioLayout({ ...custom, cols: { left: 40, right: 22 }, fullscreenPane: 'editor' }, store);
    assert.ok(map.has(STUDIO_LAYOUT_KEY));
    const parsed = JSON.parse(map.get(STUDIO_LAYOUT_KEY));
    assert.equal('fullscreenPane' in parsed, false);
    assert.equal(parsed.schema, 2);
    const loaded = loadStudioLayout(store);
    assert.equal(loaded.cols.left, 40);
    assert.equal(loaded.cols.right, 22);
    assert.equal(slotOfModule(loaded, 'runner'), 'right');
    assert.equal(paneOfTab(loaded, 'ai'), 'problem');
  });
});
