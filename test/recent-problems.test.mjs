import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { getRecentlyFetchedProblems } from '../lib/data.js';
import { buildIndex } from '../scripts/build-index.mjs';
import {
  MAX_RECENT_FETCHED_PROBLEMS,
  recentProblemLimit,
  resolveProblemSummaries,
  selectRecentlyFetched,
  summarizeProblem,
} from '../lib/recent-problems.mjs';

test('抓取摘要：按抓取时间降序，跳过无时间记录，不带入完整题面', () => {
  const problems = [
    { id: 'old', platform: 'atcoder', contestId: '1', index: 'A', title: '$n$ Old', fetchedAt: '2026-01-01', statementZhMd: '' },
    { id: 'new', platform: 'codeforces', contestId: '2', index: 'B', title: 'New', titleZh: '新题', fetchedAt: '2026-02-01', statementZhMd: '译文' },
    { id: 'missing-date', platform: 'atcoder', fetchedAt: null },
  ];

  assert.deepEqual(selectRecentlyFetched(problems.map(summarizeProblem)), [
    {
      id: 'new', platform: 'codeforces', contestId: '2', index: 'B', title: 'New',
      titleZh: '新题', difficulty: null, translated: true, fetched: true, reuseOf: null, fetchedAt: '2026-02-01',
    },
    {
      id: 'old', platform: 'atcoder', contestId: '1', index: 'A', title: 'n Old',
      titleZh: null, difficulty: null, translated: false, fetched: false, reuseOf: null, fetchedAt: '2026-01-01',
    },
  ]);
  assert.equal(problems[0].title, '$n$ Old');
});

test('抓取摘要：相同时间稳定排序，数量不超过 200', () => {
  const problems = Array.from({ length: MAX_RECENT_FETCHED_PROBLEMS + 10 }, (_, index) => ({
    id: `p${index}`,
    platform: 'atcoder',
    fetchedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  }));

  assert.equal(selectRecentlyFetched(problems, 3).length, 3);
  assert.equal(selectRecentlyFetched(problems).length, MAX_RECENT_FETCHED_PROBLEMS);
  assert.deepEqual(selectRecentlyFetched([]), []);
  const tied = [{ id: 'z', fetchedAt: '2026-01-01' }, { id: 'a', fetchedAt: '2026-01-01' }];
  assert.deepEqual(selectRecentlyFetched(tied), tied);
});

test('读取数量：沿用默认 40 条和上下限', () => {
  assert.equal(recentProblemLimit(), 40);
  assert.equal(recentProblemLimit(0), 40);
  assert.equal(recentProblemLimit(-5), 1);
  assert.equal(recentProblemLimit(500), MAX_RECENT_FETCHED_PROBLEMS);
  assert.equal(recentProblemLimit('not a number'), 40);
});

test('发布索引包含最近抓取摘要，避免首页回退扫描全部题面文件', () => {
  const index = JSON.parse(fs.readFileSync(path.resolve('data/index.json'), 'utf8'));
  assert.equal(index.recentFetchedProblems?.length, MAX_RECENT_FETCHED_PROBLEMS);
  assert.ok(index.recentFetchedProblems.every((problem) => problem.fetchedAt && !('statementMd' in problem)));
});

