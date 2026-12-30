import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ baseURL: base.origin, serviceWorkers: 'block' });
  await page.addInitScript(() => localStorage.setItem('ac-seen-version-v1', '99.99.99'));
  await page.goto('/settings#data');
  const replace = page.getByRole('checkbox', { name: /替换模式/ });
  await replace.check();
  const main = 'stmt-settings-v1';
  const compiler = 'ysc-cp-settings-v1';
  const read = (key) => page.evaluate((name) => localStorage.getItem(name), key);
  const previous = JSON.stringify({ theme: 'studio-light' });
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: main, value: previous });
  const seedCompiler = () => page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ wordWrap: false })), compiler);
  await seedCompiler();
  const upload = async (items) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '导入设置文件' }).click();
    page.once('dialog', (dialog) => dialog.accept());
    await (await chooser).setFiles({
      name: 'settings.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'ac.isam.top', kind: 'settings', version: 1, items })),
    });
  };
  await upload({ [main]: '{broken' });
  await page.getByText(/已写入 0\/1 类设置/).first().waitFor({ timeout: 5000 });
  assert.equal(await read(main), previous);
  assert.equal(await read(compiler), JSON.stringify({ wordWrap: false }));
  await Promise.all([
    page.waitForEvent('load', { timeout: 10000 }),
    upload({ [main]: { theme: 'studio-light', ideThemeBinding: 'manual' } }),
  ]);
  await replace.waitFor();
  assert.equal(JSON.parse(await read(main)).ideThemeBinding, 'manual');
  assert.equal(await read(compiler), null);

  await replace.check();
  await seedCompiler();
  await upload({ [main]: { theme: 'studio-dark', ideThemeBinding: 'auto' } });
  await page.locator('html.dark[data-theme="studio-dark"]').waitFor({ timeout: 5000 });
  assert.equal(JSON.parse(await read(main)).theme, 'studio-dark');
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.editorTheme === 'onedark-dark', compiler, { timeout: 5000 });
  assert.equal(JSON.parse(await read(compiler)).wordWrap, true);
  console.log('设置替换导入：失败保留原值、手动模式清理缺省项、自动模式恢复默认偏好并同步主题');
} finally {
  await browser.close();
}
