import assert from 'node:assert/strict';
import { classicLayoutInit } from './_classic-layout.js';
import { chromium } from 'playwright';

/**
 * 题目页 IDE 全屏/题面悬浮窗/悬停功能名回归：
 *  1. 右上/下方工具按钮悬停出现即时的具体功能名提示；
 *  2. 第一个「页面内全屏」让 IDE 铺满视口，题面以悬浮窗显示，可拖动标题栏；
 *  3. 第二个「全屏」在从未点过第一个按钮时进入双栏布局；
 *     点过第一个按钮后进入题面悬浮布局；
 *  4. AI 入口位于左下角语言栏内，与翻译按钮共用同一竖栏。
 */

const base = process.env.BASE_URL || 'http://127.0.0.1:3096';
const url = `${base}/problems/atcoder/abc001_1`;
const browser = await chromium.launch({ headless: true });

async function freshPage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await context.addInitScript(() => {
    localStorage.setItem('ac-seen-version-v1', '99.99.99');
  });
  const page = await context.newPage();
  const issues = [];
  page.on('pageerror', (error) => issues.push(error.message));
  await page.addInitScript(classicLayoutInit);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#compiler-panel .monaco-editor', { timeout: 90_000 });
  await page.waitForTimeout(900);
  return { context, page, issues };
}

const activeLayout = (page) => page.evaluate(() => {
  const shell = document.querySelector('#compiler-panel .vsc')?.getBoundingClientRect();
  const site = document.querySelector('.site-shell');
  const track = document.querySelector('.compiler-track')?.getBoundingClientRect();
  const floating = document.querySelector('[data-problem-float-window]');
  return {
    bodyClass: document.body.className,
    fullscreen: Boolean(document.fullscreenElement),
    shell: shell ? { x: Math.round(shell.x), y: Math.round(shell.y), w: Math.round(shell.width), h: Math.round(shell.height) } : null,
    siteDisplay: site ? getComputedStyle(site).display : null,
    siteW: site ? Math.round(site.getBoundingClientRect().width) : 0,
    trackW: track ? Math.round(track.width) : 0,
    viewport: { w: innerWidth, h: innerHeight },
    floatVisible: Boolean(floating),
  };
});

