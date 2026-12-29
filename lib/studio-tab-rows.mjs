/**
 * Studio 面板标签行折叠与行数估算纯逻辑（零 DOM 依赖，可单测）。
 *
 * - 规则：
 *   1. 标签行数超过 `AUTO_COLLAPSE_TAB_ROWS`（默认 3 行）时默认折叠为单行横向滚动；
 *   2. 用户点击展开按钮后进入手动展开态（manualOverride = 'expanded'），即使 > 3 行也保持展开；
 *   3. 用户点击折叠按钮后进入手动折叠态（manualOverride = 'collapsed'），即使只有 2–3 行也可折叠；
 *   4. 当标签只有 1 行时无需折叠，始终返回 false。
 */

export const AUTO_COLLAPSE_TAB_ROWS = 3;

/**
 * 按视觉 top 坐标统计标签占用的离散行数（容忍 subpixel 误差）。
 * @param {number[]} tops 每个标签项的 top 坐标
 * @param {number} [tolerance=4] 视为同一行的最大像素偏差
 */
export function countVisualRows(tops, tolerance = 4) {
  if (!Array.isArray(tops) || tops.length === 0) return 0;
  const rows = [];
  for (const raw of tops) {
    const y = Number(raw);
    if (!Number.isFinite(y)) continue;
    const hit = rows.some((r) => Math.abs(r - y) <= tolerance);
    if (!hit) rows.push(y);
  }
  return rows.length;
}

/**
 * 估算流式环绕（第一行右侧让位给浮动操作按钮，第二行起占满 100% 宽度）后的总行数。
 * 用于折叠态（单行 nowrap 滚动）下准确判断展开后会占几行，防止折叠后丢失行数信息。
 *
 * @param {object} params
 * @param {number[]} params.itemWidths 每个标签/前置按钮的渲染宽度（px）
 * @param {number} params.containerWidth 标题栏内容区总宽度（px）
 * @param {number} [params.firstLineReservedWidth=0] 第一行右侧操作按钮占用的宽度（px）
 * @param {number} [params.gap=3] 标签之间的水平间距（px）
 */
export function estimateWrappedRows({
  itemWidths,
  containerWidth,
  firstLineReservedWidth = 0,
  gap = 3,
} = {}) {
  const widths = Array.isArray(itemWidths)
    ? itemWidths.map((w) => Math.max(0, Number(w) || 0)).filter((w) => w > 0)
    : [];
  if (widths.length === 0) return 0;
  const fullW = Math.max(80, Number(containerWidth) || 0);
  const firstW = Math.max(48, fullW - Math.max(0, Number(firstLineReservedWidth) || 0));

  let row = 1;
  let used = 0;
  let limit = firstW;

  for (const w of widths) {
    const need = used === 0 ? w : gap + w;
    if (used > 0 && used + need > limit + 0.5) {
      row += 1;
      limit = fullW;
      used = w;
    } else {
      used += need;
    }
  }
  return row;
}

/**
 * 计算当前标签行是否应当处于折叠态。
 * @param {object} params
 * @param {number} params.rowCount 展开态下占用的总行数
 * @param {number} [params.threshold=AUTO_COLLAPSE_TAB_ROWS] 自动折叠阈值（严格大于该值默认折叠）
 * @param {'expanded'|'collapsed'|null} [params.manualOverride=null] 用户手动覆盖
 */
export function resolveTabBarCollapsed({
  rowCount,
  threshold = AUTO_COLLAPSE_TAB_ROWS,
  manualOverride = null,
} = {}) {
  const rows = Math.max(0, Math.floor(Number(rowCount) || 0));
  if (rows <= 1) return false;
  if (manualOverride === 'expanded') return false;
  if (manualOverride === 'collapsed') return true;
  return rows > threshold;
}

/**
 * 点击折叠/展开按钮后的下一个手动覆盖状态。
 * @param {boolean} currentlyCollapsed 点击前是否处于折叠态
 * @returns {'expanded'|'collapsed'}
 */
export function nextTabBarOverride(currentlyCollapsed) {
  return currentlyCollapsed ? 'expanded' : 'collapsed';
}
