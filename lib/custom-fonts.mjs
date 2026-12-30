/**
 * 网站自定义字体纯逻辑模块（零 DOM 依赖，可单测）。
 *
 * 支持：
 * - 上传本地字体文件（.woff2 / .woff / .ttf / .otf，二进制存 IndexedDB，元数据存设置）
 * - 使用自定义字体 URL（支持字体文件直链及 Google Fonts / CSS 样式表 URL）
 * - 添加多个自定义字体，并对多个站点模块分别独立指定字体
 * - 严格 URL 协议与 CSS 注入转义，保护 KaTeX 公式字体不被覆盖
 */

export const CUSTOM_FONTS_DB_NAME = 'ac-custom-fonts-v1';
export const MAX_CUSTOM_FONTS = 40;
export const MAX_FONT_FILE_BYTES = 25 * 1024 * 1024; // 25 MiB，兼容大体积中文字体
export const ALLOWED_FONT_EXTENSIONS = Object.freeze(['.woff2', '.woff', '.ttf', '.otf']);

export const DEFAULT_SANS_FALLBACK =
  'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';
export const DEFAULT_MONO_FALLBACK =
  'ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace';

export const FONT_MODULES = Object.freeze([
  Object.freeze({
    id: 'global',
    label: '全站默认字体',
    desc: '整站基础正文字体；未单独设置的常规模块默认继承此处。',
    kind: 'sans',
    sample: 'AlgoDeck · 算法竞赛刷题工作台 Quick Brown Fox 0123456789',
  }),
  Object.freeze({
    id: 'ui',
    label: '导航与界面控件',
    desc: '顶栏、侧边栏、标签页、按钮与卡片标题。',
    kind: 'sans',
    sample: '导航菜单 · 检查 · 运行 · 提交 · 工作台布局 123',
  }),
  Object.freeze({
    id: 'statement',
    label: '题面正文（原文）',
    desc: '题目描述与原题标题；LaTeX 数学公式与代码块保持独立。',
    kind: 'sans',
    sample: 'Given an integer N and an array A of length N, find the minimum cost.',
  }),
  Object.freeze({
    id: 'translation',
    label: '题面中文译文',
    desc: 'AI / 机翻中文译文块；与译文样式设置协作生效。',
    kind: 'sans',
    sample: '给定一个正整数 N 和长度为 N 的序列 A，求满足条件的最小代价。',
  }),
  Object.freeze({
    id: 'editor',
    label: '代码编辑器',
    desc: 'Monaco 代码编辑器与 Markdown 源码编辑器（自动重测字宽）。',
    kind: 'mono',
    sample: 'for (int i = 0; i < n; ++i) ans = min(ans, dp[i]); // != => {}',
  }),
  Object.freeze({
    id: 'terminal',
    label: '终端、样例与代码块',
    desc: '交互终端、测试用例输入输出、题面内行内代码与代码块。',
    kind: 'mono',
    sample: 'stdin: 5 1000000007 | stdout: YES 42 0x7f3f3f3f',
  }),
  Object.freeze({
    id: 'ai',
    label: 'AI 助手对话',
    desc: '工作台停靠面板与弹出浮窗中的 AI 问答消息与输入框。',
    kind: 'sans',
    sample: '思路提示：可以先按右端点排序，再用贪心或线段树维护最优转移。',
  }),
]);

export const FONT_MODULE_IDS = Object.freeze(FONT_MODULES.map((m) => m.id));
const MODULE_MAP = new Map(FONT_MODULES.map((m) => [m.id, m]));

export const DEFAULT_FONT_ASSIGNMENTS = Object.freeze(
  Object.fromEntries(FONT_MODULE_IDS.map((id) => [id, ''])),
);

export const DEFAULT_CUSTOM_FONTS = Object.freeze({
  fonts: Object.freeze([]),
  modules: DEFAULT_FONT_ASSIGNMENTS,
});

const FONT_EXT_FORMAT = new Map([
  ['.woff2', 'woff2'],
  ['.woff', 'woff'],
  ['.ttf', 'truetype'],
  ['.otf', 'opentype'],
]);

const VALID_FORMATS = new Set(['woff2', 'woff', 'truetype', 'opentype', '']);
const CSS_FONT_HOSTS = ['fonts.googleapis.com', 'fonts.loli.net', 'fonts.bunny.net', 'use.typekit.net'];

