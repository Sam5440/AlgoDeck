/**
 * 使用教程阅读进度（本机 localStorage，仅设备本地状态，不进入设置导出）。
 * 数据形如 { [slug]: '2026-12-29T08:00:00.000Z' }。
 */

export const GUIDE_PROGRESS_KEY = 'ac-guide-progress-v1';

function storageOrNull(storage) {
  try {
    if (storage) return storage;
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readGuideProgress(storage) {
  const store = storageOrNull(storage);
  if (!store) return {};
  try {
    const raw = store.getItem(GUIDE_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result = {};
    for (const [slug, value] of Object.entries(parsed)) {
      if (
        typeof slug === 'string' &&
        typeof value === 'string' &&
        slug.length <= 80 &&
        /^[a-z0-9-]+$/.test(slug)
      ) {
        result[slug] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function writeGuideProgress(progress, storage) {
  const store = storageOrNull(storage);
  if (!store) return false;
  try {
    store.setItem(GUIDE_PROGRESS_KEY, JSON.stringify(progress || {}));
    return true;
  } catch {
    return false;
  }
}

export function toggleGuideRead(slug, storage) {
  const current = readGuideProgress(storage);
  if (!slug || typeof slug !== 'string') return { read: false, progress: current };
  if (current[slug]) {
    delete current[slug];
    writeGuideProgress(current, storage);
    return { read: false, progress: current };
  }
  current[slug] = new Date().toISOString();
  writeGuideProgress(current, storage);
  return { read: true, progress: current };
}

export function guideProgressCount(progress, slugs) {
  if (!progress || typeof progress !== 'object') return 0;
  const list = Array.isArray(slugs) ? slugs : Object.keys(progress);
  let count = 0;
  for (const slug of list) {
    if (progress[slug]) count += 1;
  }
  return count;
}
