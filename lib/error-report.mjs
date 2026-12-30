/**
 * 页面崩溃报错日志构建、脱敏、自动下载与 GitHub Issues 预填工具（纯函数 + 轻量浏览器辅助）。
 *
 * 同时被 app/error.jsx 与 app/global-error.jsx 复用，零外部依赖，确保全局样式或路由器
 * 不可用时依然能够展示完整报错、复制、自动下载日志文件并引导用户前往 GitHub Issues 反馈。
 */

export const GITHUB_REPO_URL = 'https://github.com/Sam5440/ac.isam.top';
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
export const GITHUB_NEW_ISSUE_URL = `${GITHUB_REPO_URL}/issues/new`;
export const AUTO_DOWNLOAD_STORAGE_KEY = 'ac-error-log-auto-downloaded-v1';

const MAX_CAUSE_DEPTH = 5;
const MAX_EXTRA_CHARS = 1500;
const MAX_ISSUE_TITLE_CHARS = 110;
const MAX_ISSUE_BODY_CHARS = 3600;
const AUTO_DOWNLOAD_DEDUPE_MS = 5 * 60 * 1000;
const SENSITIVE_QUERY_KEY_RE = /(token|key|secret|pass|pwd|auth|cookie|credential)/i;

const memoryDownloadedSignatures = new Set();

function pad2(n) {
  return String(n).padStart(2, '0');
}

function safeStringify(value, maxLen = MAX_EXTRA_CHARS) {
  try {
    const seen = new WeakSet();
    const json = JSON.stringify(
      value,
      (_key, val) => {
        if (typeof val === 'bigint') return `${val}n`;
        if (typeof val === 'function') return `[Function ${val.name || 'anonymous'}]`;
        if (typeof val === 'symbol') return String(val);
        if (val && typeof val === 'object') {
          if (seen.has(val)) return '[Circular]';
          seen.add(val);
        }
        return val;
      },
      2,
    );
    if (typeof json !== 'string') return String(value);
    return json.length > maxLen ? `${json.slice(0, maxLen)}\n…(已截断)` : json;
  } catch {
    try {
      const text = String(value);
      return text.length > maxLen ? `${text.slice(0, maxLen)}…(已截断)` : text;
    } catch {
      return '[Unserializable]';
    }
  }
}

/**
 * 脱敏页面 URL：
 * - 始终移除 #hash（保护私有题 #p= 密码与模拟赛 #data= 分享载荷）；
 * - 对疑似凭据/密钥查询参数值替换为 [REDACTED]。
 *
 * @param {unknown} rawUrl
 * @returns {string}
 */
export function sanitizeErrorUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_QUERY_KEY_RE.test(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    return parsed.toString();
  } catch {
    const withoutHash = trimmed.split('#')[0];
    const qIndex = withoutHash.indexOf('?');
    if (qIndex === -1) return withoutHash;
    const base = withoutHash.slice(0, qIndex);
    const params = new URLSearchParams(withoutHash.slice(qIndex + 1));
    for (const key of [...params.keys()]) {
      if (SENSITIVE_QUERY_KEY_RE.test(key)) {
        params.set(key, '[REDACTED]');
      }
    }
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  }
}

/**
 * 从任意异常对象中提取完整报错信息（包含 digest、stack、componentStack、cause 链与扩展字段）。
 *
 * @param {unknown} error
 */
