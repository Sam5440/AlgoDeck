import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DAY_MS,
  IDE_TABS_KEY,
  loadIdeTabs,
  normalizeIdeTabs,
  pruneInactiveTabs,
  restoreIdeTabs,
  saveIdeTabs,
  touchTabActivity,
} from '../lib/ide-tabs.js';

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('ide-tabs: 存取往返 + 首次无记录返回 null', () => {
  const store = memStore();
  assert.equal(loadIdeTabs(store), null);
  saveIdeTabs({ openPaths: ['a.cpp', 'b.md'], activePath: 'b.md', seeded: ['atcoder:abc1'] }, store);
  assert.deepEqual(loadIdeTabs(store), {
    openPaths: ['a.cpp', 'b.md'],
    activePath: 'b.md',
    pinnedPath: null,
    seeded: ['atcoder:abc1'],
  });
  assert.ok(store.getItem(IDE_TABS_KEY));
});

test('ide-tabs: 非法数据与脏字段归一化', () => {
  const store = memStore();
  store.setItem(IDE_TABS_KEY, 'not json');
  assert.equal(loadIdeTabs(store), null);
  store.setItem(IDE_TABS_KEY, '[1,2]');
  assert.equal(loadIdeTabs(store), null);
  store.setItem(IDE_TABS_KEY, JSON.stringify({ openPaths: ['a.cpp', 3, '', 'a.cpp'], activePath: 'zzz', seeded: ['x', null, 'x'] }));
  assert.deepEqual(loadIdeTabs(store), { openPaths: ['a.cpp'], activePath: 'a.cpp', pinnedPath: null, seeded: ['x'] });
  assert.deepEqual(normalizeIdeTabs(null), { openPaths: [], activePath: null, pinnedPath: null, seeded: [] });
});

test('ide-tabs: 空标签栏是有效记录（用户关掉了所有标签）', () => {
  const store = memStore();
  saveIdeTabs({ openPaths: [], activePath: null, pinnedPath: null, seeded: [] }, store);
  assert.deepEqual(loadIdeTabs(store), { openPaths: [], activePath: null, pinnedPath: null, seeded: [] });
});

test('ide-tabs: 恢复时丢弃已删除文件，active 失效回落第一个', () => {
  const saved = { openPaths: ['gone.cpp', 'a.cpp', 'b.cpp'], activePath: 'gone.cpp', seeded: ['k'] };
  assert.deepEqual(restoreIdeTabs(saved, ['a.cpp', 'b.cpp', 'c.cpp']), {
    openPaths: ['a.cpp', 'b.cpp'],
    activePath: 'a.cpp',
    pinnedPath: null,
  });
  assert.deepEqual(restoreIdeTabs(saved, [{ path: 'b.cpp' }]), { openPaths: ['b.cpp'], activePath: 'b.cpp', pinnedPath: null });
  assert.deepEqual(restoreIdeTabs(saved, []), { openPaths: [], activePath: null, pinnedPath: null });
  assert.deepEqual(restoreIdeTabs(null, ['a.cpp']), { openPaths: [], activePath: null, pinnedPath: null });
});

test('ide-tabs: seeded 去重并保留最近 500 个', () => {
  const seeded = Array.from({ length: 520 }, (_, i) => `p:${i}`);
  const out = normalizeIdeTabs({ openPaths: ['a.cpp'], activePath: 'a.cpp', seeded });
  assert.equal(out.seeded.length, 500);
  assert.equal(out.seeded[0], 'p:20');
  assert.equal(out.seeded.at(-1), 'p:519');
});

test('ide-tabs: 活动时间戳持久化并在关闭标签后自动修剪', () => {
  const store = memStore();
  const now = 1_800_000_000_000;
  const activity = touchTabActivity({ 'gone.cpp': now - 1000 }, ['a.cpp'], now, ['a.cpp', 'b.cpp']);
  assert.deepEqual(activity, { 'a.cpp': now });
  saveIdeTabs({ openPaths: ['a.cpp', 'b.cpp'], activePath: 'a.cpp', lastActiveAt: activity }, store);
  assert.deepEqual(loadIdeTabs(store), {
    openPaths: ['a.cpp', 'b.cpp'],
    activePath: 'a.cpp',
    pinnedPath: null,
    seeded: [],
    lastActiveAt: { 'a.cpp': now },
  });
});

test('ide-tabs: 超过 3 天无活动自动关闭，保护激活/置顶/未保存标签并支持回退时间戳迁移', () => {
  const now = 1_800_000_000_000;
  const res = pruneInactiveTabs({
    openPaths: ['active.cpp', 'pinned.cpp', 'dirty.cpp', 'recent.cpp', 'stale1.cpp', 'stale2.md', 'legacy-old.cpp'],
    activePath: 'active.cpp',
    pinnedPath: 'pinned.cpp',
    protectPaths: ['dirty.cpp'],
    lastActiveAt: {
      'active.cpp': now - 10 * DAY_MS,
      'pinned.cpp': now - 10 * DAY_MS,
      'dirty.cpp': now - 10 * DAY_MS,
      'recent.cpp': now - 2 * DAY_MS,
      'stale1.cpp': now - 3 * DAY_MS,
      'stale2.md': now - 5 * DAY_MS,
    },
    fallbackTimestamps: {
      'legacy-old.cpp': now - 4 * DAY_MS,
    },
    inactiveDays: 3,
    now,
  });

  assert.deepEqual(res.openPaths, ['active.cpp', 'pinned.cpp', 'dirty.cpp', 'recent.cpp']);
  assert.deepEqual(res.closedPaths, ['stale1.cpp', 'stale2.md', 'legacy-old.cpp']);
  assert.equal(res.activePath, 'active.cpp');
  assert.equal(res.pinnedPath, 'pinned.cpp');
  assert.equal('stale1.cpp' in res.lastActiveAt, false);
});