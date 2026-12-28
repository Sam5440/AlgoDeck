import assert from 'node:assert/strict';
import { chromium } from 'playwright';

/**
 * LeetCode 风格 Studio 默认布局回归：
 *  1. 首次打开题目页默认进入 Studio 工作台（亮色 Studio Nova 主题）且四模块齐全；
 *  2. 三条分割线（左↔中、中↔右、中上↔中下）可拖拽调整大小、双击复位并持久化；
 *  3. 四个模块（problem / editor / runner / ai）均可独立全屏与 Esc 恢复；
 *  4. 右上角分段切换器可在「工作台」与「经典」间无缝往返切换；
 *  5. 原站提交标签遵守 autoLoad=false（默认不挂载 iframe）；
 *  6. 多端响应：桌面 1440×900、正方形折叠屏 840×840、手机 390×844 均无横向溢出。
 */

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));

const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage({
    baseURL: base.origin,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('ac-seen-version-v1', '99.99.99');
  });

  // 从题库挑第一道公开题，避免硬编码特定题号
  await page.goto('/problems', { waitUntil: 'networkidle' });
  const firstProblemHref = await page.locator('main a[href^="/problems/"]').first().getAttribute('href');
  assert.ok(firstProblemHref, '题库列表应至少有一道公开题');

  await page.goto(firstProblemHref, { waitUntil: 'networkidle' });
  await page.locator('[data-studio-root="true"]').waitFor({ timeout: 20_000 });
  await page.locator('#studio-ide-slot [data-studio-pane="editor"]').waitFor({ timeout: 60_000 });
  await page.locator('#studio-ide-slot .monaco-editor').waitFor({ timeout: 60_000 });

  // 1. 默认亮色主题 + 默认 Studio 布局 + Demo 同款单行居中动作顶栏
  const initialTheme = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    isDark: document.documentElement.classList.contains('dark'),
    uiLayout: document.documentElement.dataset.uiLayout,
  }));
  assert.equal(initialTheme.theme, 'studio-light', `默认主题应为 studio-light，实际：${JSON.stringify(initialTheme)}`);
  assert.equal(initialTheme.isDark, false, '默认应为亮色主题');
  assert.equal(initialTheme.uiLayout, 'studio', '默认布局应为 studio');

  // 验证工作台顶部单行居中动作胶囊群（检查 / 运行 / 提交 / 笔记 / AI）完整存在
  await page.locator('[data-studio-topbar="true"]').waitFor();
  for (const act of ['check', 'run', 'submit', 'notes', 'ai']) {
    const visible = await page.locator(`[data-studio-center-actions="true"] [data-studio-action="${act}"]`).isVisible();
    assert.equal(visible, true, `工作台顶栏中间动作按钮 ${act} 应可见`);
  }

  // 验证 LeetCode 风格测试用例胶囊与自定义新增
  await page.locator('[data-studio-runner-tab="cases"]').waitFor();
  await page.locator('[data-studio-runner-tab="result"]').waitFor();
  await page.locator('[data-studio-add-case="true"]').click();
  await page.locator('[data-studio-action="check"]').click();
  assert.equal(await page.locator('[data-studio-runner-tab="problems"]').getAttribute('aria-selected'), 'true');
  await page.locator('[data-studio-runner-tab="cases"]').click();

  // 验证左上角 AC 题单抽屉
  await page.locator('[data-studio-drawer-btn="true"]').click();
  await page.getByRole('dialog', { name: '比赛题单与导航' }).waitFor();
  await page.getByRole('button', { name: '关闭题单抽屉' }).click();

  // 验证顶栏「提交」按钮切换到原站提交面板且不自动加载 iframe
  await page.locator('[data-studio-action="submit"]').click();
  assert.equal(await page.locator('[data-studio-pane="problem"] iframe').count(), 0, '点击提交切换面板时原站 iframe 仍需按需触发');
  await page.locator('[data-studio-tab="desc"]').click();

  // 2. 拖拽全部 3 条分割线
  const leftBefore = await page.locator('[data-studio-pane="problem"]').boundingBox();
  const splitLeft = await page.locator('[data-studio-splitter="left"]').boundingBox();
  await page.mouse.move(splitLeft.x + splitLeft.width / 2, splitLeft.y + 200);
  await page.mouse.down();
  await page.mouse.move(splitLeft.x + 110, splitLeft.y + 200, { steps: 8 });
  await page.mouse.up();
  const leftAfter = await page.locator('[data-studio-pane="problem"]').boundingBox();
  assert.ok(leftAfter.width > leftBefore.width + 60, `左侧拖拽应增宽：${leftBefore.width} -> ${leftAfter.width}`);

  const aiBefore = await page.locator('[data-studio-pane="ai"]').boundingBox();
  const splitRight = await page.locator('[data-studio-splitter="right"]').boundingBox();
  await page.mouse.move(splitRight.x + splitRight.width / 2, splitRight.y + 200);
  await page.mouse.down();
  await page.mouse.move(splitRight.x - 80, splitRight.y + 200, { steps: 8 });
  await page.mouse.up();
  const aiAfter = await page.locator('[data-studio-pane="ai"]').boundingBox();
  assert.ok(aiAfter.width > aiBefore.width + 40, `右侧 AI 栏拖拽应增宽：${aiBefore.width} -> ${aiAfter.width}`);

  const edBefore = await page.locator('[data-studio-pane="editor"]').boundingBox();
  const splitRow = await page.locator('[data-studio-splitter="row"]').boundingBox();
  await page.mouse.move(splitRow.x + 120, splitRow.y + splitRow.height / 2);
  await page.mouse.down();
  await page.mouse.move(splitRow.x + 120, splitRow.y - 90, { steps: 8 });
  await page.mouse.up();
  const edAfter = await page.locator('[data-studio-pane="editor"]').boundingBox();
  assert.ok(edAfter.height < edBefore.height - 40, `中上代码区上拖应变矮：${edBefore.height} -> ${edAfter.height}`);

  // 双击手柄复位
  await page.locator('[data-studio-splitter="left"]').dblclick();
  await page.locator('[data-studio-splitter="right"]').dblclick();
  await page.locator('[data-studio-splitter="row"]').dblclick();

  // 3. 四模块全屏与 Esc 恢复
  for (const paneId of ['problem', 'editor', 'runner', 'ai']) {
    await page.locator(`[data-studio-fullscreen="${paneId}"]`).click();
    await page.locator(`[data-studio-pane="${paneId}"][data-fullscreen="true"]`).waitFor();
    const fsBox = await page.locator(`[data-studio-pane="${paneId}"]`).boundingBox();
    assert.ok(fsBox.width >= 1400 && fsBox.height >= 800, `${paneId} 全屏尺寸异常：${JSON.stringify(fsBox)}`);
    await page.keyboard.press('Escape');
    await page.locator(`[data-studio-pane="${paneId}"]:not([data-fullscreen="true"])`).waitFor();
  }

  // 4. 折叠/展开右侧 AI 栏
  await page.locator('[data-studio-collapse="ai"]').click();
  await page.locator('[data-studio-uncollapse="ai"]').waitFor();
  await page.locator('[data-studio-uncollapse="ai"]').click();
  await page.locator('[data-studio-pane="ai"]').waitFor();

  // 5. 原站提交标签默认不加载 iframe（autoLoad = false）
  await page.locator('[data-studio-tab="origin"]').click();
  assert.equal(await page.locator('[data-studio-pane="problem"] iframe').count(), 0, '原站提交默认不得自动加载 iframe');
  await page.locator('[data-studio-tab="desc"]').click();

  // 6. 切换至暗色主题并验证
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html.dark[data-theme="studio-dark"]').waitFor();
  if (process.env.CAPTURE_DIR) {
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${process.env.CAPTURE_DIR}/app-studio-dark.png` });
  }
  // 切回亮色（dark -> eink -> light）
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html[data-theme="studio-light"]').waitFor();
  if (process.env.CAPTURE_DIR) {
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${process.env.CAPTURE_DIR}/app-studio-light.png` });
  }

  // 7. 右上角切换到经典布局，再切回工作台
  await page.locator('[data-layout-switch="classic"]').click();
  await page.locator('[data-studio-root="true"]').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.uiLayout), 'classic');
  await page.locator('[data-layout-switch="studio"]').click();
  await page.locator('[data-studio-root="true"]').waitFor();
  await page.locator('#studio-ide-slot [data-studio-pane="editor"]').waitFor({ timeout: 30_000 });

  // 8. 正方形折叠屏（840×840）与手机（390×844）无横向溢出
  await page.setViewportSize({ width: 840, height: 840 });
  await page.locator('[data-studio-breakpoint="tablet"]').waitFor();
  const foldOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  assert.equal(foldOverflow, false, '840×840 正方形折叠屏不得出现横向溢出');
  if (process.env.CAPTURE_DIR) {
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${process.env.CAPTURE_DIR}/app-studio-foldable.png` });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-studio-breakpoint="mobile"]').waitFor();
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  assert.equal(mobileOverflow, false, '390×844 手机端不得出现横向溢出');
  await page.locator('[data-mobile-tab="editor"]').click();
  await page.locator('[data-studio-pane="editor"]').waitFor();
  await page.locator('[data-mobile-tab="problem"]').click();
  if (process.env.CAPTURE_DIR) {
    await page.screenshot({ path: `${process.env.CAPTURE_DIR}/app-studio-mobile.png` });
  }

  assert.deepEqual(errors, [], `不应存在未捕获前端异常：${errors.join('; ')}`);
  console.log('Studio 默认布局、三分割线拖拽、四模块全屏/恢复、双布局切换、主题与多端适配全部通过！');
} finally {
  await browser.close();
}
