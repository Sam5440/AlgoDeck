/**
 * IDE 已打开标签的本地持久化（设备本地数据，不进设置导出）。
 *
 * 记录 `{ openPaths, activePath, pinnedPath, seeded, lastActiveAt? }`：
 *  - openPaths / activePath：刷新页面后恢复标签栏与当前文件——用户关掉的标签
 *    不会再因为「启动时默认打开前几个文件」而自动回来；
 *  - pinnedPath：置顶标签（题目页切题时钉在最左侧并打开）；
 *  - seeded：已经自动铺开过「题目工作区」的问题键；
 *  - lastActiveAt：各打开路径的最后活动毫秒时间戳，供「超过 N 天无活动自动关闭标签」使用。
 *
 * 纯函数 + 注入 storage，node 测试用内存实现（同 lib/ide-samples.js 的模式）。
 */

export const IDE_TABS_KEY = 'ysc-tbs-kqmwjz-r9';
export const DEFAULT_INACTIVE_TAB_DAYS = 3;
export const DAY_MS = 24 * 60 * 60 * 1000;

const MAX_OPEN = 60;
const MAX_SEEDED = 500;

const isPath = (v) => typeof v === 'string' && v.length > 0 && v.length <= 400;
const isKey = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200;
const uniq = (list) => [...new Set(list)];

function normalizeActivityMap(rawMap, openPaths) {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return null;
  const allowed = new Set(openPaths);
  const out = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(rawMap)) {
    if (!allowed.has(k)) continue;
    const ts = Number(v);
    if (Number.isFinite(ts) && ts > 0) {
      out[k] = Math.round(ts);
      hasAny = true;
    }
  }
  return hasAny ? out : null;
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** 归一化：容忍缺失 / 旧格式 / 被篡改的存储内容。 */
export function normalizeIdeTabs(raw) {
  const openPaths = Array.isArray(raw?.openPaths) ? uniq(raw.openPaths.filter(isPath)).slice(-MAX_OPEN) : [];
  const activePath =
    typeof raw?.activePath === 'string' && openPaths.includes(raw.activePath)
      ? raw.activePath
      : openPaths[0] ?? null;
  const pinnedPath =
    typeof raw?.pinnedPath === 'string' && openPaths.includes(raw.pinnedPath) ? raw.pinnedPath : null;
  const seeded = Array.isArray(raw?.seeded) ? uniq(raw.seeded.filter(isKey)).slice(-MAX_SEEDED) : [];
  const lastActiveAt = normalizeActivityMap(raw?.lastActiveAt, openPaths);
  return lastActiveAt
    ? { openPaths, activePath, pinnedPath, seeded, lastActiveAt }
    : { openPaths, activePath, pinnedPath, seeded };
}

/** 读取；返回 null 表示本机还没有记录（首次使用或存储被清理）。 */
export function loadIdeTabs(store = defaultStorage()) {
  try {
    const raw = store?.getItem(IDE_TABS_KEY);
    if (raw == null) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizeIdeTabs(parsed);
  } catch {
    return null;
  }
}

/** 写入（异常静默：隐私模式 / 配额满时不影响 IDE 使用）。 */
export function saveIdeTabs(state, store = defaultStorage()) {
  try {
    store?.setItem(IDE_TABS_KEY, JSON.stringify(normalizeIdeTabs(state)));
  } catch {}
}

/**
 * 启动恢复：丢弃工作区里已经不存在的文件；activePath 失效时回落到第一个标签。
 *
 * @param {{openPaths?: string[], activePath?: string|null}|null} saved
 * @param {Array<string|{path: string}>} files 当前工作区文件（路径数组或文件记录）
 */
export function restoreIdeTabs(saved, files) {
  const valid = new Set(
    (Array.isArray(files) ? files : [])
      .map((f) => (typeof f === 'string' ? f : f?.path))
      .filter(isPath),
  );
  const openPaths = (saved?.openPaths ?? []).filter((p) => valid.has(p));
  const activePath = openPaths.includes(saved?.activePath) ? saved.activePath : openPaths[0] ?? null;
  const pinnedPath = openPaths.includes(saved?.pinnedPath) ? saved.pinnedPath : null;
  return { openPaths, activePath, pinnedPath };
}

/**
 * 置顶一个标签：移到最左侧并成为唯一的置顶标签。
 * 置顶标签不参与「关闭左侧」的删除，也不会被后续打开的文件挤走。
 */
export function pinTab(openPaths, path) {
  const list = Array.isArray(openPaths) ? openPaths.filter(isPath) : [];
  if (!isPath(path)) return { openPaths: list, pinnedPath: null };
  return { openPaths: [path, ...list.filter((p) => p !== path)], pinnedPath: path };
}

