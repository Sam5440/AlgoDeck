import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDefaultContestKey,
  buildDefaultProblemKey,
  contestKeyFromPathname,
  contestTimerSnapshot,
  createContestTimerState,
  createContestTimerStore,
  enterContestProblem,
  formatElapsed,
  pauseContestTimer,
  PROBLEM_ROUTE_SENTINEL,
  resetContestTimer,
  resumeContestTimer,
  syncContestTimerRoute,
} from '../lib/contest-timer.mjs';

describe('contest-timer 路由与键生成', () => {
  it('区分公开题、私有题、比赛详情页、模拟赛与其他页面路由', () => {
    assert.equal(contestKeyFromPathname('/problems/codeforces/1992A'), PROBLEM_ROUTE_SENTINEL);
    assert.equal(contestKeyFromPathname('/problems/atcoder/abc350_a/'), PROBLEM_ROUTE_SENTINEL);
    assert.equal(contestKeyFromPathname('/contests/private/demo-1/problems/A'), PROBLEM_ROUTE_SENTINEL);
    assert.equal(contestKeyFromPathname('/contests/codeforces/1992'), 'codeforces:1992');
    assert.equal(contestKeyFromPathname('/contests/private/demo%201'), 'private:demo 1');
    assert.equal(contestKeyFromPathname('/contests/sim/abc-123'), null);
    assert.equal(contestKeyFromPathname('/contests/sim/abc-123/problems/1'), null);
    assert.equal(contestKeyFromPathname('/contests'), null);
    assert.equal(contestKeyFromPathname('/problems'), null);
    assert.equal(contestKeyFromPathname('/'), null);
    assert.equal(contestKeyFromPathname('/simulator'), null);
    assert.equal(contestKeyFromPathname('/ide'), null);
  });

  it('按比赛生成默认绑定键，无比赛归属的独立题目回退到单题键', () => {
    assert.equal(
      buildDefaultContestKey({ platform: 'codeforces', contestId: '1992', problemId: '1992A' }),
      'codeforces:1992',
    );
    assert.equal(
      buildDefaultContestKey({ platform: 'private', contestId: 'c1', problemId: 'p1' }),
      'private:c1',
    );
    assert.equal(
      buildDefaultContestKey({ platform: 'luogu', contestId: null, problemId: 'P1000' }),
      'problem:luogu:P1000',
    );
    assert.equal(
      buildDefaultProblemKey({ platform: 'codeforces', contestId: '1992', problemId: '1992A' }),
      'codeforces:1992A',
    );
    assert.equal(
      buildDefaultProblemKey({ platform: 'private', contestId: 'c1', problemId: 'p1' }),
      'private:c1:p1',
    );
  });
});

