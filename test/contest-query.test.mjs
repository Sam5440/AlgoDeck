import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CONTEST_PAGE_SIZE,
  compareContests,
  contestQueryString,
  normalizeContestQuery,
  queryContests,
} from '../lib/contest-query.mjs';

const contests = Array.from({ length: 123 }, (_, index) => ({
  id: index + 1,
  platform: index % 2 ? 'codeforces' : 'atcoder',
  title: index % 2 ? `Codeforces Round ${index + 1} (Div. 2)` : `AtCoder Beginner Contest ${index + 1}`,
  titleZh: index === 0 ? '中文特别赛' : null,
  startTime: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  ratedRange: index % 2 ? '1200-2399' : null,
  problems: ['A', 'B'],
  statementMd: 'private full statement should never be included',
}));

test('赛事查询归一化并生成可分享的紧凑 URL 参数', () => {
  const input = { platform: 'codeforces', type: 'div2', q: '  Round  ', page: 2.8 };
  assert.deepEqual(normalizeContestQuery(new URLSearchParams('platform=codeforces&type=div2&q=+Round+&page=2.8')), {
    platform: 'codeforces', type: 'div2', q: 'Round', page: 2,
  });
  assert.equal(contestQueryString(input), 'platform=codeforces&type=div2&q=Round&page=2');
  assert.deepEqual(normalizeContestQuery({ platform: 'atcoder', type: 'div2', page: 0 }), {
    platform: 'atcoder', type: 'all', q: '', page: 1,
  });
  assert.deepEqual(normalizeContestQuery({ platform: 'unknown', type: 'unknown', q: 'x'.repeat(250) }), {
    platform: 'all', type: 'all', q: 'x'.repeat(200), page: 1,
  });
});

describe('关键词长度边界与筛选一致性', () => {
  test('截断处出现空白时，重复归一化与 URL 往返保持一致', () => {
    for (const whitespace of [' ', '\t', '\n', '\u3000']) {
      const input = { q: `${'a'.repeat(199)}${whitespace}bc` };
      const query = normalizeContestQuery(input);
      assert.equal(query.q, 'a'.repeat(199));
      assert.deepEqual(normalizeContestQuery(query), query);
      assert.deepEqual(normalizeContestQuery(new URLSearchParams(contestQueryString(input))), query);
      assert.equal(contestQueryString(query), contestQueryString(input));
    }
  });

  test('长度边界的同一关键词直接查询、预排序查询和分享链接返回相同结果', () => {
    const title = 'a'.repeat(199);
    const entries = [{ id: 'abc1', platform: 'atcoder', title }];
    const input = { q: `${title} bc` };
    const result = queryContests(entries, input);
    assert.equal(result.total, 1);
    assert.deepEqual(queryContests(entries, input, { sorted: true }), result);
    assert.deepEqual(queryContests(entries, normalizeContestQuery(input)), result);
    assert.deepEqual(queryContests(entries, new URLSearchParams(contestQueryString(input))), result);
  });

  test('关键词在第 200 个字符保留完整 emoji，URL 往返不改变筛选结果', () => {
    const title = `${'a'.repeat(199)}🙂`;
    const entries = [
      { id: 'abc1', platform: 'atcoder', title },
      { id: 'abc2', platform: 'atcoder', title: `${'a'.repeat(199)}🙃` },
    ];
    const input = { q: `${title}bc` };
    const query = normalizeContestQuery(input);
    const shared = new URLSearchParams(contestQueryString(input));
    assert.equal(query.q, title);
    assert.equal(Array.from(query.q).length, 200);
    assert.deepEqual(normalizeContestQuery(query), query);
    assert.deepEqual(normalizeContestQuery(shared), query);
    const result = queryContests(entries, input);
    assert.deepEqual(result.items.map(({ id }) => id), ['abc1']);
    assert.deepEqual(queryContests(entries, shared), result);
  });
});

test('赛事查询组合平台、类型、关键词过滤并只返回当前页的轻量摘要', () => {
  const result = queryContests(contests, { platform: 'codeforces', type: 'div2', q: 'round 10 (div. 2)', page: 1 });
  assert.equal(result.total, 1);
  assert.equal(result.pages, 1);
  assert.ok(result.items.every((contest) => contest.platform === 'codeforces'));
  assert.ok(result.items.every((contest) => contest.title.includes('Round 10')));
  assert.ok(result.items.every((contest) => Object.keys(contest).sort().join(',') ===
    ['contestType', 'id', 'locked', 'platform', 'problemCount', 'ratedRange', 'startTime', 'title', 'titleZh'].sort().join(',')));
  assert.ok(result.items.every((contest) => !('problems' in contest) && !('statementMd' in contest)));
});

test('赛事查询分页固定 50 项并钳制空结果或超界页码', () => {
  const first = queryContests(contests);
  assert.equal(first.pageSize, CONTEST_PAGE_SIZE);
  assert.equal(first.total, 123);
  assert.equal(first.pages, 3);
  assert.equal(first.items.length, 50);
  const last = queryContests(contests, { page: 999 });
  assert.equal(last.page, 3);
  assert.equal(last.items.length, 23);
  const empty = queryContests(contests, { q: 'does not exist', page: 2 });
  assert.deepEqual([empty.page, empty.pages, empty.total, empty.items], [1, 1, 0, []]);
});

test('搜索保留地址栏可读空格并匹配本地化标题', () => {
  assert.equal(contestQueryString({ q: ' Codeforces Round 10 ' }), 'q=Codeforces+Round+10');
  const result = queryContests(contests, { q: '中文特别赛' });
  assert.equal(result.total, 1);
  assert.equal(result.items[0].id, 1);
});

test('数据集未被查询修改，反复页查询只输出固定大小摘要', () => {
  const original = contests.map(({ id }) => id);
  const second = queryContests(contests, { page: 2 });
  const repeated = queryContests(contests, { page: 2 });
  assert.equal(second.items.length, 50);
  assert.deepEqual(repeated, second);
  assert.deepEqual(contests.map(({ id }) => id), original);
});

test('预排序的列表在首页、翻页与筛选时均保持顺序且不修改缓存', () => {
  const ordered = Object.freeze(contests.toSorted(compareContests));
  for (const query of [{}, { page: 2 }, { platform: 'atcoder' }, { type: 'div2', q: 'Round 1' }]) {
    assert.deepEqual(queryContests(ordered, query, { sorted: true }), queryContests(contests, query));
  }
});

test('洛谷 LGR 前缀不覆盖具体的入门赛、基础赛与团队赛类型', () => {
  const rounds = ['LGR-1 入门赛', 'LGR-2 基础赛', 'LGR-3 团队公开赛', 'LGR-4', 'LGR-5 月赛'].map((title, id) => ({
    id, title, platform: 'luogu',
  }));
  const matches = (type) => queryContests(rounds, { type, platform: 'luogu' }).items.map(({ id }) => id);
  assert.deepEqual(matches('lg-beginner'), [1, 0]);
  assert.deepEqual(matches('lg-team'), [2]);
  assert.deepEqual(matches('lg-monthly'), [4, 3]);
});

test('私有化比赛以锁定摘要查询，题数不暴露密文内容', () => {
  const result = queryContests([{ id: 'vault-1', platform: 'private', title: '加密训练赛', startTime: '2026-01-01', problems: null, locked: true }]);
  assert.deepEqual(result.items, [{
    id: 'vault-1', platform: 'private', title: '加密训练赛', titleZh: null,
    startTime: '2026-01-01', ratedRange: null, problemCount: null, contestType: null, locked: true,
  }]);
});