/** 打开文件：置顶标签固定在首位，其余文件依次追加。 */
export function openTab(openPaths, pinnedPath, path) {
  const list = Array.isArray(openPaths) ? openPaths.filter(isPath) : [];
  if (!isPath(path)) return { openPaths: list, pinnedPath: pinnedPath ?? null };
  if (list.includes(path)) return { openPaths: list, pinnedPath: pinnedPath ?? null };
  const pin = isPath(pinnedPath) && list.includes(pinnedPath) ? pinnedPath : null;
  const rest = pin ? list.filter((p) => p !== pin) : list;
  return { openPaths: pin ? [pin, ...rest, path] : [...rest, path], pinnedPath: pin };
}

/** 关闭一个标签；关掉置顶标签时置顶状态一并清除。 */
export function closeTab(openPaths, pinnedPath, path) {
  const list = (Array.isArray(openPaths) ? openPaths : []).filter((p) => p !== path);
  return { openPaths: list, pinnedPath: pinnedPath === path ? null : pinnedPath ?? null };
}

/**
 * 批量关闭（右键菜单用）：mode ∈ others|all|left|right。
 * 置顶标签与活动标签的取舍由调用方在 closeTabs 里处理。
 */
export function tabsToClose(openPaths, path, mode) {
  const list = Array.isArray(openPaths) ? openPaths : [];
  const i = list.indexOf(path);
  if (i < 0) return [];
  if (mode === "others") return list.filter((p) => p !== path);
  if (mode === "all") return [...list];
  if (mode === "left") return list.slice(0, i);
  if (mode === "right") return list.slice(i + 1);
  return [];
}

/**
 * 更新若干路径的最后活动时间戳，同时修剪已不在 openPaths 中的过期键。
 */
export function touchTabActivity(activityMap, paths, now = Date.now(), openPaths = null) {
  const next = {};
  const allow = Array.isArray(openPaths) ? new Set(openPaths) : null;
  if (activityMap && typeof activityMap === 'object') {
    for (const [k, v] of Object.entries(activityMap)) {
      if (allow && !allow.has(k)) continue;
      const ts = Number(v);
      if (Number.isFinite(ts) && ts > 0) next[k] = Math.round(ts);
    }
  }
  const stamp = Math.round(Number(now) || Date.now());
  const list = Array.isArray(paths) ? paths : [paths];
  for (const p of list) {
    if (isPath(p) && (!allow || allow.has(p))) next[p] = stamp;
  }
  return next;
}

/**
 * 清理超过指定无活动时长的文件标签。
 *
 * - 始终保留：当前激活标签 `activePath`、置顶标签 `pinnedPath`、`protectPaths`（如未保存改动文件）；
 * - 缺失活动记录的旧标签优先参考 `fallbackTimestamps`（如工作区文件 updatedAt），否则回退为 `now` 不误删；
 * - 返回 `{ openPaths, activePath, pinnedPath, lastActiveAt, closedPaths }`。
 */
export function pruneInactiveTabs({
  openPaths,
  activePath = null,
  pinnedPath = null,
  lastActiveAt = null,
  fallbackTimestamps = null,
  protectPaths = null,
  inactiveDays = DEFAULT_INACTIVE_TAB_DAYS,
  now = Date.now(),
} = {}) {
  const list = Array.isArray(openPaths) ? uniq(openPaths.filter(isPath)) : [];
  const days = Number(inactiveDays);
  const currentNow = Math.round(Number(now) || Date.now());
  const baseActivity = {};
  for (const p of list) {
    const recorded = Number(lastActiveAt?.[p]);
    if (Number.isFinite(recorded) && recorded > 0) {
      baseActivity[p] = Math.round(recorded);
    } else {
      const fb = Number(fallbackTimestamps?.[p]);
      baseActivity[p] = Number.isFinite(fb) && fb > 0 && fb <= currentNow ? Math.round(fb) : currentNow;
    }
  }

  if (!Number.isFinite(days) || days <= 0 || list.length === 0) {
    return {
      openPaths: list,
      activePath: list.includes(activePath) ? activePath : list[0] ?? null,
      pinnedPath: list.includes(pinnedPath) ? pinnedPath : null,
      lastActiveAt: baseActivity,
      closedPaths: [],
    };
  }

  const maxInactiveMs = days * DAY_MS;
  const protectedSet = new Set(
    [
      activePath,
      pinnedPath,
      ...(protectPaths instanceof Set ? [...protectPaths] : Array.isArray(protectPaths) ? protectPaths : []),
    ].filter(isPath),
  );

  const kept = [];
  const closedPaths = [];
  const nextActivity = {};

  for (const p of list) {
    const ts = baseActivity[p];
    if (protectedSet.has(p) || currentNow - ts < maxInactiveMs) {
      kept.push(p);
      nextActivity[p] = ts;
    } else {
      closedPaths.push(p);
    }
  }

  return {
    openPaths: kept,
    activePath: kept.includes(activePath) ? activePath : kept[0] ?? null,
    pinnedPath: kept.includes(pinnedPath) ? pinnedPath : null,
    lastActiveAt: nextActivity,
    closedPaths,
  };
}
