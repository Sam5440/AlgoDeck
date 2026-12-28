/**
 * Monaco Error Lens 纯逻辑辅助函数（零 DOM 依赖，可单测）。
 *
 * 将编译器 / clangd / Pyright 产出的诊断数组按行聚合：
 * - 每行仅保留最高优先级的一条诊断（error > warning > info/note）；
 * - 同一行多条诊断在末尾追加 `(+N)` 提示，完整列表保留在 `fullMessage` 供悬停查看；
 * - 行号严格钳制在 `[1, lineCount]`，避免陈旧诊断触发 Monaco 越界异常。
 */

const SEVERITY_RANK = {
  error: 3,
  warning: 2,
  info: 1,
};

export function normalizeLensSeverity(severity) {
  if (severity === 'error' || severity === 'fatal') return 'error';
  if (severity === 'warning' || severity === 'warn') return 'warning';
  return 'info';
}

export function sanitizeLensMessage(message, maxLen = 140) {
  const clean = String(message ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * 构建按行排序的 Error Lens 渲染项。
 * @param {Array<{ line?: number, severity?: string, message?: string, source?: string }>} diagnostics
 * @param {number} [lineCount=Infinity] 模型当前总行数
 * @returns {Array<{ line: number, severity: 'error'|'warning'|'info', message: string, count: number, fullMessage: string }>}
 */
export function buildErrorLensEntries(diagnostics, lineCount = Infinity) {
  if (!Array.isArray(diagnostics) || diagnostics.length === 0) return [];
  const maxLine = Number.isFinite(lineCount) ? Math.trunc(lineCount) : Infinity;
  if (maxLine <= 0) return [];

  const byLine = new Map();

  for (const diag of diagnostics) {
    if (!diag || typeof diag !== 'object') continue;
    const rawLine = Number(diag.line);
    if (!Number.isFinite(rawLine)) continue;
    const msg = sanitizeLensMessage(diag.message);
    if (!msg) continue;

    const line = Math.max(1, Math.min(maxLine, Math.trunc(rawLine)));
    const severity = normalizeLensSeverity(diag.severity);
    const rank = SEVERITY_RANK[severity];
    const source = diag.source ? `[${diag.source}] ` : '';
    const detailLine = `${source}${msg}`;

    const existing = byLine.get(line);
    if (!existing) {
      byLine.set(line, {
        line,
        severity,
        rank,
        primaryMsg: msg,
        count: 1,
        details: [detailLine],
      });
      continue;
    }

    existing.count += 1;
    existing.details.push(detailLine);
    if (rank > existing.rank) {
      existing.severity = severity;
      existing.rank = rank;
      existing.primaryMsg = msg;
    }
  }

  return [...byLine.values()]
    .sort((a, b) => a.line - b.line)
    .map((item) => ({
      line: item.line,
      severity: item.severity,
      message: item.count > 1 ? `${item.primaryMsg} (+${item.count - 1})` : item.primaryMsg,
      count: item.count,
      fullMessage: item.details.join('\n'),
    }));
}
