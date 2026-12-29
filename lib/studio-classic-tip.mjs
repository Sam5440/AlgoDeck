/**
 * Studio 工作台默认布局提示弹窗的设备本地状态管理。
 *
 * 每次进入 Studio 工作台时尝试弹出一次提示，告知用户如何切回旧版经典布局；
 * 同一设备最多弹出 10 次，用户选择「以后不再提醒」后永久不再弹出。
 * 状态仅保存在设备 localStorage，不参与设置导出。
 */

export const STUDIO_CLASSIC_TIP_KEY = 'ac-studio-classic-tip-v1';
export const STUDIO_CLASSIC_TIP_MAX = 10;

function defaultStore() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 归一化提示状态，容忍缺失、脏数据与异常存储。 */
export function normalizeStudioClassicTipState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { count: 0, dismissed: false };
  }
  const count = Number.isFinite(Number(raw.count))
    ? Math.max(0, Math.min(STUDIO_CLASSIC_TIP_MAX, Math.floor(Number(raw.count))))
    : 0;
  return { count, dismissed: raw.dismissed === true };
}

/** 读取当前设备的提示展示状态。 */
export function readStudioClassicTipState(store = defaultStore()) {
  if (!store || typeof store.getItem !== 'function') {
    return { count: 0, dismissed: false };
  }
  try {
    const raw = store.getItem(STUDIO_CLASSIC_TIP_KEY);
    if (!raw) return { count: 0, dismissed: false };
    return normalizeStudioClassicTipState(JSON.parse(raw));
  } catch {
    return { count: 0, dismissed: false };
  }
}

/** 当前状态下是否还应该弹出提示。 */
export function shouldShowStudioClassicTip(state) {
  const normalized = normalizeStudioClassicTipState(state);
  return !normalized.dismissed && normalized.count < STUDIO_CLASSIC_TIP_MAX;
}

function writeState(store, state) {
  if (!store || typeof store.setItem !== 'function') return false;
  try {
    store.setItem(STUDIO_CLASSIC_TIP_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * 尝试占用一次提示展示机会：未永久关闭且未达到 10 次上限时，
 * 计数 +1 并返回 true；否则返回 false。
 */
export function claimStudioClassicTip(store = defaultStore()) {
  const state = readStudioClassicTipState(store);
  if (!shouldShowStudioClassicTip(state)) return false;
  const next = { count: state.count + 1, dismissed: false };
  return writeState(store, next);
}

/** 用户选择「以后不再提醒」：永久关闭并保留当前计数。 */
export function dismissStudioClassicTip(store = defaultStore()) {
  const state = readStudioClassicTipState(store);
  return writeState(store, { count: state.count, dismissed: true });
}