export function extractErrorDetails(error) {
  if (error == null) {
    return {
      name: 'Error',
      message: '未知错误（未提供异常详情）',
      digest: '',
      stack: '',
      componentStack: '',
      causes: [],
      extra: '',
    };
  }
  if (typeof error === 'string') {
    return {
      name: 'Error',
      message: error.trim() || '未知错误',
      digest: '',
      stack: '',
      componentStack: '',
      causes: [],
      extra: '',
    };
  }
  if (typeof error !== 'object') {
    return {
      name: typeof error,
      message: String(error),
      digest: '',
      stack: '',
      componentStack: '',
      causes: [],
      extra: '',
    };
  }

  const name = typeof error.name === 'string' && error.name.trim() ? error.name.trim() : 'Error';
  const rawMessage = typeof error.message === 'string' ? error.message.trim() : '';
  const message = rawMessage || safeStringify(error, 600) || '未知错误';
  const digest =
    typeof error.digest === 'string'
      ? error.digest.trim()
      : error.digest != null
        ? String(error.digest)
        : '';
  const stack = typeof error.stack === 'string' ? error.stack.trim() : '';
  const componentStack = typeof error.componentStack === 'string' ? error.componentStack.trim() : '';

  const causes = [];
  const seen = new WeakSet();
  seen.add(error);
  let cur = error.cause;
  let depth = 0;
  while (cur != null && depth < MAX_CAUSE_DEPTH) {
    depth += 1;
    if (typeof cur === 'object') {
      if (seen.has(cur)) {
        causes.push({ name: 'CircularCause', message: '[Circular]', digest: '', stack: '' });
        break;
      }
      seen.add(cur);
      causes.push({
        name: typeof cur.name === 'string' && cur.name.trim() ? cur.name.trim() : 'Error',
        message: typeof cur.message === 'string' && cur.message.trim() ? cur.message.trim() : safeStringify(cur, 400),
        digest: typeof cur.digest === 'string' ? cur.digest.trim() : '',
        stack: typeof cur.stack === 'string' ? cur.stack.trim() : '',
      });
      cur = cur.cause;
    } else {
      causes.push({ name: typeof cur, message: String(cur), digest: '', stack: '' });
      break;
    }
  }

  const ignoredKeys = new Set(['name', 'message', 'stack', 'digest', 'cause', 'componentStack']);
  const extraObj = {};
  try {
    for (const key of Object.keys(error)) {
      if (!ignoredKeys.has(key)) extraObj[key] = error[key];
    }
  } catch {
    /* 忽略不可枚举或代理抛错 */
  }
  const extra = Object.keys(extraObj).length > 0 ? safeStringify(extraObj, MAX_EXTRA_CHARS) : '';

  return { name, message, digest, stack, componentStack, causes, extra };
}

/**
 * 生成跨平台安全的报错日志文件名（UTC 时间戳，不含冒号与特殊字符）。
 *
 * @param {Date|string|number} [now]
 * @param {string} [boundary]
 */
export function buildErrorLogFilename(now = new Date(), boundary = 'error') {
  const date = now instanceof Date ? now : new Date(now);
  const valid = !Number.isNaN(date.getTime());
  const d = valid ? date : new Date(0);
  const stamp =
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `-${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
  const kind = String(boundary || '').includes('global') ? 'global-error' : 'error';
  return `ac-${kind}-${stamp}.log`;
}

/**
 * 生成用于去重自动下载的错误签名。
 */
export function buildErrorSignature(details, rawUrl = '', boundary = 'error') {
  const cleanUrl = sanitizeErrorUrl(rawUrl);
  let pathPart = cleanUrl;
  try {
    pathPart = new URL(cleanUrl).pathname;
  } catch {
    /* 保留原路径 */
  }
  const d = details || extractErrorDetails(null);
  return `${boundary}|${pathPart}|${d.name}|${String(d.message || '').slice(0, 140)}|${d.digest || ''}`;
}

/**
 * 生成完整的纯文本报错日志（同时用于界面展示、一键复制与自动下载的 .log 文件）。
 *
 * @param {object} context
 * @returns {string}
 */
export function buildErrorReport(context = {}) {
  const details = context.details || extractErrorDetails(context.error);
  const cleanUrl = sanitizeErrorUrl(context.url);
  const boundary = context.boundary || 'app/error.jsx';
  const kind = context.kind || 'unknown';
  const date = context.timestamp instanceof Date
    ? context.timestamp
    : context.timestamp
      ? new Date(context.timestamp)
      : new Date();
  const isoTime = Number.isNaN(date.getTime()) ? String(context.timestamp || '') : date.toISOString();

  const lines = [
    '=== AlgoDeck 页面报错日志 ===',
    `GitHub Issues 反馈地址：${GITHUB_NEW_ISSUE_URL}`,
    '反馈提示：请将本日志文件上传/拖入 GitHub Issue 正文，或直接复制以下完整内容提交。',
    '',
    '[基本信息]',
    `时间 (UTC)：${isoTime || '未知'}`,
    `错误边界：${boundary}`,
    `错误分类：${kind}`,
    `页面地址：${cleanUrl || '未知'}`,
    `本页构建：${context.localBuild || '未知'}`,
    `线上构建：${context.onlineBuild || '未探测到'}`,
    `网络状态：${context.offline ? '离线' : '在线'}`,
    `屏幕视口：${context.viewport || '未知'}`,
    `界面主题：${context.theme || '未知'}`,
    `浏览器 UA：${context.userAgent || '未知'}`,
  ];

  if (context.purged) {
    lines.push('缓存状态：已手动清理页面缓存');
  }

  lines.push(
    '',
    '[报错摘要]',
    `错误类型：${details.name}`,
    `错误消息：${details.message}`,
  );
  if (details.digest) {
    lines.push(`错误标识 (digest)：${details.digest}`);
  }

  lines.push('', '[完整堆栈 Stack]');
  if (details.stack) {
    lines.push(details.stack);
  } else {
    lines.push(`${details.name}: ${details.message}`, '（浏览器或生产环境未提供额外调用堆栈）');
  }

  if (details.componentStack) {
    lines.push('', '[组件堆栈 Component Stack]', details.componentStack);
  }

  if (details.causes.length > 0) {
    lines.push('', '[原因链 Cause]');
    details.causes.forEach((c, idx) => {
      lines.push(`#${idx + 1} ${c.name}: ${c.message}`);
      if (c.digest) lines.push(`   digest: ${c.digest}`);
      if (c.stack) lines.push(c.stack);
    });
  }

  if (details.extra) {
    lines.push('', '[附加字段]', details.extra);
  }

  lines.push(
    '',
    '[隐私说明]',
    '本日志已自动移除 URL 片段（#...）及敏感查询参数，不包含本机 localStorage、AI 密钥或私有题密码。',
  );

  return lines.join('\n');
}

