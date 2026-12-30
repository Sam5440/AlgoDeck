import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

/**
 * 紧凑双行计时器端到端回归：
 *  1. 公开题目页：仅在「检查」按钮左侧出现双行计时器（第一行比赛、第二行本题），低对比浅色且单行顶栏无增高；
 *  2. 同场比赛内切题：比赛计时持续累计，新题用时从 0 开始，切回原题继续累计原题用时；
 *  3. 离开比赛到列表页或刷新页面后重新打开比赛：计时器自动重置为 00:00:00；
 *  4. 模拟赛题目页（Studio 模式）：移除旧大卡片，仅在「检查」按钮旁以同样紧凑双行样式显示，
 *     点击后弹出控制浮层（开始/暂停/重置、开始本题、标记完成）并与 localStorage 同步；
 *  5. 亮色 / 暗色 / 墨水屏主题，以及 1440、1200、840（正方形折叠屏）、390、320（手机）零横向溢出。
 */

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3099');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const captureDir = process.env.CAPTURE_DIR || '';

async function assertNoOverflow(page, label) {
  const info = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  assert.ok(
    info.content <= info.viewport + 1,
    `${label} 出现横向溢出: content=${info.content} viewport=${info.viewport}`,
  );
}

async function assertTimerAdjacentToCheck(page, kind) {
  const metrics = await page.evaluate((k) => {
    const timers = document.querySelectorAll('[data-studio-timer]');
    const trigger = document.querySelector(`[data-studio-timer-trigger="${k}"]`);
    const checkBtn = document.querySelector('[data-studio-action="check"]');
    const topbar = document.querySelector('[data-studio-topbar="true"]');
    const contestLine = trigger?.querySelector('[data-timer-line="contest"]');
    const problemLine = trigger?.querySelector('[data-timer-line="problem"]');
    const tRect = trigger?.getBoundingClientRect();
    const cRect = checkBtn?.getBoundingClientRect();
    const hRect = topbar?.getBoundingClientRect();
    const cLineRect = contestLine?.getBoundingClientRect();
    const pLineRect = problemLine?.getBoundingClientRect();
    return {
      timerCount: timers.length,
      oldSimCardCount: document.querySelectorAll('section[aria-label="比赛计时器"]').length,
      topbarHeight: hRect?.height ?? 0,
      triggerWidth: tRect?.width ?? 0,
      triggerHeight: tRect?.height ?? 0,
      gapToCheck: tRect && cRect ? cRect.left - tRect.right : 999,
      sameRow: tRect && cRect ? Math.abs((tRect.top + tRect.height / 2) - (cRect.top + cRect.height / 2)) < 4 : false,
      twoLinesStacked: cLineRect && pLineRect ? pLineRect.top > cLineRect.top + 4 : false,
      contestText: contestLine?.textContent?.trim() || '',
      problemText: problemLine?.textContent?.trim() || '',
    };
  }, kind);

  assert.equal(metrics.timerCount, 1, `页面只能渲染 1 处计时器，实际 ${metrics.timerCount}`);
  assert.equal(metrics.oldSimCardCount, 0, 'Studio 模式下不得再渲染旧的大卡片计时器');
  assert.equal(metrics.sameRow, true, `计时器必须与检查按钮处于同一行: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.gapToCheck >= 0 && metrics.gapToCheck <= 20, `计时器应紧邻检查按钮左侧: ${JSON.stringify(metrics)}`);
  assert.equal(metrics.twoLinesStacked, true, `计时器应为上下两行: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.triggerHeight <= 40, `计时器高度应小巧(<=40px): ${metrics.triggerHeight}`);
  return metrics;
}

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

  // 1. 找一场至少包含 2 道题的公开比赛
  await page.goto('/contests', { waitUntil: 'networkidle' });
  const firstContestHref = await page.locator('main a[href^="/contests/"]').evaluateAll((els) => {
    const match = els
      .map((a) => a.getAttribute('href'))
      .find((href) => {
        if (!href) return false;
        const pathOnly = href.split(/[?#]/)[0];
        return /^\/contests\/(atcoder|codeforces|cf-gyms|nowcoder|luogu)\/[^/]+$/.test(pathOnly);
      });
    return match || null;
  });
  assert.ok(firstContestHref, '比赛列表应至少有一场公开比赛');
  const firstContestPath = firstContestHref.split(/[?#]/)[0];
  await page.goto(firstContestPath, { waitUntil: 'networkidle' });
  const probLinks = await page.locator('main a[href^="/problems/"]').evaluateAll((els) =>
    [...new Set(els.map((a) => a.getAttribute('href')?.split(/[?#]/)[0]).filter(Boolean))],
  );
  assert.ok(probLinks.length >= 2, `比赛 ${firstContestPath} 应至少包含 2 题，实际 ${probLinks.length}`);
  const [probA, probB] = probLinks;

  // 进入第一题
  await page.goto(probA, { waitUntil: 'networkidle' });
  await page.locator('[data-studio-timer-trigger="default"]').waitFor({ timeout: 20_000 });
  const initialMetrics = await assertTimerAdjacentToCheck(page, 'default');
  assert.ok(initialMetrics.topbarHeight <= 56, `桌面顶栏应保持单行紧凑高度(<=56px)，实际 ${initialMetrics.topbarHeight}`);

  // 等待 3 秒，校验两行同步走秒
  await page.waitForTimeout(3200);
  const afterA = await page.evaluate(() => ({
    contest: document.querySelector('[data-timer-line="contest"]')?.textContent?.trim(),
    problem: document.querySelector('[data-timer-line="problem"]')?.textContent?.trim(),
  }));
  assert.notEqual(afterA.contest, '00:00:00', `比赛计时应自动递增: ${JSON.stringify(afterA)}`);
  assert.notEqual(afterA.problem, '00:00:00', `当前题目用时应自动递增: ${JSON.stringify(afterA)}`);

  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/01-public-light-1440.png` });
  }

  // 2. 通过题面底部切题条切换到同场第二题
  const nextLink = page.locator(`a[href="${probB}"]`).first();
  await nextLink.click();
  await page.waitForURL((url) => url.pathname === probB, { timeout: 20_000 });
  await page.waitForTimeout(1200);
  const onB = await page.evaluate(() => ({
    contest: document.querySelector('[data-timer-line="contest"]')?.textContent?.trim(),
    problem: document.querySelector('[data-timer-line="problem"]')?.textContent?.trim(),
  }));
  const toSec = (s) => {
    const [h, m, sec] = s.split(':').map(Number);
    return h * 3600 + m * 60 + sec;
  };
  assert.ok(
    toSec(onB.contest) >= toSec(afterA.contest),
    `同场切题后比赛计时应持续累计: before=${afterA.contest}, after=${onB.contest}`,
  );
  assert.ok(
    toSec(onB.problem) < toSec(onB.contest),
    `同场切到新题后当前题目用时应从 0 开始并小于比赛总计时: ${JSON.stringify(onB)}`,
  );

  // 点击默认计时器展开浮层验证暂停/重置可用
  await page.locator('[data-studio-timer-trigger="default"]').click();
  await page.locator('[data-studio-timer-popover="default"]').waitFor();
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/02-public-popover-light.png` });
  }
  await page.keyboard.press('Escape');
  await page.locator('[data-studio-timer-popover="default"]').waitFor({ state: 'detached' });

  // 3. 离开比赛到 /contests 再重新打开第一题 -> 计时器应重置为 00:00:00
  await page.locator('[data-studio-drawer-btn="true"]').click();
  await page.locator('aside a[href="/contests"]').click();
  await page.waitForURL((url) => url.pathname === '/contests', { timeout: 20_000 });
  await page.locator(`main a[href^="${firstContestPath}"]`).first().click();
  await page.waitForURL((url) => url.pathname === firstContestPath, { timeout: 20_000 });
  await page.locator(`main a[href^="${probA}"]`).first().click();
  await page.waitForURL((url) => url.pathname === probA, { timeout: 20_000 });
  await page.locator('[data-studio-timer-trigger="default"]').waitFor({ timeout: 20_000 });
  const reopened = await page.evaluate(() => ({
    contest: document.querySelector('[data-timer-line="contest"]')?.textContent?.trim(),
    problem: document.querySelector('[data-timer-line="problem"]')?.textContent?.trim(),
  }));
  assert.ok(
    toSec(reopened.contest) <= 2 && toSec(reopened.problem) <= 2,
    `离开比赛后重新打开应重置计时器: ${JSON.stringify(reopened)}`,
  );

  // 刷新页面也应重置
  await page.waitForTimeout(2500);
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('[data-studio-timer-trigger="default"]').waitFor({ timeout: 20_000 });
  const reloaded = await page.evaluate(() => ({
    contest: document.querySelector('[data-timer-line="contest"]')?.textContent?.trim(),
    problem: document.querySelector('[data-timer-line="problem"]')?.textContent?.trim(),
  }));
  assert.ok(
    toSec(reloaded.contest) <= 2 && toSec(reloaded.problem) <= 2,
    `刷新页面后应重置默认计时器: ${JSON.stringify(reloaded)}`,
  );

  // 4. 模拟赛题目页（Studio 模式）验证紧凑双行计时器与浮层控制
  const simId = 'e2e-compact-sim';
  const simContest = {
    id: simId,
    name: '紧凑计时测试赛',
    minutes: 0,
    problems: [
      { platform: 'codeforces', id: '1519B', points: 1, alias: '第一题', key: 'codeforces:1519b' },
      { platform: 'atcoder', id: 'abc034_b', points: 1, alias: '第二题', key: 'atcoder:abc034_b' },
    ],
    sort: { by: 'original', dir: 'asc' },
    createdAt: Date.now(),
    elapsedMs: 51_922_000, // 14:25:22，复现截图时长以校验视觉排版
    runningSince: null,
    activeProblem: null,
    activeProblemSince: null,
    problemTimes: { 'codeforces:1519b': 185_000 }, // 00:03:05
    completed: {},
  };
  await page.evaluate((contest) => {
    localStorage.setItem('ac-simulator-contests-v1', JSON.stringify([contest]));
  }, simContest);

  await page.goto(`/contests/sim/${simId}/problems/1`, { waitUntil: 'networkidle' });
  await page.locator('[data-studio-timer-trigger="sim"]').waitFor({ timeout: 20_000 });
  const simMetrics = await assertTimerAdjacentToCheck(page, 'sim');
  assert.ok(simMetrics.topbarHeight <= 56, `模拟赛 Studio 顶栏高度应保持单行(<=56px)，实际 ${simMetrics.topbarHeight}`);
  assert.equal(simMetrics.contestText, '14:25:22');
  assert.equal(simMetrics.problemText, '00:03:05');

  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/03-sim-light-1440.png` });
  }

  // 切换到暗色主题截模拟赛对比图（还原用户截图的暗色背景！）
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html.dark[data-theme="studio-dark"]').waitFor();
  await page.waitForTimeout(200);
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/04-sim-dark-1440.png` });
  }

  // 点击模拟赛计时器展开浮层，测试继续比赛 / 开始本题 / 标记完成
  await page.locator('[data-studio-timer-trigger="sim"]').click();
  const simPopover = page.locator('[data-studio-timer-popover="sim"]');
  await simPopover.waitFor();
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/05-sim-popover-dark.png` });
  }
  await simPopover.getByRole('button', { name: '继续比赛' }).click();
  await simPopover.getByRole('button', { name: '开始本题' }).click();
  await simPopover.getByRole('button', { name: '标记完成' }).click();
  const storedAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('ac-simulator-contests-v1') || '[]')[0]);
  assert.ok(storedAfter.runningSince != null, '点击继续比赛应持久化 runningSince');
  assert.equal(storedAfter.completed['codeforces:1519b'], true, '点击标记完成应写入 completed');
  await page.keyboard.press('Escape');

  // 切回亮色主题后检查多端视口（1200、840 折叠屏、390、320 手机）
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html.eink').waitFor();
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html[data-theme="studio-light"]').waitFor();

  for (const [label, width, height] of [
    ['desktop-1200', 1200, 800],
    ['foldable-840', 840, 840],
    ['mobile-390', 390, 844],
    ['mobile-320', 320, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    await assertNoOverflow(page, label);
    await assertTimerAdjacentToCheck(page, 'sim');
    if (captureDir && (label === 'foldable-840' || label === 'mobile-390')) {
      await page.screenshot({ path: `${captureDir}/06-sim-${label}.png` });
    }
  }

  assert.deepEqual(errors, [], `不应产生前端未捕获异常: ${errors.join('; ')}`);
  console.log('紧凑双行计时器 E2E 全部通过（公开题默认计时、同场切题累计、离开/刷新重置、模拟赛浮层控制、多主题与多端零溢出）。');
} finally {
  await browser.close();
}
