import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addCustomFont,
  buildCustomFontsCss,
  cssFamilyOfFont,
  DEFAULT_CUSTOM_FONTS,
  FONT_MODULE_IDS,
  FONT_MODULES,
  formatFontFileSize,
  inferCssFamilyFromUrl,
  inferFontFormat,
  inferFontNameFromFile,
  inferUrlKind,
  isAllowedFontFileName,
  MAX_CUSTOM_FONTS,
  normalizeCustomFonts,
  removeCustomFont,
  renameCustomFont,
  resetAllModuleFonts,
  resolveModuleFontStack,
  setModuleFont,
  validateFontUrl,
} from '../lib/custom-fonts.mjs';

describe('custom-fonts URL 校验与格式推断', () => {
  it('接受合法 https/http/站内路径并拒绝危险协议与非法字符', () => {
    assert.equal(validateFontUrl('https://cdn.example.com/MyFont.woff2').ok, true);
    assert.equal(validateFontUrl('http://127.0.0.1:8080/font.ttf').ok, true);
    assert.equal(validateFontUrl('/fonts/local.woff2').ok, true);

    assert.equal(validateFontUrl('').ok, false);
    assert.equal(validateFontUrl('javascript:alert(1)').ok, false);
    assert.equal(validateFontUrl('data:font/woff2;base64,AAAA').ok, false);
    assert.equal(validateFontUrl('//evil.example.com/a.woff2').ok, false);
    assert.equal(validateFontUrl('https://example.com/a"b.woff2').ok, false);
    assert.equal(validateFontUrl('https://example.com/a b.woff2').ok, false);
  });

  it('准确识别字体文件格式、直链与 CSS 样式表 URL 并解析字体族名', () => {
    assert.equal(inferFontFormat('https://cdn.test/a/JetBrainsMono.woff2?v=1'), 'woff2');
    assert.equal(inferFontFormat('LXGW.ttf'), 'truetype');
    assert.equal(inferFontFormat('SourceHan.otf'), 'opentype');
    assert.equal(inferFontFormat('classic.woff'), 'woff');
    assert.equal(inferFontFormat('https://fonts.googleapis.com/css2?family=Inter'), '');

    assert.equal(inferUrlKind('https://cdn.test/a.woff2'), 'font');
    assert.equal(inferUrlKind('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&display=swap'), 'css');
    assert.equal(inferUrlKind('https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont/style.css'), 'css');

    assert.equal(
      inferCssFamilyFromUrl('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&display=swap'),
      'JetBrains Mono',
    );
    assert.equal(
      inferCssFamilyFromUrl('https://cdn.example.com/LXGWWenKai-Regular.woff2'),
      'LXGWWenKai-Regular',
    );
    assert.equal(inferFontNameFromFile('C:\\fonts\\Fira_Code.woff2'), 'Fira Code');
    assert.equal(isAllowedFontFileName('demo.woff2'), true);
    assert.equal(isAllowedFontFileName('demo.exe'), false);
    assert.equal(formatFontFileSize(1536), '1.5 KB');
  });
});