describe('contest-timer 同场切题与重置逻辑', () => {
  it('同场比赛内切题保留比赛总计时并分别累计各题用时', () => {
    let state = enterContestProblem(null, 'codeforces:1992', 'codeforces:1992A', 1000);
    assert.deepEqual(contestTimerSnapshot(state, 1000), {
      contestElapsedMs: 0,
      problemTimes: { 'codeforces:1992A': 0 },
      currentProblemMs: 0,
      running: true,
    });

    // 在 A 题停留 12 秒后切到 B 题
    state = enterContestProblem(state, 'codeforces:1992', 'codeforces:1992B', 13000);
    let snap = contestTimerSnapshot(state, 13000);
    assert.equal(snap.contestElapsedMs, 12000);
    assert.equal(snap.currentProblemMs, 0);
    assert.equal(snap.problemTimes['codeforces:1992A'], 12000);

    // 在 B 题停留 5 秒
    snap = contestTimerSnapshot(state, 18000);
    assert.equal(snap.contestElapsedMs, 17000);
    assert.equal(snap.currentProblemMs, 5000);
    assert.equal(formatElapsed(snap.contestElapsedMs), '00:00:17');
    assert.equal(formatElapsed(snap.currentProblemMs), '00:00:05');

    // 切回 A 题继续做 3 秒，A 题用时应续算为 15 秒，总计时 20 秒
    state = enterContestProblem(state, 'codeforces:1992', 'codeforces:1992A', 18000);
    snap = contestTimerSnapshot(state, 21000);
    assert.equal(snap.contestElapsedMs, 20000);
    assert.equal(snap.currentProblemMs, 15000);
    assert.equal(snap.problemTimes['codeforces:1992B'], 5000);
  });

  it('重复进入同一道题保持幂等（不重置也不重复计次）', () => {
    const initial = createContestTimerState('atcoder:abc350', 'atcoder:abc350_a', 5000);
    const same = enterContestProblem(initial, 'atcoder:abc350', 'atcoder:abc350_a', 8000);
    assert.strictEqual(same, initial);
    assert.equal(contestTimerSnapshot(same, 9000).contestElapsedMs, 4000);
  });

  it('切换到另一场比赛时立即重置比赛与题目计时', () => {
    const first = enterContestProblem(null, 'codeforces:1992', 'codeforces:1992A', 1000);
    const second = enterContestProblem(first, 'atcoder:abc350', 'atcoder:abc350_a', 61000);
    assert.equal(second.contestKey, 'atcoder:abc350');
    assert.equal(contestTimerSnapshot(second, 61000).contestElapsedMs, 0);
    assert.equal(contestTimerSnapshot(second, 61000).currentProblemMs, 0);
    assert.deepEqual(second.problemTimes, {});
  });

  it('路由切回同场比赛详情页暂停单题并保留比赛计时，离开比赛后清空重置', () => {
    let state = enterContestProblem(null, 'codeforces:1992', 'codeforces:1992A', 1000);
    // 留在其他题目路由时不提前清空
    assert.strictEqual(syncContestTimerRoute(state, '/problems/codeforces/1992B', 6000), state);

    // 回到同场比赛详情页：保留比赛计时，暂停 A 题计时
    state = syncContestTimerRoute(state, '/contests/codeforces/1992', 6000);
    assert.equal(state.contestKey, 'codeforces:1992');
    assert.equal(state.activeProblemKey, null);
    assert.equal(state.problemTimes['codeforces:1992A'], 5000);
    assert.equal(contestTimerSnapshot(state, 10000).contestElapsedMs, 9000);

    // 离开比赛去列表页或模拟赛页：彻底清空
    assert.equal(syncContestTimerRoute(state, '/contests', 10000), null);
    assert.equal(syncContestTimerRoute(state, '/problems', 10000), null);
    assert.equal(syncContestTimerRoute(state, '/contests/atcoder/abc350', 10000), null);
    assert.equal(syncContestTimerRoute(state, '/contests/sim/sim-1', 10000), null);
  });

  it('支持暂停、继续、手动重置并防止时钟回拨产生负数', () => {
    let state = createContestTimerState('codeforces:1992', 'codeforces:1992A', 10_000);
    assert.equal(contestTimerSnapshot(state, 8_000).contestElapsedMs, 0);

    state = pauseContestTimer(state, 15_000);
    assert.equal(contestTimerSnapshot(state, 25_000).contestElapsedMs, 5_000);
    assert.equal(contestTimerSnapshot(state, 25_000).currentProblemMs, 5_000);
    assert.equal(contestTimerSnapshot(state, 25_000).running, false);

    // 暂停态下切题仍保持暂停
    state = enterContestProblem(state, 'codeforces:1992', 'codeforces:1992B', 25_000);
    assert.equal(state.runningSince, null);
    assert.equal(contestTimerSnapshot(state, 30_000).contestElapsedMs, 5_000);
    assert.equal(contestTimerSnapshot(state, 30_000).currentProblemMs, 0);

    state = resumeContestTimer(state, 30_000);
    assert.equal(contestTimerSnapshot(state, 34_000).contestElapsedMs, 9_000);
    assert.equal(contestTimerSnapshot(state, 34_000).currentProblemMs, 4_000);

    state = resetContestTimer(state, 40_000);
    assert.equal(contestTimerSnapshot(state, 40_000).contestElapsedMs, 0);
    assert.equal(contestTimerSnapshot(state, 40_000).currentProblemMs, 0);
    assert.equal(contestTimerSnapshot(state, 43_000).contestElapsedMs, 3_000);
  });

  it('内存 store 正确通知订阅者并在重新进入比赛时重置', () => {
    const store = createContestTimerStore();
    let notifications = 0;
    const unsub = store.subscribe(() => { notifications += 1; });

    store.enterProblem('codeforces:1992', 'codeforces:1992A', 1000);
    assert.equal(notifications, 1);
    store.enterProblem('codeforces:1992', 'codeforces:1992A', 2000);
    assert.equal(notifications, 1); // 幂等不重复通知

    store.syncRoute('/contests', 5000);
    assert.equal(store.getSnapshot(), null);
    assert.equal(notifications, 2);

    // 重新打开同一场比赛：全新计时
    store.enterProblem('codeforces:1992', 'codeforces:1992A', 10_000);
    assert.equal(contestTimerSnapshot(store.getSnapshot(), 10_000).contestElapsedMs, 0);
    unsub();
  });
});