try {
  /* ---------- 1. 按钮悬停功能名 + AI 在左侧语言栏 ---------- */
  const { context: c1, page: p1, issues: i1 } = await freshPage();
  const fab = p1.locator('.lang-fab');
  const aiButton = fab.locator('button[data-ai-state]');
  assert.equal(await aiButton.count(), 1, 'AI 入口应渲染在左下语言栏内');
  assert.equal(await aiButton.getAttribute('data-ai-state'), 'idle');
  const fabBox = await fab.boundingBox();
  const aiBox = await aiButton.boundingBox();
  const langButton = fab.locator('button[aria-label="题面语言"]');
  const langBox = await langButton.boundingBox();
  assert.ok(fabBox && aiBox && langBox && fabBox.x < 80, `AI/翻译栏应固定在左侧：${JSON.stringify({ fabBox, aiBox, langBox })}`);
  assert.ok(aiBox.y + aiBox.height <= langBox.y + 1, 'AI 按钮应在翻译按钮上方同一竖栏内');

  const samplesBtn = p1.locator('#compiler-panel button[title="打开测试样例"]');
  await samplesBtn.hover();
  await p1.waitForTimeout(150);
  const tip = p1.locator('[data-hover-tip][role="tooltip"]');
  await tip.waitFor();
  assert.equal((await tip.textContent()).trim(), '打开测试样例');
  assert.ok((await tip.boundingBox()).y > (await samplesBtn.boundingBox()).y, '顶部工具栏按钮提示应显示在下方');

  const statusBtn = p1.locator('#compiler-panel footer button[title*="切换左侧栏"]');
  await statusBtn.hover();
  await p1.waitForTimeout(150);
  assert.match(await tip.textContent(), /切换左侧栏/);
  assert.ok((await tip.boundingBox()).y + (await tip.boundingBox()).height < (await statusBtn.boundingBox()).y, '底部状态栏提示应显示在上方');

  await aiButton.hover();
  await p1.waitForTimeout(150);
  assert.match(await tip.textContent(), /AI 对话/);

  /* ---------- 2. 第一个按钮：IDE 全屏 + 题面悬浮窗 ---------- */
  const first = p1.locator('#compiler-panel button[title*="页面内全屏"]');
  await first.click();
  await p1.waitForTimeout(500);
  const pageFs = await activeLayout(p1);
  assert.ok(pageFs.shell.w === pageFs.viewport.w && pageFs.shell.h === pageFs.viewport.h, `页面内全屏 IDE 应铺满视口：${JSON.stringify(pageFs)}`);
  assert.equal(pageFs.floatVisible, true, '页面内全屏应出现题面悬浮窗');
  assert.ok((await p1.locator('[data-problem-float-window]').innerText()).includes('积雪深差'));
  const floatBox1 = await p1.locator('[data-problem-float-window]').boundingBox();
  const floatHeader = p1.locator('[data-problem-float-window] header');
  const headerBox = await floatHeader.boundingBox();
  await p1.mouse.move(headerBox.x + 90, headerBox.y + 12);
  await p1.mouse.down();
  await p1.mouse.move(headerBox.x - 30, headerBox.y + 52, { steps: 8 });
  await p1.mouse.up();
  await p1.waitForTimeout(200);
  const floatBox2 = await p1.locator('[data-problem-float-window]').boundingBox();
  assert.ok(floatBox2.x < floatBox1.x - 60 && floatBox2.y > floatBox1.y + 20, `题面悬浮窗应可拖动：${JSON.stringify({ floatBox1, floatBox2 })}`);
  await first.click();
  await p1.waitForTimeout(400);
  assert.equal((await activeLayout(p1)).floatVisible, false, '退出页面内全屏后悬浮窗应消失');
  assert.deepEqual(i1, []);
  await c1.close();

  /* ---------- 3a. 从未点过第一个按钮：第二按钮 → 双栏全屏 ---------- */
  const { context: c2, page: p2, issues: i2 } = await freshPage();
  await p2.locator('#compiler-panel button[title*="全屏（整个屏幕"]').click();
  await p2.waitForTimeout(600);
  const splitFs = await activeLayout(p2);
  assert.equal(splitFs.fullscreen, true, '第二按钮应进入浏览器全屏');
  assert.equal(splitFs.floatVisible, false, '未点过第一按钮时第二按钮应使用双栏布局');
  assert.equal(splitFs.siteDisplay, 'flex');
  assert.ok(splitFs.siteW > 400 && splitFs.trackW > 400, `双栏全屏应同时显示题面与 IDE：${JSON.stringify(splitFs)}`);
  await p2.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  await p2.waitForTimeout(400);
  assert.equal((await activeLayout(p2)).fullscreen, false);
  assert.deepEqual(i2, []);
  await c2.close();

  /* ---------- 3b. 此前点过第一个按钮：第二按钮 → 题面悬浮全屏 ---------- */
  const { context: c3, page: p3, issues: i3 } = await freshPage();
  const first3 = p3.locator('#compiler-panel button[title*="页面内全屏"]');
  await first3.click();
  await p3.waitForTimeout(350);
  await first3.click();
  await p3.waitForTimeout(350);
  await p3.locator('#compiler-panel button[title*="全屏（整个屏幕"]').click();
  await p3.waitForTimeout(700);
  const floatFs = await activeLayout(p3);
  assert.equal(floatFs.fullscreen, true, '第二按钮应进入浏览器全屏');
  assert.equal(floatFs.floatVisible, true, '此前点过第一按钮时第二按钮应使用题面悬浮布局');
  assert.equal(floatFs.siteDisplay, 'none', '悬浮布局下题面列应隐藏');
  assert.equal(floatFs.trackW, floatFs.viewport.w, '悬浮布局下 IDE 应占满宽度');
  assert.ok(floatFs.shell.h <= floatFs.viewport.h, `全屏工作台不应纵向溢出：${JSON.stringify(floatFs)}`);
  await p3.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  await p3.waitForTimeout(300);
  await p3.locator('[data-problem-float-window] button[aria-label="退出全屏并返回分栏"]').click().catch(() => {});
  await p3.waitForTimeout(300);
  assert.deepEqual(i3, []);
  await c3.close();

  console.log('题目页 IDE 全屏布局、题面悬浮窗、悬停功能名与左侧 AI 入口回归通过');
} finally {
  await browser.close();
}
