/**
 * 非模拟赛题目的默认比赛计时器（纯逻辑 + 内存态存储，永不落盘）。
 *
 * 规则：
 * - 与当前比赛绑定（同场比赛内切题，比赛总计时持续累计，单题用时按题独立累计）；
 * - 仅保存在内存：刷新页面、新开标签页、切到其它比赛或离开当前比赛再重新进入时自动重置；
 * - 私有化比赛同样在内存内按 `private:<contestId>` 独立计时，零网络与零本地存储外泄。
 */

export { formatElapsed } from './sim-contest.mjs';

export const PROBLEM_ROUTE_SENTINEL = '__problem_route__';

function safeDecode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * 从客户端路由 pathname 提取当前所属比赛键：
 * - `/problems/<platform>/<id>` 或 `/contests/private/<id>/problems/<index>` 返回哨兵值，
 *   由题目页组件在拿到精确的 `contestKey` 后决定继续还是重置；
 * - `/contests/<platform>/<contestId>`（不含 `sim`）返回对应比赛键，
 *   允许在同场比赛详情页与题目页之间来回查看而不误清计时；
 * - 其它路由（首页、题库、比赛列表、模拟赛等）返回 `null`，离开比赛时立即清空计时器。
 */
export function contestKeyFromPathname(pathname) {
  const raw = String(pathname || '').trim();
  if (!raw) return null;
  const clean = raw.length > 1 ? raw.replace(/\/+$/, '') : raw;

  if (/^\/problems\/[^/]+\/[^/]+$/.test(clean)) return PROBLEM_ROUTE_SENTINEL;
  if (/^\/contests\/private\/[^/]+\/problems\/[^/]+$/.test(clean)) return PROBLEM_ROUTE_SENTINEL;

  const privateContest = /^\/contests\/private\/([^/]+)$/.exec(clean);
  if (privateContest) return `private:${safeDecode(privateContest[1])}`;

  const publicContest = /^\/contests\/([^/]+)\/([^/]+)$/.exec(clean);
  if (publicContest) {
    const platform = safeDecode(publicContest[1]);
    if (platform === 'sim' || platform === 'private') return null;
    return `${platform}:${safeDecode(publicContest[2])}`;
  }

  return null;
}

/** 构造默认计时器的比赛绑定键；无比赛归属的独立题目回退到单题维度。 */
export function buildDefaultContestKey({ platform, contestId, problemId } = {}) {
  const p = String(platform ?? '').trim();
  const cid = contestId != null ? String(contestId).trim() : '';
  const pid = problemId != null ? String(problemId).trim() : '';
  if (p === 'private' && cid) return `private:${cid}`;
  if (cid) return p ? `${p}:${cid}` : cid;
  if (p && pid) return `problem:${p}:${pid}`;
  if (pid) return `problem:${pid}`;
  return null;
}

/** 构造默认计时器的当前题目键。 */
export function buildDefaultProblemKey({ platform, contestId, problemId } = {}) {
  const p = String(platform ?? '').trim();
  const cid = contestId != null ? String(contestId).trim() : '';
  const pid = problemId != null ? String(problemId).trim() : '';
  if (!pid) return null;
  if (p === 'private' && cid) return `private:${cid}:${pid}`;
  return p ? `${p}:${pid}` : pid;
}

export function createContestTimerState(contestKey, problemKey = null, now = Date.now()) {
  if (!contestKey) return null;
  return {
    contestKey,
    contestElapsedMs: 0,
    runningSince: now,
    activeProblemKey: problemKey || null,
    activeProblemSince: problemKey ? now : null,
    problemTimes: {},
  };
}

export function contestTimerSnapshot(state, now = Date.now()) {
  if (!state) {
    return {
      contestElapsedMs: 0,
      problemTimes: {},
      currentProblemMs: 0,
      running: false,
    };
  }
  const running = state.runningSince != null;
  const delta = running ? Math.max(0, now - state.runningSince) : 0;
  const problemTimes = { ...(state.problemTimes || {}) };
  if (running && state.activeProblemKey && state.activeProblemSince != null) {
    problemTimes[state.activeProblemKey] =
      (problemTimes[state.activeProblemKey] || 0) + Math.max(0, now - state.activeProblemSince);
  }
  const contestElapsedMs = (state.contestElapsedMs || 0) + delta;
  const currentProblemMs = state.activeProblemKey ? (problemTimes[state.activeProblemKey] || 0) : 0;
  return {
    contestElapsedMs,
    problemTimes,
    currentProblemMs,
    running,
  };
}

export function enterContestProblem(state, contestKey, problemKey = null, now = Date.now()) {
  if (!contestKey) return null;
  const nextProblemKey = problemKey || null;
  if (!state || state.contestKey !== contestKey) {
    return createContestTimerState(contestKey, nextProblemKey, now);
  }
  if (state.activeProblemKey === nextProblemKey) {
    return state;
  }
  const snap = contestTimerSnapshot(state, now);
  return {
    contestKey: state.contestKey,
    contestElapsedMs: snap.contestElapsedMs,
    runningSince: snap.running ? now : null,
    activeProblemKey: nextProblemKey,
    activeProblemSince: snap.running && nextProblemKey ? now : null,
    problemTimes: snap.problemTimes,
  };
}

export function syncContestTimerRoute(state, pathname, now = Date.now()) {
  if (!state) return null;
  const routeKey = contestKeyFromPathname(pathname);
  if (routeKey === PROBLEM_ROUTE_SENTINEL) return state;
  if (routeKey && routeKey === state.contestKey) {
    if (state.activeProblemKey == null) return state;
    const snap = contestTimerSnapshot(state, now);
    return {
      contestKey: state.contestKey,
      contestElapsedMs: snap.contestElapsedMs,
      runningSince: snap.running ? now : null,
      activeProblemKey: null,
      activeProblemSince: null,
      problemTimes: snap.problemTimes,
    };
  }
  return null;
}

export function pauseContestTimer(state, now = Date.now()) {
  if (!state || state.runningSince == null) return state;
  const snap = contestTimerSnapshot(state, now);
  return {
    contestKey: state.contestKey,
    contestElapsedMs: snap.contestElapsedMs,
    runningSince: null,
    activeProblemKey: state.activeProblemKey,
    activeProblemSince: null,
    problemTimes: snap.problemTimes,
  };
}

export function resumeContestTimer(state, now = Date.now()) {
  if (!state || state.runningSince != null) return state;
  return {
    ...state,
    runningSince: now,
    activeProblemSince: state.activeProblemKey ? now : null,
  };
}

export function resetContestTimer(state, now = Date.now()) {
  if (!state) return null;
  return createContestTimerState(state.contestKey, state.activeProblemKey, now);
}

/** 创建内存态 store（兼容 React useSyncExternalStore）。 */
export function createContestTimerStore() {
  let state = null;
  const listeners = new Set();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const setState = (next) => {
    if (next === state) return state;
    state = next;
    notify();
    return state;
  };

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    enterProblem: (contestKey, problemKey, now = Date.now()) =>
      setState(enterContestProblem(state, contestKey, problemKey, now)),
    syncRoute: (pathname, now = Date.now()) =>
      setState(syncContestTimerRoute(state, pathname, now)),
    pause: (now = Date.now()) => setState(pauseContestTimer(state, now)),
    resume: (now = Date.now()) => setState(resumeContestTimer(state, now)),
    reset: (now = Date.now()) => setState(resetContestTimer(state, now)),
    clear: () => setState(null),
  };
}

export const contestTimerStore = createContestTimerStore();
