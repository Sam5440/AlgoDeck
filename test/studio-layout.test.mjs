import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  applyStudioPreset,
  computeStudioColumns,
  DEFAULT_UI_LAYOUT,
  loadStudioLayout,
  normalizeStudioLayout,
  normalizeUiLayout,
  resetStudioPane,
  resizeStudioColumn,
  resizeStudioMidRow,
  saveStudioLayout,
  STUDIO_DEFAULTS,
  STUDIO_LAYOUT_KEY,
  studioBreakpoint,
  toggleStudioCollapse,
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

  test('normalizeStudioLayout 容忍损坏/越界数据并安全钳制', () => {
    const clean = normalizeStudioLayout({
      cols: { left: 95, right: 90 },
      midSplit: 5,
      collapsed: { left: 1, ai: 0, runner: 'yes' },
      problemTab: 'evil',
      runnerTab: 'terminal',
    });
    assert.ok(clean.cols.left + clean.cols.right <= 78.1);
    assert.equal(clean.midSplit, 22);
    assert.deepEqual(clean.collapsed, { left: true, ai: false, runner: true });
    assert.equal(clean.problemTab, 'desc');
    assert.equal(clean.runnerTab, 'terminal');
  });

  test('拖拽列宽与行高遵循像素最小边界，避免面板挤压白屏', () => {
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

  test('折叠、重置、预设与多端断点计算', () => {
    const base = normalizeStudioLayout(STUDIO_DEFAULTS);
    const collapsed = toggleStudioCollapse(base, 'ai', true);
    assert.equal(collapsed.collapsed.ai, true);

    const focused = applyStudioPreset(base, 'focus');
    assert.equal(focused.cols.left, 44);
    assert.equal(focused.collapsed.ai, true);

    const resetAi = resetStudioPane(focused, 'ai');
    assert.equal(resetAi.collapsed.ai, false);
    assert.equal(resetAi.cols.right, STUDIO_DEFAULTS.cols.right);

    assert.equal(studioBreakpoint(1440), 'desktop');
    assert.equal(studioBreakpoint(840), 'tablet');
    assert.equal(studioBreakpoint(390), 'mobile');

    const privateDesktop = computeStudioColumns(base, 1440, { hasAi: false });
    assert.equal(privateDesktop.showAiInline, false);
    assert.equal(privateDesktop.rightPct, 0);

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
    saveStudioLayout({ ...STUDIO_DEFAULTS, cols: { left: 40, right: 22 }, fullscreenPane: 'editor' }, store);
    assert.ok(map.has(STUDIO_LAYOUT_KEY));
    const parsed = JSON.parse(map.get(STUDIO_LAYOUT_KEY));
    assert.equal('fullscreenPane' in parsed, false);
    const loaded = loadStudioLayout(store);
    assert.equal(loaded.cols.left, 40);
    assert.equal(loaded.cols.right, 22);
  });
});
