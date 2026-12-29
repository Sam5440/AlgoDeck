import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';

import { buildIndex } from '../scripts/build-index.mjs';
import { findProblemSummary, getAllProblems, getContestNavigation, getContestProblemSummaries, getProblemsOfContest, getProblemWithReuse } from '../lib/data.js';
import { getIndexMetadata } from '../lib/problem-index.js';

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

test('比赛详情与离线清单按题补缺，切题条仅读索引，大小写与数字序号一致', (context) => {
  const contest = { platform: 'atcoder', problems: ['A10', 'A2', 'missing'] };
  const records = new Map([
    ['index.json', { problems: [{ id: 'a10', platform: 'atcoder', index: 'A10' }] }],
    ['a2.json', { id: 'a2', platform: 'atcoder', index: 'A2', statementMd: '原文', statementZhMd: '中文' }],
  ]);
  const reads = [];
  context.mock.method(fs, 'statSync', () => ({ mtimeMs: 1, size: 10 }));
  context.mock.method(fs, 'readFileSync', (file) => {
    reads.push(path.basename(file));
    return JSON.stringify(records.get(path.basename(file)));
  });
  assert.deepEqual(getContestNavigation(contest).map(({ id }) => id), ['a10']);
  assert.deepEqual(reads, ['index.json']);
  const items = getContestProblemSummaries(contest);
  assert.deepEqual(reads, ['index.json', 'a2.json', 'missing.json']);
  assert.deepEqual(items.map(({ id }) => id), ['a2', 'a10']);
  assert.equal(items[0].translated, true);
  assert.equal('statementMd' in items[0], false);
});

test('根布局只读元数据，元数据损坏时回退旧索引，文件恢复后自动更新', (context) => {
  const metadata = { generatedAt: '2026-01-01', stats: { problems: 5 }, schemaVersion: 2 };
  let version = 10;
  const reads = [];
  context.mock.method(fs, 'statSync', () => ({ mtimeMs: version, size: 100 }));
  context.mock.method(fs, 'readFileSync', (file) => {
    reads.push(path.basename(file));
    if (path.basename(file) === 'index.json') return JSON.stringify({ stats: { problems: 3 } });
    return version === 11 ? '{' : JSON.stringify(metadata);
  });
  assert.deepEqual(getIndexMetadata(), metadata);
  assert.deepEqual(getIndexMetadata(), metadata);
  assert.deepEqual(reads, ['metadata.json']);
  version++;
  assert.equal(getIndexMetadata().stats.problems, 3);
  version++;
  assert.deepEqual(getIndexMetadata(), metadata);
});

test('索引摘要版本化、按平台统计翻译、稳定哈希与轻量元数据往返', (context) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-index-test-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  writeJson(path.join(root, 'atcoder', 'problems', 'abc1_a.json'), {
    id: 'abc1_a', platform: 'atcoder', contestId: 'abc1', index: 'A',
    title: '$a$', fetchedAt: '2026-01-01', statementMd: '题面', statementZhMd: '译文',
  });
  writeJson(path.join(root, 'atcoder', 'contests.json'), [
    { id: 'abc1', platform: 'atcoder', title: 'abc1', startTime: 'not a date', problems: ['abc1_a'] },
    { id: 'abc2', platform: 'atcoder', title: 'abc2', startTime: '2026-01-01', problems: ['shared_a'] },
  ]);
  writeJson(path.join(root, 'codeforces', 'problems', 'shared_a.json'), {
    id: 'shared_a', platform: 'codeforces', contestId: 'shared', index: 'A', title: 'Shared', statementMd: '题面', statementZhMd: '译文',
  });

  const first = buildIndex(root);
  assert.equal(first.schemaVersion, 2);
  assert.match(first.contentHash, /^[a-f0-9]{64}$/);
  assert.equal(first.recentFetchedProblems[0].fetched, true);
  assert.equal(first.recentFetchedProblems[0].reuseOf, null);
  assert.equal(first.recentContests.find(({ id }) => id === 'abc2').translatedCount, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'metadata.json'), 'utf8')).contentHash, first.contentHash);
  const generatedAt = first.generatedAt;
  const stableHash = first.contentHash;
  const contestFile = path.join(root, 'atcoder', 'contests.json');
  writeJson(contestFile, JSON.parse(fs.readFileSync(contestFile, 'utf8')).reverse());
  const second = buildIndex(root);
  assert.equal(second.contentHash, stableHash);
  assert.equal(second.generatedAt, generatedAt);
});

