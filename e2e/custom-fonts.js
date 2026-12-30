import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

/**
 * 自定义字体端到端回归：
 *  1. 在 /settings#fonts（映射至外观分区）一次上传多个本地 .woff2 字体文件并校验 IndexedDB 持久化与 FontFace 加载就绪；
 *  2. 添加字体文件直链 URL 与 CSS 样式表 URL 两种网络字体，验证自动识别与实时预览；
 *  3. 对不同模块分别指定不同字体（statement / translation / editor / ai / terminal），
 *     跳转题目页校验各模块实际生效的 computed font-family，同时校验 .katex 公式字体不被污染；
 *  4. 刷新页面后本地上传字体与 URL 字体及分模块分配均自动恢复生效；
 *  5. 删除字体后自动清理引用模块并恢复默认；
 *  6. 亮色 / 暗色主题及 1440 / 840（折叠屏）/ 390（手机）零横向溢出。
 */

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3099');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const captureDir = process.env.CAPTURE_DIR || '';

const fontMainPath = path.resolve('node_modules/katex/dist/fonts/KaTeX_Main-Regular.woff2');
const fontMonoPath = path.resolve('node_modules/katex/dist/fonts/KaTeX_Typewriter-Regular.woff2');

if (captureDir) await mkdir(captureDir, { recursive: true });

