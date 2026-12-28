import assert from 'node:assert/strict';
import { classicLayoutInit } from './_classic-layout.js';
import { chromium } from 'playwright';

/**
 * 左侧 AI 入口三态回归：
 *   - 正常（idle）：紫蓝渐变；
 *   - 正在生成（generating）：蓝色 + 旋转指示；
 *   - 回复完成但未查看（unread）：绿色 + 未读角标；打开面板查看后回到正常。
 * 同时验证 AI 与题面语言翻译按钮共用左下角竖栏，悬停可显示具体功能名。
 */

const base = process.env.BASE_URL || 'http://127.0.0.1:3096';
const PROBLEM = 'abc001_1';
const ANSWER = '这是稍后完成的完整回复，用于验证未读状态。';
const SETTINGS = {
  aiProviders: {
    list: [{ id: 'p1', name: '测试', apiFormat: 'openai', baseUrl: 'https://ai.example/v1', apiKey: 'sk-test', models: ['m'] }],
    activeId: 'p1',
  },
  aiAssign: { chat: { providerId: 'p1', model: 'm', thinking: 'off', proxy: true, proxyOverride: 'proxy' } },
  chat: { source: 'inline', floatingButton: true, displayMode: 'float', mode: 'chat' },
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await context.addInitScript((settings) => {
  localStorage.setItem('stmt-settings-v1', JSON.stringify(settings));
  localStorage.setItem('ac-seen-version-v1', '99.99.99');
}, SETTINGS);
const sseBody = [
  `data: ${JSON.stringify({ choices: [{ delta: { content: ANSWER.slice(0, 10) } }] })}\n\n`,
  `data: ${JSON.stringify({ choices: [{ delta: { content: ANSWER.slice(10) } }] })}\n\n`,
  'data: [DONE]\n\n',
].join('');
await context.route('**/api/ai/proxy', async (route) => {
  await new Promise((resolve) => setTimeout(resolve, 1800));
  await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' }, body: sseBody });
});

const page = await context.newPage();
const issues = [];
page.on('pageerror', (error) => issues.push(error.message));
const ai = () => page.locator('.lang-fab button[data-ai-state]');
const dialog = () => page.locator('[role="dialog"][aria-label="AI 对话"]');

try {
  await page.addInitScript(classicLayoutInit);
  await page.goto(`${base}/problems/atcoder/${PROBLEM}`, { waitUntil: 'domcontentloaded' });
  await ai().waitFor({ state: 'visible', timeout: 60_000 });
  assert.equal(await ai().getAttribute('data-ai-state'), 'idle');
  const idleBg = await ai().evaluate((el) => getComputedStyle(el).backgroundImage);

  await ai().hover();
  await page.waitForTimeout(150);
  const tip = page.locator('[data-hover-tip]');
  await tip.waitFor();
  assert.match(await tip.textContent(), /AI 对话/);

  await ai().click();
  await dialog().waitFor({ state: 'visible', timeout: 30_000 });
  await dialog().locator('textarea').fill('请回答');
  await dialog().getByRole('button', { name: '发送', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.lang-fab button[data-ai-state]')?.getAttribute('data-ai-state') === 'generating', null, { timeout: 10_000 });
  assert.equal(await page.locator('.lang-fab button[data-ai-state] [data-ai-spinner]').count(), 1, '生成中应显示旋转指示');
  const generatingBg = await ai().evaluate((el) => getComputedStyle(el).backgroundImage);

  // 关闭面板时回复仍在生成，完成后面板未打开 → 未读
  await dialog().getByRole('button', { name: '关闭', exact: true }).click();
  await dialog().waitFor({ state: 'hidden', timeout: 10_000 });
  await page.waitForFunction(() => document.querySelector('.lang-fab button[data-ai-state]')?.getAttribute('data-ai-state') === 'unread', null, { timeout: 15_000 });
  assert.equal(await page.locator('.lang-fab button[data-ai-state] [data-ai-unread-dot]').count(), 1, '未读应显示独立角标');
  assert.match(await ai().getAttribute('aria-label'), /未读|未查看/);
  const unreadBg = await ai().evaluate((el) => getComputedStyle(el).backgroundImage);
  assert.equal(new Set([idleBg, generatingBg, unreadBg]).size, 3, `三态颜色应互不相同：${JSON.stringify({ idleBg, generatingBg, unreadBg })}`);

  // 点击（或再次打开）后清除未读，回到正常态并能看到完整回复
  await ai().click();
  await dialog().waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForFunction(() => document.querySelector('.lang-fab button[data-ai-state]')?.getAttribute('data-ai-state') === 'idle', null, { timeout: 10_000 });
  await page.waitForFunction((answer) => (document.querySelector('[role="dialog"][aria-label="AI 对话"]')?.textContent || '').includes(answer), ANSWER, { timeout: 15_000 });
  assert.equal(await page.locator('.lang-fab button[data-ai-state] [data-ai-unread-dot]').count(), 0);
  assert.deepEqual(issues, []);
  console.log('左侧 AI 入口三态（正常 / 生成中 / 完成未读）与悬停功能名回归通过');
} finally {
  await browser.close();
}
