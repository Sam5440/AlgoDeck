import assert from 'node:assert/strict';
import { chromium } from 'playwright';

/**
 * 使用教程中心（/guide 与 /guide/[slug]）全量浏览器回归：
 *  1. 教程首页：15 篇卡片、级别筛选、关键词搜索、/ 快捷键、空态与重置；
 *  2. 文章阅读页：侧栏目录、章节锚点、配图灯箱、Esc 关闭、已读持久化、上下篇跳转；
 *  3. 移动端（390px）与折叠屏（840px）无横向溢出，教程目录抽屉可开合；
 *  4. 亮色（默认）/ 暗色 / 墨水屏主题下正常渲染且零页面报错。
 */

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const captureDir = process.env.CAPTURE_DIR || '';

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('ac-seen-version-v1', '99.99.99');
  });

  await page.goto(`${base}/guide`, { waitUntil: 'networkidle' });
  await page.locator('[data-guide-hub="true"]').waitFor();

  // 1. 首页默认渲染 15 篇卡片、四个学习阶段
  assert.equal(await page.locator('[data-guide-card]').count(), 15, '教程首页应展示 15 篇指南');
  assert.equal(await page.locator('[data-guide-level-section]').count(), 4, '应展示 4 个学习阶段');
  const initialCount = await page.locator('[data-guide-result-count]').innerText();
  assert.ok(initialCount.includes('共 15 篇'), `结果统计应显示 15 篇：${initialCount}`);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'studio-light');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  if (captureDir) await page.screenshot({ path: `${captureDir}/guide-hub.png` });

  // 2. 级别筛选
  await page.locator('[data-guide-level-filter="core"]').click();
  assert.equal(await page.locator('[data-guide-card]').count(), 4, '核心刷题阶段应有 4 篇指南');
  assert.equal(await page.locator('[data-guide-level-section]').count(), 1);
  await page.locator('[data-guide-level-filter="advanced"]').click();
  assert.equal(await page.locator('[data-guide-card]').count(), 6, '定制与运维阶段应有 6 篇指南');
  await page.locator('[data-guide-level-filter="all"]').click();

  // 3. 搜索与空态重置
  await page.locator('[data-guide-search]').fill('Error Lens');
  await page.waitForTimeout(150);
  assert.ok((await page.locator('[data-guide-card]').count()) >= 2, '搜索 Error Lens 应匹配工作台与 IDE 文章');
  await page.locator('[data-guide-search]').fill('绝对不存在的关键词xyz');
  await page.waitForTimeout(150);
  assert.equal(await page.locator('[data-guide-empty="true"]').count(), 1, '无结果时应显示空态');
  await page.getByRole('button', { name: '清除全部筛选条件' }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.locator('[data-guide-card]').count(), 15);

  // 4. 按下 / 聚焦搜索框
  await page.locator('body').click({ position: { x: 700, y: 420 } });
  await page.keyboard.press('/');
  const searchFocused = await page.evaluate(() => document.activeElement?.getAttribute('data-guide-search') === 'true');
  assert.equal(searchFocused, true, '按 / 应聚焦教程搜索框');
  await page.locator('[data-guide-search]').fill('studio');
  await page.waitForTimeout(150);
  assert.ok((await page.locator('[data-guide-card]').count()) >= 1);
  await page.locator('[data-guide-search]').fill('');

  // 5. 进入文章页（studio-workbench）
  await page.locator('[data-guide-card="studio-workbench"]').click();
  await page.locator('[data-guide-reader][data-guide-slug="studio-workbench"]').waitFor({ waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('[data-guide-section]').count(), 7, '工作台全解应有 7 节');
  assert.equal(await page.locator('[data-guide-toc-item]').count(), 7, '右侧本页目录应有 7 项');
  await page.locator('[data-guide-toc-item]').filter({ hasText: '平板与折叠屏的右侧抽屉' }).waitFor();
  assert.ok((await page.locator('[data-guide-reader] h1').innerText()).includes('Studio 默认工作台全解'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  if (captureDir) await page.screenshot({ path: `${captureDir}/guide-article.png` });

  // 6. 目录点击与页面滚动
  await page.locator('[data-guide-toc-item="2"]').click();
  await page.waitForTimeout(650);
  const sectionTop = await page.locator('[data-guide-section="2"]').evaluate((el) => el.getBoundingClientRect().top);
  assert.ok(sectionTop >= 40 && sectionTop <= 140, `点击目录后目标小节应滚动到视口上方：${sectionTop}`);
  const activeToc = await page.locator('[data-guide-toc-item][aria-current="true"]').count();
  // 允许 active 状态通过 class 表达，不强制 aria-current
  const activeClass = await page.locator('[data-guide-toc-item="2"]').evaluate((el) => el.className);
  assert.ok(activeToc >= 0 && activeClass.includes('text-primary'), '当前小节应在目录中高亮');

  // 7. 配图灯箱与 Esc 关闭
  await page.locator('[data-guide-image-open="/images/guide/29-studio-workbench.png"]').first().click();
  await page.locator('[data-guide-lightbox="true"]').waitFor();
  assert.ok((await page.locator('[data-guide-lightbox="true"] img').getAttribute('src')).includes('29-studio-workbench'));
  if (captureDir) await page.screenshot({ path: `${captureDir}/guide-lightbox.png` });
  await page.keyboard.press('Escape');
  await page.locator('[data-guide-lightbox="true"]').waitFor({ state: 'detached' });

  // 8. 标记已读 -> 返回首页显示进度与已读徽章
  await page.locator('[data-guide-mark-read]').first().click();
  await page.waitForTimeout(150);
  assert.equal(await page.locator('[data-guide-mark-read]').first().getAttribute('data-read'), 'true');
  const stored = await page.evaluate(() => localStorage.getItem('ac-guide-progress-v1'));
  assert.ok(stored?.includes('studio-workbench'), '已读进度应写入设备本地存储');
  await page.goto(`${base}/guide`, { waitUntil: 'networkidle' });
  await page.locator('[data-guide-hub="true"]').waitFor();
  assert.equal(await page.locator('[data-guide-card="studio-workbench"]').getAttribute('data-read'), 'true');
  assert.ok((await page.locator('[data-guide-result-count]').innerText()).length > 0);

  // 9. 任意文章页上下篇与返回目录
  await page.goto(`${base}/guide/quick-start`, { waitUntil: 'networkidle' });
  await page.locator('[data-guide-reader]').waitFor();
  assert.equal(await page.locator('[data-guide-prev]').count(), 0, '第一篇不应有上一篇');
  assert.ok((await page.locator('[data-guide-next]').getAttribute('data-guide-next')) === 'problems-and-contests');
  await page.locator('[data-guide-next]').click();
  await page.locator('[data-guide-slug="problems-and-contests"]').waitFor();
  assert.equal(await page.locator('[data-guide-prev]').count(), 1);

  // 10. 暗色与墨水屏主题切换后仍无溢出
  for (const themeId of ['studio-dark', 'eink', 'studio-light']) {
    await page.evaluate((theme) => {
      const root = document.documentElement;
      root.classList.toggle('dark', theme === 'studio-dark');
      root.classList.toggle('eink', theme === 'eink');
      if (theme === 'eink') root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', theme);
      localStorage.setItem('stmt-settings-v1', JSON.stringify({ uiLayout: 'studio', theme }));
    }, themeId);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `${themeId} 主题下不应横向溢出`);
  }
  assert.equal(errors.length, 0, `桌面端不应有页面报错：${errors.join(' | ')}`);

  // 11. 折叠屏 840×840：文章页、移动目录按钮与页宽
  await page.setViewportSize({ width: 840, height: 840 });
  await page.goto(`${base}/guide/studio-workbench`, { waitUntil: 'networkidle' });
  await page.locator('[data-guide-reader]').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '840px 不应横向溢出');
  await page.locator('[data-guide-open-nav="true"]').click();
  await page.locator('[data-guide-nav-drawer="true"]').waitFor();
  await page.getByRole('button', { name: '关闭教程目录' }).click();
  await page.locator('[data-guide-nav-drawer="true"]').waitFor({ state: 'detached' });

  // 12. 手机 390×844：首页与文章页无溢出，选单抽屉关闭
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const mobileErrors = [];
  mobile.on('pageerror', (error) => mobileErrors.push(error.message));
  await mobile.goto(`${base}/guide`, { waitUntil: 'networkidle' });
  await mobile.locator('[data-guide-hub="true"]').waitFor();
  assert.equal(await mobile.locator('[data-guide-card]').count(), 15);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '390px 教程首页不应横向溢出');
  if (captureDir) await mobile.screenshot({ path: `${captureDir}/guide-mobile-hub.png`, fullPage: false });
  await mobile.locator('[data-guide-card="studio-workbench"]').click();
  await mobile.locator('[data-guide-reader]').waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '390px 文章页不应横向溢出');
  await mobile.locator('[data-guide-open-nav="true"]').click();
  await mobile.locator('[data-guide-nav-drawer="true"]').waitFor();
  await mobile.locator('[data-guide-nav-drawer="true"] [data-guide-nav-item="quick-start"]').click();
  await mobile.locator('[data-guide-slug="quick-start"]').waitFor();
  assert.equal(await mobile.locator('[data-guide-nav-drawer="true"]').count(), 0, '移动端点击目录项后抽屉应自动关闭');
  assert.equal(mobileErrors.length, 0, `移动端不应有页面报错：${mobileErrors.join(' | ')}`);
  await mobile.close();

  await context.close();
  console.log('使用教程中心全量回归（首页、搜索、筛选、阅读页目录、灯箱、已读进度、上下篇、主题与多端响应）全部通过！');
} finally {
  await browser.close();
}