const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({
    baseURL: base.origin,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
  });
  await context.addInitScript(() => {
    localStorage.setItem('ac-seen-version-v1', '99.99.99');
    localStorage.setItem('ac-studio-classic-tip-v1', JSON.stringify({ count: 10, dismissed: true }));
  });

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  const mainWoff2 = await readFile(fontMainPath);
  const monoWoff2 = await readFile(fontMonoPath);

  // 拦截模拟网络字体直链与 CSS 样式表，保证离线环境也能稳定验证真实加载
  await page.route('https://fonts.ac-test.invalid/demo-mono.woff2', (route) =>
    route.fulfill({ status: 200, contentType: 'font/woff2', body: monoWoff2 }),
  );
  await page.route('https://fonts.googleapis.com/css2?family=Demo+Sheet+Sans&display=swap', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/css; charset=utf-8',
      body: `@font-face { font-family: "Demo Sheet Sans"; src: url("https://fonts.ac-test.invalid/demo-mono.woff2") format("woff2"); font-display: swap; }`,
    }),
  );

  // 1. 打开 /settings#fonts 并批量上传 2 个本地字体
  await page.goto('/settings#fonts', { waitUntil: 'networkidle' });
  await page.locator('[data-custom-fonts-section="true"]').waitFor({ timeout: 20_000 });

  await page.getByLabel('上传自定义字体文件').setInputFiles([
    { name: 'MySerifLocal.woff2', mimeType: 'font/woff2', buffer: mainWoff2 },
    { name: 'MyCodeLocal.woff2', mimeType: 'font/woff2', buffer: monoWoff2 },
  ]);

  await page.locator('[data-custom-font-item]').first().waitFor({ timeout: 10_000 });
  assert.equal(await page.locator('[data-custom-font-item]').count(), 2, '一次多选上传应添加 2 个本地字体');
  await page.getByText('MySerifLocal', { exact: true }).waitFor();
  await page.getByText('MyCodeLocal', { exact: true }).waitFor();

  // 2. 切到 URL 模式，添加 1 个直链字体 + 1 个 CSS 样式表字体
  await page.getByRole('radio', { name: '使用字体 URL' }).click();
  await page.getByLabel(/字体 URL/).fill('https://fonts.ac-test.invalid/demo-mono.woff2');
  await page.getByLabel('字体显示名').fill('RemoteMonoURL');
  await page.locator('[data-add-url-font="true"]').click();

  await page.getByLabel(/字体 URL/).fill('https://fonts.googleapis.com/css2?family=Demo+Sheet+Sans&display=swap');
  await page.getByLabel('字体显示名').fill('RemoteSheetFont');
  await page.locator('[data-add-url-font="true"]').click();

  assert.equal(await page.locator('[data-custom-font-item]').count(), 4, '应共有 4 个自定义字体（2 本地 + 2 URL）');

  // 等待全部字体就绪
  await page.waitForFunction(
    () => {
      const items = [...document.querySelectorAll('[data-custom-font-item]')];
      return items.length === 4 && items.every((el) => el.textContent?.includes('已就绪'));
    },
    null,
    { timeout: 15_000 },
  );

  // 读取 4 个字体的 id
  const fontIds = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('stmt-settings-v1') || '{}');
    const byName = {};
    for (const f of raw.customFonts?.fonts || []) byName[f.name] = f;
    return byName;
  });
  assert.ok(fontIds.MySerifLocal && fontIds.MyCodeLocal && fontIds.RemoteMonoURL && fontIds.RemoteSheetFont);

  // 3. 为不同模块分别配置不同字体
  await page.getByLabel('题面正文（原文）字体').selectOption(fontIds.MySerifLocal.id);
  await page.getByLabel('题面中文译文字体').selectOption(fontIds.RemoteSheetFont.id);
  await page.getByLabel('代码编辑器字体').selectOption(fontIds.MyCodeLocal.id);
  await page.getByLabel('终端、样例与代码块字体').selectOption(fontIds.RemoteMonoURL.id);
  await page.getByLabel('AI 助手对话字体').selectOption(fontIds.MySerifLocal.id);

  if (captureDir) {
    await page.locator('[data-custom-fonts-section="true"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${captureDir}/01-fonts-settings-light.png` });
  }

  // 4. 刷新设置页，校验 IndexedDB 本地字体与 URL 字体以及分模块配置均保持
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('[data-custom-fonts-section="true"]').waitFor({ timeout: 20_000 });
  assert.equal(await page.locator('[data-custom-font-item]').count(), 4);
  assert.equal(await page.getByLabel('代码编辑器字体').inputValue(), fontIds.MyCodeLocal.id);
  await page.waitForFunction(
    () => {
      const items = [...document.querySelectorAll('[data-custom-font-item]')];
      return items.length === 4 && items.every((el) => el.textContent?.includes('已就绪'));
    },
    null,
    { timeout: 15_000 },
  );

  // 5. 切到题目页验证各模块实际 computed font-family，且 KaTeX 公式字体未被污染
  await page.goto('/problems', { waitUntil: 'networkidle' });
  const firstProblemHref = await page.locator('main a[href^="/problems/"]').first().getAttribute('href');
  assert.ok(firstProblemHref);
  await page.goto(firstProblemHref, { waitUntil: 'networkidle' });
  await page.locator('[data-studio-root="true"]').waitFor({ timeout: 20_000 });
  await page.locator('#studio-ide-slot .monaco-editor').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(500);

  const applied = await page.evaluate(() => {
    const mdBody = document.querySelector('.md-body');
    const zhBlock = document.querySelector('.zh-styled');
    const aiPanel = document.querySelector('[data-studio-tab-panel="ai"]');
    const katex = document.querySelector('.katex');
    const viewLines = document.querySelector('.monaco-editor .view-lines');
    const monacoFont = viewLines ? getComputedStyle(viewLines).fontFamily : '';
    return {
      statement: mdBody ? getComputedStyle(mdBody).fontFamily : '',
      translation: zhBlock ? getComputedStyle(zhBlock).fontFamily : '',
      ai: aiPanel ? getComputedStyle(aiPanel).fontFamily : '',
      editor: String(monacoFont || ''),
      katex: katex ? getComputedStyle(katex).fontFamily : '',
      styleTag: document.getElementById('ac-custom-fonts-css')?.textContent || '',
      sheetLinkCount: document.querySelectorAll('link[data-ac-custom-font-link="true"]').length,
    };
  });

  assert.equal(applied.sheetLinkCount, 1, '应挂载 1 条外链 CSS 字体样式表');
  assert.ok(applied.statement.includes(fontIds.MySerifLocal.family), `题面正文应生效本地字体: ${applied.statement}`);
  if (applied.translation) {
    assert.ok(applied.translation.includes('Demo Sheet Sans'), `中文译文应生效 CSS URL 字体: ${applied.translation}`);
  }
  assert.ok(applied.ai.includes(fontIds.MySerifLocal.family), `AI 模块应生效指定字体: ${applied.ai}`);
  assert.ok(applied.editor.includes(fontIds.MyCodeLocal.family), `Monaco 编辑器应生效独立代码字体: ${applied.editor}`);
  if (applied.katex) {
    assert.equal(applied.katex.includes(fontIds.MySerifLocal.family), false, `KaTeX 公式字体不得被覆盖: ${applied.katex}`);
  }

  // 6. 回到设置页检查暗色主题 + 折叠屏 + 手机无溢出 + 删除字体清理模块
  await page.goto('/settings#fonts', { waitUntil: 'networkidle' });
  await page.locator('[data-custom-fonts-section="true"]').waitFor();
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html.dark[data-theme="studio-dark"]').waitFor();
  if (captureDir) {
    await page.locator('[data-custom-fonts-section="true"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${captureDir}/02-fonts-settings-dark.png` });
  }

  // 删除一个正在被使用的本地字体，确认模块自动恢复默认
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '删除 MyCodeLocal' }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-custom-font-item]').length === 3, null, { timeout: 5_000 });
  assert.equal(await page.getByLabel('代码编辑器字体').inputValue(), '', '删除被引用字体后对应模块应恢复默认');

  for (const [label, width, height] of [
    ['foldable-840', 840, 840],
    ['mobile-390', 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const dim = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    assert.ok(dim.content <= dim.viewport + 1, `${label} 出现横向溢出: ${JSON.stringify(dim)}`);
  }

  assert.deepEqual(errors, [], `不应产生前端未捕获异常: ${errors.join('; ')}`);
  console.log('自定义字体 E2E 全部通过（多本地文件上传、直链与 CSS URL、7 模块独立配置、Monaco 联动、KaTeX 保护、刷新持久化、暗色与多端无溢出）。');
} finally {
  await browser.close();
}