describe('custom-fonts 多字体与分模块独立配置', () => {
  it('支持添加多个本地/URL 字体并为不同模块分别配置与重命名', () => {
    let cfg = DEFAULT_CUSTOM_FONTS;
    const r1 = addCustomFont(cfg, {
      id: 'font-lxgw',
      source: 'upload',
      name: '霞鹜文楷',
      fileName: 'LXGW.woff2',
      fileSize: 204800,
    });
    assert.equal(r1.ok, true);
    cfg = r1.config;

    const r2 = addCustomFont(cfg, {
      id: 'font-jb',
      source: 'url',
      name: 'JetBrains Mono',
      url: 'https://cdn.example.com/JetBrainsMono.woff2',
    });
    assert.equal(r2.ok, true);
    cfg = r2.config;

    const r3 = addCustomFont(cfg, {
      id: 'font-noto',
      source: 'url',
      url: 'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;700&display=swap',
    });
    assert.equal(r3.ok, true);
    assert.equal(r3.font.urlKind, 'css');
    assert.equal(r3.font.cssFamily, 'Noto Serif SC');
    cfg = r3.config;

    assert.equal(cfg.fonts.length, 3);

    cfg = setModuleFont(cfg, 'statement', 'font-noto');
    cfg = setModuleFont(cfg, 'translation', 'font-lxgw');
    cfg = setModuleFont(cfg, 'editor', 'font-jb');
    cfg = setModuleFont(cfg, 'ai', 'font-lxgw');

    assert.equal(cfg.modules.statement, 'font-noto');
    assert.equal(cfg.modules.translation, 'font-lxgw');
    assert.equal(cfg.modules.editor, 'font-jb');
    assert.equal(cfg.modules.ai, 'font-lxgw');
    assert.equal(cfg.modules.global, '');

    cfg = renameCustomFont(cfg, 'font-lxgw', '霞鹜文楷 Screen');
    assert.equal(cfg.fonts[0].name, '霞鹜文楷 Screen');

    // 删除字体时自动清理引用该字体的所有模块
    cfg = removeCustomFont(cfg, 'font-lxgw');
    assert.equal(cfg.fonts.length, 2);
    assert.equal(cfg.modules.translation, '');
    assert.equal(cfg.modules.ai, '');
    assert.equal(cfg.modules.statement, 'font-noto');
    assert.equal(cfg.modules.editor, 'font-jb');

    cfg = resetAllModuleFonts(cfg);
    for (const id of FONT_MODULE_IDS) assert.equal(cfg.modules[id], '');
  });

  it('归一化会过滤非法条目、悬空模块引用并限制字体上限', () => {
    const raw = {
      fonts: [
        { id: 'ok1', source: 'url', name: 'Valid', url: 'https://example.com/a.woff2' },
        { id: 'ok1', source: 'url', name: 'Dup', url: 'https://example.com/b.woff2' },
        { id: 'bad', source: 'url', name: 'Bad', url: 'javascript:alert(1)' },
        ...Array.from({ length: MAX_CUSTOM_FONTS + 5 }, (_, i) => ({
          id: `f${i}`,
          source: 'upload',
          name: `Font ${i}`,
          fileName: `f${i}.woff2`,
        })),
      ],
      modules: {
        global: 'ok1',
        editor: 'nonexistent',
        unknownModule: 'ok1',
      },
    };
    const norm = normalizeCustomFonts(raw);
    assert.equal(norm.fonts.length, MAX_CUSTOM_FONTS);
    assert.equal(norm.modules.global, 'ok1');
    assert.equal(norm.modules.editor, '');
    assert.equal('unknownModule' in norm.modules, false);
  });
});

describe('custom-fonts CSS 生成与防注入', () => {
  it('空配置不输出多余 CSS 或样式表链接', () => {
    const built = buildCustomFontsCss(DEFAULT_CUSTOM_FONTS);
    assert.equal(built.css, '');
    assert.deepEqual(built.stylesheetUrls, []);
  });

  it('按模块生成作用域 CSS 变量与 @font-face，并分离 CSS 样式表链接且不污染 KaTeX', () => {
    let cfg = DEFAULT_CUSTOM_FONTS;
    cfg = addCustomFont(cfg, {
      id: 'font-direct',
      source: 'url',
      name: 'Direct Mono',
      url: 'https://cdn.example.com/mono.woff2',
    }).config;
    cfg = addCustomFont(cfg, {
      id: 'font-sheet',
      source: 'url',
      name: 'Serif SC',
      url: 'https://fonts.googleapis.com/css2?family=Noto+Serif+SC&display=swap',
    }).config;
    cfg = addCustomFont(cfg, {
      id: 'font-local',
      source: 'upload',
      name: 'Local Sans',
      fileName: 'local.ttf',
    }).config;

    cfg = setModuleFont(cfg, 'global', 'font-local');
    cfg = setModuleFont(cfg, 'statement', 'font-sheet');
    cfg = setModuleFont(cfg, 'translation', 'font-local');
    cfg = setModuleFont(cfg, 'editor', 'font-direct');
    cfg = setModuleFont(cfg, 'terminal', 'font-direct');
    cfg = setModuleFont(cfg, 'ai', 'font-sheet');

    const { css, stylesheetUrls } = buildCustomFontsCss(cfg);
    assert.deepEqual(stylesheetUrls, ['https://fonts.googleapis.com/css2?family=Noto+Serif+SC&display=swap']);
    assert.match(css, /@font-face \{ font-family: "ac-cf-font-direct"; src: url\("https:\/\/cdn\.example\.com\/mono\.woff2"\) format\("woff2"\); font-display: swap; \}/);
    assert.match(css, /--ac-font-global: "ac-cf-font-local"/);
    assert.match(css, /--ac-font-statement: "Noto Serif SC"/);
    assert.match(css, /--ac-font-translation: "ac-cf-font-local"/);
    assert.match(css, /--ac-font-editor: "ac-cf-font-direct"/);
    assert.match(css, /--ac-font-terminal: "ac-cf-font-direct"/);
    assert.match(css, /--ac-font-ai: "Noto Serif SC"/);
    assert.equal(css.includes('.katex'), false, '自定义字体规则不得覆盖 .katex 公式字体');

    assert.match(resolveModuleFontStack(cfg, 'editor'), /^"ac-cf-font-direct", ui-monospace/);
    assert.equal(cssFamilyOfFont(cfg.fonts[1]), 'Noto Serif SC');
    assert.equal(FONT_MODULES.length, 7);
  });
});
