import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
const shotDir = process.env.FESTIVAL_SHOT_DIR ? path.resolve(process.env.FESTIVAL_SHOT_DIR) : null;
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

const browser = await chromium.launch();
try {
  // 1. 桌面端：默认开启、点击最右侧带齿轮灯笼进入设置关闭、刷新保持关闭、再开启及暗色叠加
  const page = await browser.newPage({
    baseURL: base.origin,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(`${page.url()} ${err.message}`));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('ac-seen-version-v1', '99.99.99');
    } catch {}
  });

  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);

  assert.equal(
    await page.evaluate(() => document.documentElement.getAttribute('data-festival')),
    'newyear',
    '默认应开启元旦动效主题',
  );
  const layer = page.locator('[data-festival-layer="newyear"]');
  await layer.waitFor({ state: 'visible' });
  const gearLantern = page.locator('[data-festival-gear-lantern="true"]');
  await gearLantern.waitFor({ state: 'visible' });

  const lanternBox = await gearLantern.boundingBox();
  assert.ok(lanternBox && lanternBox.x > 1300 && lanternBox.y >= 48 && lanternBox.y <= 60, `齿轮灯笼应在最右侧顶栏下沿: ${JSON.stringify(lanternBox)}`);

  // 确认无横向溢出
  const overflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflowDesktop <= 1, `桌面端不应横向溢出，实际差值 ${overflowDesktop}`);

  if (shotDir) {
    await gearLantern.hover();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(shotDir, 'desktop-home-light.png') });
  }

  // 点击最右边带齿轮的灯笼，应跳转到 /settings#festival 并展示外观分区
  await gearLantern.click();
  await page.waitForURL('**/settings#festival');
  await page.getByRole('heading', { name: '外观', exact: true, level: 2 }).waitFor();
  const toggle = page.getByRole('switch', { name: '启用元旦动效主题' });
  await toggle.waitFor({ state: 'visible' });
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');

  if (shotDir) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shotDir, 'desktop-settings-festival.png') });
  }

  // 关闭元旦动效主题
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-festival'));
  assert.equal(await layer.count(), 0, '关闭后挂件层应消失');
  assert.equal(await gearLantern.count(), 0, '关闭后齿轮灯笼应消失');

  // 刷新后应保持关闭
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-festival')), false);
  assert.equal(await gearLantern.count(), 0);

  // 重新开启并验证暗色主题叠加效果
  await page.getByRole('switch', { name: '启用元旦动效主题' }).click();
  await gearLantern.waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html.dark[data-festival="newyear"]').waitFor();

  if (shotDir) {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(shotDir, 'desktop-home-dark.png') });
  }

  assert.deepEqual(errors, [], `不应产生页面错误: ${errors.join('; ')}`);
  await page.close();

  // 2. 移动端 390px 验证：不溢出、不挡顶栏按钮、齿轮灯笼可见可点击
  const mobile = await browser.newPage({
    baseURL: base.origin,
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await mobile.addInitScript(() => {
    try {
      localStorage.setItem('ac-seen-version-v1', '99.99.99');
    } catch {}
  });
  await mobile.goto('/', { waitUntil: 'networkidle' });
  await mobile.evaluate(() => document.fonts.ready);
  const mobileOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(mobileOverflow <= 1, `移动端不应横向溢出，实际差值 ${mobileOverflow}`);
  const mobileGear = mobile.locator('[data-festival-gear-lantern="true"]');
  await mobileGear.waitFor({ state: 'visible' });
  if (shotDir) {
    await mobile.waitForTimeout(300);
    await mobile.screenshot({ path: path.join(shotDir, 'mobile-home.png') });
  }
  await mobileGear.tap();
  await mobile.waitForURL('**/settings#festival');
  await mobile.getByRole('switch', { name: '启用元旦动效主题' }).waitFor({ state: 'visible' });
  await mobile.close();

  console.log('元旦动效主题桌面与移动端端到端验证通过');
} finally {
  await browser.close();
}