test('索引往返：旧版实时回退，新版含空数组不扫描，时间变化单独触发更新', (context) => {
  const root = path.resolve('data');
  const folder = path.join(root, 'atcoder', 'problems');
  const indexFile = path.join(root, 'index.json');
  const files = new Map([[indexFile, JSON.stringify({ generatedAt: '2025-01-01' })]]);
  const contests = [1, 2].map((id) => ({ id, platform: 'atcoder', startTime: `2026-01-0${id}` }));
  files.set(path.join(root, 'atcoder', 'contests.json'), JSON.stringify(contests));
  const save = (id, fetchedAt) => files.set(path.join(folder, `${id}.json`), JSON.stringify({
    id: `abc${id}_a`, index: 'A', platform: 'atcoder', contestId: id, title: '$a$ &amp;lt;',
    fetchedAt, statementMd: '题面', statementZhMd: '译文', samples: [],
  }));
  save(1, '2026-01-03');
  save(2, '2026-01-02');
  let scans = 0;
  let version = 1;
  context.mock.method(fs, 'readdirSync', (directory) => {
    scans++;
    return directory === folder ? ['1.json', '2.json'] : [];
  });
  context.mock.method(fs, 'statSync', (file) => ({ mtimeMs: version, size: files.get(file)?.length }));
  context.mock.method(fs, 'readFileSync', (file) => files.get(file));
  context.mock.method(fs, 'mkdirSync', () => {});
  context.mock.method(fs, 'writeFileSync', (file, contents) => files.set(file, contents));
  context.mock.method(fs, 'renameSync', (from, to) => {
    assert.ok([indexFile, path.join(root, 'metadata.json')].includes(to));
    files.set(to, files.get(from));
    version++;
  });

  assert.equal(getRecentlyFetchedProblems(1)[0].id, 'abc1_a');
  save(2, '2026-01-04');
  assert.equal(getRecentlyFetchedProblems(1)[0].id, 'abc2_a');
  save(2, '2026-01-02');
  const fallback = getRecentlyFetchedProblems();
  const index = buildIndex();
  assert.deepEqual(index.recentFetchedProblems, fallback);
  assert.equal(index.recentProblems[0].id, 'abc2_a');
  assert.equal(index.stats.translated, 2);
  assert.equal(index.recentContests[0].translatedCount, 1);
  assert.ok(index.problems.every((item) => !('fetchedAt' in item) && !('statementMd' in item)));
  assert.equal(index.recentFetchedProblems[0].title, 'a &lt;');
  const afterBuild = scans;
  assert.deepEqual(getRecentlyFetchedProblems(1), fallback.slice(0, 1));
  assert.equal(scans, afterBuild);

  const fixedDate = '2026-02-01T00:00:00.000Z';
  files.set(indexFile, JSON.stringify({ ...index, generatedAt: fixedDate }));
  assert.equal(buildIndex().generatedAt, fixedDate);
  save(1, '2026-01-05');
  assert.notEqual(buildIndex().generatedAt, fixedDate);
  assert.equal(getRecentlyFetchedProblems(1)[0].fetchedAt, '2026-01-05');
  files.set(indexFile, JSON.stringify({ recentFetchedProblems: [] }));
  version++;
  const beforeEmpty = scans;
  assert.deepEqual(getRecentlyFetchedProblems(), []);
  assert.equal(scans, beforeEmpty);
});

describe('复用题摘要', () => {
  test('源题不受平台筛选影响，同一快照复用结果且不覆盖本题身份与独立字段', () => {
    const source = Object.freeze({
      platform: 'codeforces', id: '1368A', contestId: 1368, index: 'A',
      title: 'Source', titleZh: '源题译名', translated: true, fetched: true, judgeType: 'special', difficulty: 800,
    });
    const reused = Object.freeze({
      platform: 'cf-gyms', id: '104453c', contestId: 104453, index: 'C', title: 'Gym',
      titleZh: '本题译名', translated: false, fetched: false, judgeType: 'traditional', difficulty: null,
      reuseOf: '1368a', fetchedAt: '2026-12-01',
    });
    const missing = Object.freeze({ ...reused, id: '104453d', reuseOf: 'missing' });
    const unrelated = Object.freeze({ ...reused, platform: 'atcoder' });
    const problems = Object.freeze([reused, missing, unrelated, source]);
    const result = resolveProblemSummaries(problems);

    assert.equal(resolveProblemSummaries(problems), result);
    assert.deepEqual(result[0], { ...reused, translated: true, fetched: true });
    assert.equal(result[1], missing);
    assert.equal(result[2], unrelated);
    assert.equal(result[3], source);
    assert.equal(reused.translated, false);
    assert.equal(reused.fetched, false);
    assert.equal(result[0].difficulty, null);
  });

  test('兼容完整题面输入，本题可读内容保留且源题换快照后状态重新计算', () => {
    const reused = {
      id: '104453c', platform: 'cf-gyms', title: 'Gym', titleZh: null, reuseOf: '1368A',
      statementMd: '本题原文', statementZhMd: '本题译文',
    };
    const source = { id: '1368A', platform: 'codeforces', titleZh: '源题译名', translated: false, fetched: false };
    const problems = [reused, source];
    const first = resolveProblemSummaries(problems);
    assert.equal(first[0].translated, true);
    assert.equal(first[0].fetched, true);
    assert.equal(first[0].titleZh, '源题译名');

    const changed = resolveProblemSummaries([
      { ...reused, statementMd: null, statementZhMd: null },
      { ...source, titleZh: '新译名' },
    ]);
    assert.equal(changed[0].titleZh, '新译名');
    assert.equal(changed[0].translated, false);
    assert.equal(changed[0].fetched, false);
    assert.equal(first[0].titleZh, '源题译名');
  });
});
