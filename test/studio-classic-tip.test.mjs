import assert from 'node:assert/strict';
import test from 'node:test';

import {
  claimStudioClassicTip,
  dismissStudioClassicTip,
  normalizeStudioClassicTipState,
  readStudioClassicTipState,
  shouldShowStudioClassicTip,
  STUDIO_CLASSIC_TIP_KEY,
  STUDIO_CLASSIC_TIP_MAX,
} from '../lib/studio-classic-tip.mjs';
import { collectSettings } from '../lib/settings-io.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

test('Studio 经典布局提示每个设备最多弹出 10 次', () => {
  const store = createMemoryStorage();
  assert.equal(STUDIO_CLASSIC_TIP_MAX, 10);

  for (let shown = 1; shown <= 10; shown += 1) {
    assert.equal(claimStudioClassicTip(store), true, `第 ${shown} 次打开应弹出提示`);
    assert.deepEqual(readStudioClassicTipState(store), { count: shown, dismissed: false });
  }
  assert.equal(claimStudioClassicTip(store), false, '达到 10 次后不再弹出');
  assert.deepEqual(readStudioClassicTipState(store), { count: 10, dismissed: false });
});

test('用户点击以后不再提醒后永久关闭且保留已有计数', () => {
  const store = createMemoryStorage();
  assert.equal(claimStudioClassicTip(store), true);
  assert.equal(claimStudioClassicTip(store), true);
  assert.equal(dismissStudioClassicTip(store), true);
  assert.deepEqual(readStudioClassicTipState(store), { count: 2, dismissed: true });
  assert.equal(claimStudioClassicTip(store), false, '永久关闭后即使未满 10 次也不再弹出');
  assert.equal(shouldShowStudioClassicTip(readStudioClassicTipState(store)), false);
});

test('状态归一化与损坏存储容错', () => {
  assert.deepEqual(normalizeStudioClassicTipState(null), { count: 0, dismissed: false });
  assert.deepEqual(normalizeStudioClassicTipState([]), { count: 0, dismissed: false });
  assert.deepEqual(normalizeStudioClassicTipState({ count: -3, dismissed: false }), { count: 0, dismissed: false });
  assert.deepEqual(normalizeStudioClassicTipState({ count: 99, dismissed: 'yes' }), { count: 10, dismissed: false });
  assert.deepEqual(normalizeStudioClassicTipState({ count: 2.9, dismissed: true }), { count: 2, dismissed: true });

  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('quota');
    },
  };
  assert.deepEqual(readStudioClassicTipState(broken), { count: 0, dismissed: false });
  assert.equal(claimStudioClassicTip(broken), false);
  assert.equal(dismissStudioClassicTip(broken), false);
  assert.equal(claimStudioClassicTip(null), false);

  const dirty = createMemoryStorage();
  dirty.setItem(STUDIO_CLASSIC_TIP_KEY, '{bad json');
  assert.deepEqual(readStudioClassicTipState(dirty), { count: 0, dismissed: false });
  assert.equal(claimStudioClassicTip(dirty), true);
});

test('提示状态属于设备本地数据，不进入设置导出', () => {
  const store = createMemoryStorage();
  store.setItem('stmt-settings-v1', JSON.stringify({ uiLayout: 'studio' }));
  assert.equal(claimStudioClassicTip(store), true);
  const exported = collectSettings(store);
  assert.equal(STUDIO_CLASSIC_TIP_KEY in exported, false);
  assert.deepEqual(Object.keys(exported), ['stmt-settings-v1']);
});