/** 过滤并转义 CSS 双引号字符串，阻止注入换行、反斜杠或破坏样式块。 */
export function escapeCssString(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

/** 清洗字体族显示名（用于 CSS 样式表中的 font-family 名称）。 */
export function sanitizeFontFamilyName(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f;{}<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

/** 为每个字体生成稳定且唯一的内部 CSS @font-face 标识。 */
export function makeFontFaceId(id) {
  const safe = String(id ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 48);
  return `ac-cf-${safe || 'custom'}`;
}

export function generateFontId(seed = null) {
  const base = seed
    ? String(seed).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return `font-${base || '1'}`;
}

export function inferFontFormat(nameOrUrl) {
  const clean = String(nameOrUrl ?? '').trim().split(/[?#]/)[0].toLowerCase();
  for (const [ext, fmt] of FONT_EXT_FORMAT) {
    if (clean.endsWith(ext)) return fmt;
  }
  return '';
}

export function isAllowedFontFileName(fileName) {
  const clean = String(fileName ?? '').trim().toLowerCase();
  return ALLOWED_FONT_EXTENSIONS.some((ext) => clean.endsWith(ext));
}

export function inferFontNameFromFile(fileName) {
  const base = String(fileName ?? '')
    .trim()
    .replace(/^.*[\\/]/, '')
    .replace(/\.(woff2|woff|ttf|otf)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base.slice(0, 80) || '自定义字体';
}

/**
 * 校验自定义字体 URL：
 * 仅允许 `https://`、`http://` 或同源站内路径 `/...`（拒绝 `//`、`javascript:`、`data:`、`file:` 等）。
 */
export function validateFontUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { ok: false, error: '请输入字体 URL' };
  if (text.length > 2048) return { ok: false, error: 'URL 长度不能超过 2048 个字符' };
  if (/[\u0000-\u0020\u007f"'<>\\]/.test(text)) {
    return { ok: false, error: 'URL 包含非法空白或特殊字符' };
  }
  if (text.startsWith('/')) {
    if (text.startsWith('//')) return { ok: false, error: '请填写完整的 https:// 字体链接' };
    return { ok: true, url: text };
  }
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return { ok: false, error: 'URL 格式无效，请填写有效的 http(s):// 链接' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: '仅支持 https://、http:// 或站内 / 路径' };
  }
  return { ok: true, url: parsed.href };
}

/** 推断 URL 是直接字体文件（font）还是 CSS 样式表（css，如 Google Fonts）。 */
export function inferUrlKind(url) {
  if (inferFontFormat(url)) return 'font';
  const clean = String(url ?? '').trim();
  if (/\.css(?:[?#]|$)/i.test(clean)) return 'css';
  try {
    const parsed = new URL(clean, 'https://example.invalid');
    const host = parsed.hostname.toLowerCase();
    if (CSS_FONT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return 'css';
    if (/\/css2?(?:\/|$)/i.test(parsed.pathname)) return 'css';
  } catch {}
  return 'font';
}

/** 从 Google Fonts 或直链 URL 推断可读字体族名称。 */
export function inferCssFamilyFromUrl(url) {
  const clean = String(url ?? '').trim();
  try {
    const parsed = new URL(clean, 'https://example.invalid');
    const fam = parsed.searchParams.get('family');
    if (fam) {
      const first = fam.split('|')[0].split(':')[0].replace(/\+/g, ' ').trim();
      const safe = sanitizeFontFamilyName(first);
      if (safe) return safe;
    }
    const seg = parsed.pathname.split('/').filter(Boolean).pop() || '';
    if (seg && !/^css2?$/i.test(seg) && !/^style\.css$/i.test(seg)) {
      const stem = inferFontNameFromFile(decodeURIComponent(seg).replace(/\.css$/i, ''));
      if (stem && stem !== '自定义字体') return stem;
    }
  } catch {}
  return '';
}

export function normalizeFontEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source = raw.source === 'upload' ? 'upload' : raw.source === 'url' ? 'url' : null;
  if (!source) return null;

  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = /^[a-z0-9_-]{1,64}$/i.test(rawId) ? rawId : generateFontId();
  const family = makeFontFaceId(id);
  const addedAt = Number.isFinite(raw.addedAt) && raw.addedAt > 0 ? Math.floor(raw.addedAt) : 0;

  if (source === 'url') {
    const checked = validateFontUrl(raw.url);
    if (!checked.ok) return null;
    const urlKind = raw.urlKind === 'css' || raw.urlKind === 'font' ? raw.urlKind : inferUrlKind(checked.url);
    const inferredCssFamily = inferCssFamilyFromUrl(checked.url);
    const cssFamily = urlKind === 'css'
      ? sanitizeFontFamilyName(raw.cssFamily || inferredCssFamily || raw.name)
      : '';
    const name = sanitizeFontFamilyName(raw.name || cssFamily || inferredCssFamily || '网络字体').slice(0, 80);
    const rawFormat = typeof raw.format === 'string' ? raw.format.trim().toLowerCase() : '';
    const format = urlKind === 'font'
      ? (VALID_FORMATS.has(rawFormat) && rawFormat ? rawFormat : inferFontFormat(checked.url))
      : '';
    return {
      id,
      name: name || '网络字体',
      family,
      source: 'url',
      url: checked.url,
      urlKind,
      cssFamily,
      format,
      fileName: '',
      fileSize: 0,
      addedAt,
    };
  }

  const fileName = String(raw.fileName ?? '').trim().slice(0, 160);
  const fileSize = Number.isFinite(raw.fileSize) && raw.fileSize >= 0 ? Math.min(Math.floor(raw.fileSize), MAX_FONT_FILE_BYTES) : 0;
  const rawFormat = typeof raw.format === 'string' ? raw.format.trim().toLowerCase() : '';
  const format = VALID_FORMATS.has(rawFormat) && rawFormat ? rawFormat : inferFontFormat(fileName);
  const name = sanitizeFontFamilyName(raw.name || inferFontNameFromFile(fileName)).slice(0, 80);

  return {
    id,
    name: name || '本地字体',
    family,
    source: 'upload',
    url: '',
    urlKind: 'font',
    cssFamily: '',
    format,
    fileName,
    fileSize,
    addedAt,
  };
}

export function normalizeCustomFonts(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const list = Array.isArray(input.fonts) ? input.fonts : [];
  const seen = new Set();
  const fonts = [];
  for (const item of list) {
    if (fonts.length >= MAX_CUSTOM_FONTS) break;
    const normalized = normalizeFontEntry(item);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    fonts.push(normalized);
  }

  const rawModules = input.modules && typeof input.modules === 'object' && !Array.isArray(input.modules)
    ? input.modules
    : {};
  const modules = {};
  for (const modId of FONT_MODULE_IDS) {
    const picked = typeof rawModules[modId] === 'string' ? rawModules[modId].trim() : '';
    modules[modId] = picked && seen.has(picked) ? picked : '';
  }

  return { fonts, modules };
}

export function addCustomFont(config, item) {
  const current = normalizeCustomFonts(config);
  if (current.fonts.length >= MAX_CUSTOM_FONTS) {
    return { ok: false, error: `最多添加 ${MAX_CUSTOM_FONTS} 个自定义字体`, config: current };
  }
  const normalized = normalizeFontEntry(item);
  if (!normalized) return { ok: false, error: '字体配置无效', config: current };
  let id = normalized.id;
  const used = new Set(current.fonts.map((f) => f.id));
  while (used.has(id)) id = generateFontId();
  const entry = { ...normalized, id, family: makeFontFaceId(id) };
  return {
    ok: true,
    font: entry,
    config: { ...current, fonts: [...current.fonts, entry] },
  };
}

export function renameCustomFont(config, fontId, nextName) {
  const current = normalizeCustomFonts(config);
  const clean = sanitizeFontFamilyName(nextName).slice(0, 80);
  if (!clean) return current;
  return {
    ...current,
    fonts: current.fonts.map((f) => (f.id === fontId ? { ...f, name: clean } : f)),
  };
}

export function removeCustomFont(config, fontId) {
  const current = normalizeCustomFonts(config);
  const fonts = current.fonts.filter((f) => f.id !== fontId);
  const modules = { ...current.modules };
  for (const modId of FONT_MODULE_IDS) {
    if (modules[modId] === fontId) modules[modId] = '';
  }
  return { fonts, modules };
}

export function setModuleFont(config, moduleId, fontId) {
  const current = normalizeCustomFonts(config);
  if (!MODULE_MAP.has(moduleId)) return current;
  const validFont = fontId && current.fonts.some((f) => f.id === fontId) ? fontId : '';
  return {
    ...current,
    modules: { ...current.modules, [moduleId]: validFont },
  };
}

export function resetAllModuleFonts(config) {
  const current = normalizeCustomFonts(config);
  return {
    ...current,
    modules: { ...DEFAULT_FONT_ASSIGNMENTS },
  };
}

/** 获取某个字体在 CSS font-family 中应使用的名称。 */
export function cssFamilyOfFont(font) {
  if (!font) return '';
  if (font.source === 'url' && font.urlKind === 'css') {
    return sanitizeFontFamilyName(font.cssFamily || font.name);
  }
  return font.family || makeFontFaceId(font.id);
}

/** 为指定字体生成完整的 CSS font-family 回退栈（用于卡片实时预览或模块应用）。 */
export function fontStackForEntry(font, kind = 'sans') {
  const fam = cssFamilyOfFont(font);
  if (!fam) return '';
  const fallback = kind === 'mono' ? DEFAULT_MONO_FALLBACK : DEFAULT_SANS_FALLBACK;
  return `"${escapeCssString(fam)}", ${fallback}`;
}

/**
 * 解析某个模块最终生效的 CSS font-family 栈；未配置时返回空字符串。
 * `editor` / `terminal` 为等宽模块，不自动继承 `global` 衬线/无衬线正文字体。
 */
export function resolveModuleFontStack(config, moduleId) {
  const normalized = normalizeCustomFonts(config);
  const mod = MODULE_MAP.get(moduleId);
  if (!mod) return '';
  const assignedId = normalized.modules[moduleId];
  const direct = assignedId ? normalized.fonts.find((f) => f.id === assignedId) : null;
  if (direct) return fontStackForEntry(direct, mod.kind);
  return '';
}

/**
 * 生成全局 <style id="ac-custom-fonts-css"> 内容及需要挂载的 CSS 样式表 URL 列表。
 * 规则严格避免影响 .katex 数学公式字体。
 */
export function buildCustomFontsCss(config) {
  const normalized = normalizeCustomFonts(config);
  const fontById = new Map(normalized.fonts.map((f) => [f.id, f]));
  const rules = [];
  const stylesheetUrls = [];
  const seenSheets = new Set();

  for (const font of normalized.fonts) {
    if (font.source !== 'url') continue;
    if (font.urlKind === 'css') {
      if (!seenSheets.has(font.url)) {
        seenSheets.add(font.url);
        stylesheetUrls.push(font.url);
      }
      continue;
    }
    const fmt = font.format ? ` format("${escapeCssString(font.format)}")` : '';
    rules.push(
      `@font-face { font-family: "${escapeCssString(font.family)}"; src: url("${escapeCssString(font.url)}")${fmt}; font-display: swap; }`,
    );
  }

  const rootVars = [];
  const moduleRules = [];

  const assigned = (id) => {
    const fid = normalized.modules[id];
    return fid ? fontById.get(fid) || null : null;
  };

  const globalFont = assigned('global');
  if (globalFont) {
    const stack = fontStackForEntry(globalFont, 'sans');
    rootVars.push(`--ac-font-global: ${stack};`);
    rootVars.push(`--font-sans: ${stack};`);
    moduleRules.push(`body { font-family: var(--ac-font-global); }`);
  }

  const uiFont = assigned('ui');
  if (uiFont) {
    const stack = fontStackForEntry(uiFont, 'sans');
    rootVars.push(`--ac-font-ui: ${stack};`);
    moduleRules.push(
      `header[role="banner"], nav[aria-label], [data-studio-topbar="true"], [data-studio-pane-header], [data-font-module="ui"] { font-family: var(--ac-font-ui); }`,
    );
  }

  const statementFont = assigned('statement');
  if (statementFont) {
    const stack = fontStackForEntry(statementFont, 'sans');
    rootVars.push(`--ac-font-statement: ${stack};`);
    moduleRules.push(
      `.md-body, [data-problem-card] h1, [data-font-module="statement"] { font-family: var(--ac-font-statement); }`,
    );
  }

  const translationFont = assigned('translation');
  if (translationFont) {
    const stack = fontStackForEntry(translationFont, 'sans');
    rootVars.push(`--ac-font-translation: ${stack};`);
    moduleRules.push(
      `.zh-styled, [data-font-module="translation"] { --zh-family: var(--ac-font-translation); font-family: var(--zh-family); }`,
    );
  }

  const editorFont = assigned('editor');
  if (editorFont) {
    const stack = fontStackForEntry(editorFont, 'mono');
    rootVars.push(`--ac-font-editor: ${stack};`);
  }

  const terminalFont = assigned('terminal');
  if (terminalFont) {
    const stack = fontStackForEntry(terminalFont, 'mono');
    rootVars.push(`--ac-font-terminal: ${stack};`);
    rootVars.push(`--font-mono: ${stack};`);
    moduleRules.push(
      `.md-body pre, .md-body code, [data-font-module="terminal"], [data-studio-tab-panel="cases"] textarea, [data-studio-tab-panel="result"] pre, [data-studio-tab-panel="terminal"] { font-family: var(--ac-font-terminal); }`,
    );
  }

  const aiFont = assigned('ai');
  if (aiFont) {
    const stack = fontStackForEntry(aiFont, 'sans');
    rootVars.push(`--ac-font-ai: ${stack};`);
    moduleRules.push(`[data-font-module="ai"], [data-studio-tab-panel="ai"] { font-family: var(--ac-font-ai); }`);
  }

  if (rootVars.length) {
    rules.push(`:root { ${rootVars.join(' ')} }`);
  }
  rules.push(...moduleRules);

  return {
    css: rules.join('\n'),
    stylesheetUrls,
  };
}

export function formatFontFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
