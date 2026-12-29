import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  AUTO_COLLAPSE_TAB_ROWS,
  countVisualRows,
  estimateWrappedRows,
  nextTabBarOverride,
  resolveTabBarCollapsed,
} from '../lib/studio-tab-rows.mjs';

describe('Studio 标签行统计与自动折叠纯逻辑', () => {
  test('countVisualRows 容忍像素微小偏差并统计离散视觉行数', () => {
    assert.equal(countVisualRows([]), 0);
    assert.equal(countVisualRows([10, 10.4, 11.2]), 1);
    assert.equal(countVisualRows([10, 10, 40, 41, 70]), 3);
    assert.equal(countVisualRows([10, 39, 68, 97, 126]), 5);
  });

  test('estimateWrappedRows 第一行扣除右侧动作宽度，第二行起占满整行宽度', () => {
    // 总宽 300px，第一行右侧动作占 100px（剩 200px），第二行起可用 300px
    // 每项宽 90px，间距 3px：
    // 第 1 行：90 + 3 + 90 = 183 <= 200（放 2 个）
    // 第 2 行：90 + 3 + 90 + 3 + 90 = 276 <= 300（放 3 个，充分利用无按钮的右侧空间！）
    assert.equal(
      estimateWrappedRows({
        itemWidths: [90, 90, 90, 90, 90],
        containerWidth: 300,
        firstLineReservedWidth: 100,
        gap: 3,
      }),
      2,
    );

    // 再加 1 个则进入第 3 行
    assert.equal(
      estimateWrappedRows({
        itemWidths: [90, 90, 90, 90, 90, 90],
        containerWidth: 300,
        firstLineReservedWidth: 100,
        gap: 3,
      }),
      3,
    );
  });

  test('resolveTabBarCollapsed 超过 3 行默认折叠，手动展开覆盖自动折叠，手动折叠允许折叠 2-3 行', () => {
    assert.equal(AUTO_COLLAPSE_TAB_ROWS, 3);
    // 1 行永不折叠
    assert.equal(resolveTabBarCollapsed({ rowCount: 1, manualOverride: null }), false);
    assert.equal(resolveTabBarCollapsed({ rowCount: 1, manualOverride: 'collapsed' }), false);

    // 2–3 行默认不折叠，手动折叠生效
    assert.equal(resolveTabBarCollapsed({ rowCount: 2, manualOverride: null }), false);
    assert.equal(resolveTabBarCollapsed({ rowCount: 3, manualOverride: null }), false);
    assert.equal(resolveTabBarCollapsed({ rowCount: 2, manualOverride: 'collapsed' }), true);
    assert.equal(resolveTabBarCollapsed({ rowCount: 3, manualOverride: 'collapsed' }), true);

    // > 3 行默认折叠，除非用户手动展开
    assert.equal(resolveTabBarCollapsed({ rowCount: 4, manualOverride: null }), true);
    assert.equal(resolveTabBarCollapsed({ rowCount: 8, manualOverride: null }), true);
    assert.equal(resolveTabBarCollapsed({ rowCount: 8, manualOverride: 'expanded' }), false);

    assert.equal(nextTabBarOverride(true), 'expanded');
    assert.equal(nextTabBarOverride(false), 'collapsed');
  });
});