describe('复用题的数据读取一致性', () => {
  test('洛谷共用题按本场位置编号，缺题保留空位且不改写原场次和历史 PID', (context) => {
    const contest = { id: '304314', platform: 'luogu', problems: ['P1', 'missing', 'P2', 'P3', 'P4'] };
    const problems = ['C', 'D', 'D', 'P4'].map((index, position) => ({
      platform: 'luogu', id: `P${position + 1}`, index, contestId: position === 2 ? '304314' : '364653',
    }));
    context.mock.method(fs, 'statSync', () => ({ mtimeMs: 88, size: 888 }));
    context.mock.method(fs, 'readFileSync', (file) => {
      const name = path.basename(file).toLowerCase();
      if (name === 'index.json') return JSON.stringify({ problems });
      return JSON.stringify(problems.find(({ id }) => `${id.toLowerCase()}.json` === name) ?? null);
    });
    for (const read of [getContestNavigation, getContestProblemSummaries, getProblemsOfContest]) {
      const entries = read(contest);
      assert.deepEqual(entries.map(({ index, id }) => `${index}:${id}`), ['A:P1', 'C:P2', 'D:P3', 'P4:P4']);
      assert.ok(entries.every((entry) => entry.contestId === contest.id));
    }
    assert.deepEqual(findProblemSummary('luogu', 'P1'), problems[0]);
  });

  test('摘要查找、全量索引与比赛导航继承源题译名和状态且不读取题面', (context) => {
    const reused = {
      id: '104453c', platform: 'cf-gyms', contestId: 104453, index: 'C',
      title: 'Gym original', titleZh: null, translated: false, fetched: false, reuseOf: '1368a',
    };
    const source = {
      id: '1368A', platform: 'codeforces', contestId: 1368, index: 'A', title: 'C+=', titleZh: '原题译名',
      translated: true, fetched: true, judgeType: 'special',
    };
    let version = 100;
    const index = { problems: [reused, source] };
    const reads = [];
    context.mock.method(fs, 'statSync', () => ({ mtimeMs: version, size: 1000 }));
    context.mock.method(fs, 'readFileSync', (file) => {
      reads.push(path.basename(file));
      assert.equal(path.basename(file), 'index.json');
      return JSON.stringify(index);
    });
    const contest = { platform: 'cf-gyms', problems: ['104453C'] };
    const summary = findProblemSummary('cf-gyms', '104453C');

    assert.equal(summary.titleZh, '原题译名');
    assert.equal(summary.translated, true);
    assert.equal(summary.fetched, true);
    assert.equal(summary.judgeType, 'special');
    assert.deepEqual(getContestNavigation(contest), [summary]);
    assert.deepEqual(getContestProblemSummaries(contest), [summary]);
    assert.deepEqual(getAllProblems().find(({ platform }) => platform === 'cf-gyms'), summary);
    assert.deepEqual(reads, ['index.json']);

    source.titleZh = '更新译名';
    source.translated = false;
    source.fetched = false;
    version++;
    const updated = findProblemSummary('cf-gyms', '104453c');
    assert.equal(updated.titleZh, '更新译名');
    assert.equal(updated.translated, false);
    assert.equal(updated.fetched, false);
    assert.equal(summary.titleZh, '原题译名');
    assert.equal(reused.titleZh, null);
    assert.deepEqual(reads, ['index.json', 'index.json']);
  });

  test('复用题有独立题面而源题仅有元数据时保留可读内容和样例', (context) => {
    const reused = {
      id: '104453c', platform: 'cf-gyms', index: 'C', title: 'Gym original', reuseOf: '1368A',
      statementMd: 'Gym 原文', statementZhMd: 'Gym 中文',
      samples: [{ input: '1', output: '2' }],
    };
    const records = new Map([
      ['104453c.json', reused],
      ['1368a.json', { id: '1368A', platform: 'codeforces', title: 'C+=', statementMd: null, statementZhMd: null, samples: [] }],
    ]);
    context.mock.method(fs, 'readFileSync', (file) => JSON.stringify(records.get(path.basename(file))));

    const result = getProblemWithReuse('cf-gyms', reused.id);
    assert.equal(result.statementMd, reused.statementMd);
    assert.equal(result.statementZhMd, reused.statementZhMd);
    assert.deepEqual(result.samples, reused.samples);
    assert.equal(result.id, reused.id);
    assert.equal(result.platform, 'cf-gyms');
  });
});