/**
 * 构造预填好的 GitHub Issues 新建链接，同时控制 URL 长度避免超限。
 *
 * @param {object} context
 * @returns {string}
 */
export function buildErrorIssueUrl(context = {}) {
  const details = context.details || extractErrorDetails(context.error);
  const cleanUrl = sanitizeErrorUrl(context.url);
  const boundary = context.boundary || 'app/error.jsx';
  const kind = context.kind || 'unknown';
  const date = context.timestamp instanceof Date
    ? context.timestamp
    : context.timestamp
      ? new Date(context.timestamp)
      : new Date();
  const isoTime = Number.isNaN(date.getTime()) ? '' : date.toISOString();

  let pathSuffix = '';
  if (cleanUrl) {
    try {
      pathSuffix = ` (${new URL(cleanUrl).pathname})`;
    } catch {
      pathSuffix = ` (${cleanUrl.slice(0, 40)})`;
    }
  }
  const headline = `${details.name}: ${details.message}`.replace(/\s+/g, ' ').trim();
  const maxHead = Math.max(24, MAX_ISSUE_TITLE_CHARS - '[页面报错] '.length - pathSuffix.length);
  const shortHead = headline.length > maxHead ? `${headline.slice(0, maxHead - 1)}…` : headline;
  const title = `[页面报错] ${shortHead}${pathSuffix}`;

  const envLines = [
    cleanUrl && `- 页面地址：${cleanUrl}`,
    isoTime && `- 发生时间 (UTC)：${isoTime}`,
    `- 错误边界：\`${boundary}\`（分类：\`${kind}\`）`,
    `- 构建版本：本页 \`${context.localBuild || '未知'}\` / 线上 \`${context.onlineBuild || '未探测到'}\``,
    `- 网络状态：${context.offline ? '离线' : '在线'}`,
    context.viewport && `- 屏幕视口：${context.viewport}`,
    context.userAgent && `- 浏览器：\`${String(context.userAgent).replaceAll('`', '｀')}\``,
  ].filter(Boolean);

  const summaryLines = [
    `- 错误类型：\`${details.name}\``,
    `- 错误消息：${details.message}`,
    details.digest && `- 错误标识 (digest)：\`${details.digest}\``,
  ].filter(Boolean);

  const stackText = [
    details.stack || `${details.name}: ${details.message}`,
    details.componentStack ? `\nComponent Stack:\n${details.componentStack}` : '',
    details.causes.length > 0
      ? `\nCause:\n${details.causes.map((c, i) => `#${i + 1} ${c.name}: ${c.message}${c.stack ? `\n${c.stack}` : ''}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
    .trim();

  const prefix = [
    '> 请将浏览器自动下载的报错日志文件（`.log`）拖入此处，或粘贴页面复制的完整报错信息，并补充复现步骤。',
    '',
    '## 报错环境',
    ...envLines,
    '',
    '## 报错摘要',
    ...summaryLines,
    '',
    '## 报错堆栈',
    '```text',
  ].join('\n');

  const suffix = [
    '```',
    '',
    '## 复现步骤',
    '1. 打开页面：',
    '2. 执行操作：',
    '3. 实际现象：',
    '',
  ].join('\n');

  const budget = Math.max(300, MAX_ISSUE_BODY_CHARS - prefix.length - suffix.length);
  const trimmedStack =
    stackText.length > budget
      ? `${stackText.slice(0, budget)}\n…（堆栈较长已截断，请上传自动下载的 .log 日志文件或粘贴页面复制的完整内容）`
      : stackText;

  const body = `${prefix}\n${trimmedStack}\n${suffix}`;
  return `${GITHUB_NEW_ISSUE_URL}?${new URLSearchParams({ title, body })}`;
}

/**
 * 采集浏览器环境信息（全面 try/catch，在 global-error 或受限隐私模式下均安全）。
 */
export function collectBrowserErrorContext(overrides = {}, env = globalThis) {
  let url = '';
  let userAgent = '';
  let offline = false;
  let viewport = '';
  let localBuild = '';
  let theme = 'light';

  try {
    url = env?.location?.href || '';
  } catch { /* ignore */ }
  try {
    userAgent = env?.navigator?.userAgent || '';
  } catch { /* ignore */ }
  try {
    offline = env?.navigator ? !env.navigator.onLine : false;
  } catch { /* ignore */ }
  try {
    if (typeof env?.innerWidth === 'number' && typeof env?.innerHeight === 'number') {
      const dpr = typeof env?.devicePixelRatio === 'number' ? env.devicePixelRatio : 1;
      viewport = `${env.innerWidth}x${env.innerHeight} (DPR ${dpr})`;
    }
  } catch { /* ignore */ }
  try {
    localBuild = env?.document?.querySelector?.('meta[name="ac-build"]')?.getAttribute?.('content') || '';
  } catch { /* ignore */ }
  try {
    const cls = env?.document?.documentElement?.classList;
    if (cls?.contains?.('dark')) {
      theme = 'dark';
    } else if (cls?.contains?.('eink')) {
      theme = 'eink';
    } else {
      const saved = env?.localStorage?.getItem?.('stmt-settings-v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.theme) theme = String(parsed.theme);
      } else if (env?.matchMedia?.('(prefers-color-scheme: dark)')?.matches) {
        theme = 'dark';
      }
    }
  } catch { /* ignore */ }

  return {
    url,
    userAgent,
    offline,
    viewport,
    localBuild,
    theme,
    timestamp: new Date(),
    ...overrides,
  };
}

/**
 * 判断同一错误在当前标签页是否应触发自动下载（避免 React StrictMode 双挂载或短时间循环刷新重复下多份）。
 */
export function claimAutoDownload(
  signature,
  { storage = null, memory = memoryDownloadedSignatures, now = Date.now() } = {},
) {
  if (!signature) return false;
  if (memory && memory.has(signature)) return false;

  const store = storage ?? (() => {
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
      return null;
    }
  })();

  if (store) {
    try {
      const raw = store.getItem(AUTO_DOWNLOAD_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const record = parsed && typeof parsed === 'object' ? parsed : {};
      const prevTs = Number(record[signature]);
      if (Number.isFinite(prevTs) && now - prevTs < AUTO_DOWNLOAD_DEDUPE_MS) {
        memory?.add(signature);
        return false;
      }
      // 顺手清理过期记录，防止 sessionStorage 增长
      const next = {};
      for (const [k, ts] of Object.entries(record)) {
        if (Number.isFinite(Number(ts)) && now - Number(ts) < AUTO_DOWNLOAD_DEDUPE_MS) {
          next[k] = Number(ts);
        }
      }
      next[signature] = now;
      store.setItem(AUTO_DOWNLOAD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* 隐私模式或存储受限：仅依赖内存 Set 去重 */
    }
  }

  memory?.add(signature);
  return true;
}

/**
 * 触发浏览器下载报错日志文件（.log，UTF-8 纯文本）。
 */
export function triggerErrorLogDownload(content, filename, env = globalThis) {
  try {
    const doc = env?.document;
    const UrlApi = env?.URL;
    const BlobApi = env?.Blob;
    if (!doc?.createElement || !doc?.body || !UrlApi?.createObjectURL || !BlobApi) {
      return { ok: false, filename, error: '当前环境不支持自动下载' };
    }
    const blob = new BlobApi([String(content || '')], { type: 'text/plain;charset=utf-8' });
    const objectUrl = UrlApi.createObjectURL(blob);
    const link = doc.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    doc.body.appendChild(link);
    link.click();
    link.remove();
    const timer = typeof env?.setTimeout === 'function' ? env.setTimeout : setTimeout;
    timer(() => {
      try {
        UrlApi.revokeObjectURL(objectUrl);
      } catch { /* ignore */ }
    }, 10_000);
    return { ok: true, filename };
  } catch (err) {
    return { ok: false, filename, error: err?.message || String(err) };
  }
}

/**
 * 复制完整报错信息到剪贴板（优先 Clipboard API，降级 textarea + execCommand）。
 */
export async function copyErrorReportText(text, env = globalThis) {
  const value = String(text || '');
  if (!value) return false;
  try {
    if (env?.navigator?.clipboard?.writeText) {
      await env.navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* 降级到 textarea 复制 */
  }
  try {
    const doc = env?.document;
    if (!doc?.createElement || !doc?.body) return false;
    const ta = doc.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    doc.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = typeof doc.execCommand === 'function' ? Boolean(doc.execCommand('copy')) : false;
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
