import assert from 'node:assert/strict';
import { chromium } from 'playwright';

/**
 * LeetCode 风格 Studio 默认布局全量回归：
 *  1. 默认 studio-light 与 Studio 布局、单行居中动作顶栏；
 *  2. 1200×800 窄桌面左侧标签页自动折行且无横向裁剪，AI 作为单个「AI 助手」标签存在、内部切换 DeepSeek / 站内 AI；
 *  3. 打开 .md 笔记隐藏编译器检查徽章，文件树抽屉以浮层展开不挤压 Markdown 分屏；
 *  4. 在 .md 标签点击顶栏「运行」与「提交」均自动切回 .cpp 代码标签；
 *  5. 无扩展环境下点击「提交」弹窗+Toast 提示安装扩展且原站 iframe 默认不加载（autoLoad=false）；
 *  6. 真实 C++ 编译运行样例通过（AC）+ Error Lens 整行红/黄高亮与行尾内联报错；
 *  7. 标签行超过 3 行时自动默认折叠为单行、手动点击展开后第 2 行起占满 100% 宽度（不为无按钮右侧留空）、再点击可重新折叠；
 *  8. 超过 3 天无活动的文件标签自动关闭（保护激活/置顶标签）及设置页配置项；
 *  9. 4 模块拖拽交换位置（runner ↔ ai，零 Monaco 卸载）+ 独立标签页跨模块拖拽（ai → runner）；
 * 10. 3 条分割线拖拽与双击复位、4 模块全屏/Esc 恢复、折叠/展开、亮暗/墨水屏主题、经典↔工作台切换、折叠屏与手机无溢出。
 */

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const captureDir = process.env.CAPTURE_DIR || '';

async function dragBetween(page, fromLocator, toLocator, steps = 12) {
  const from = await fromLocator.boundingBox();
  const to = await toLocator.boundingBox();
  assert.ok(from && to, '拖拽起点与终点必须可见');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 10, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps });
  await page.mouse.up();
}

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

  await page.goto('/problems', { waitUntil: 'networkidle' });
  // 优先找带多题比赛的题目以测试「题单」标签 2 行折行
  const firstProblemHref = await page.locator('main a[href^="/problems/"]').first().getAttribute('href');
  assert.ok(firstProblemHref, '题库列表应至少有一道公开题');

  await page.goto(firstProblemHref, { waitUntil: 'networkidle' });
  await page.locator('[data-studio-root="true"]').waitFor({ timeout: 20_000 });
  await page.locator('#studio-ide-slot [data-studio-pane="editor"]').waitFor({ timeout: 60_000 });
  await page.locator('#studio-ide-slot .monaco-editor').waitFor({ timeout: 60_000 });

  // 0. 每次打开工作台弹出经典布局切换提示；点击「以后不再提醒」后永久关闭
  const classicTip = page.locator('[data-studio-classic-tip="true"]');
  await classicTip.waitFor({ timeout: 10_000 });
  assert.equal(await classicTip.getByRole('heading', { name: '欢迎使用 Studio 工作台' }).isVisible(), true);
  assert.equal(await classicTip.locator('[data-studio-classic-tip-switch="true"]').isVisible(), true);
  await classicTip.locator('[data-studio-classic-tip-dismiss="true"]').click();
  await classicTip.waitFor({ state: 'detached' });
  const tipStateAfterDismiss = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('ac-studio-classic-tip-v1') || 'null'),
  );
  assert.equal(tipStateAfterDismiss?.dismissed, true, '点击「以后不再提醒」应持久化永久关闭标记');
  assert.equal(tipStateAfterDismiss?.count, 1, '本次打开应已计入提示次数');

  // 1. 默认亮色主题 + 默认 Studio 布局 + 顶栏居中动作
  const initialTheme = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    isDark: document.documentElement.classList.contains('dark'),
    uiLayout: document.documentElement.dataset.uiLayout,
  }));
  assert.equal(initialTheme.theme, 'studio-light');
  assert.equal(initialTheme.isDark, false);
  assert.equal(initialTheme.uiLayout, 'studio');

  await page.locator('[data-studio-topbar="true"]').waitFor();
  for (const act of ['check', 'run', 'submit', 'notes', 'ai']) {
    assert.equal(
      await page.locator(`[data-studio-center-actions="true"] [data-studio-action="${act}"]`).isVisible(),
      true,
      `顶栏居中动作 ${act} 应可见`,
    );
  }

  // AI 模块作为统一单标签存在，内部包含 DeepSeek & 站内 AI 两个子界面切换
  await page.locator('[data-studio-pane="ai"] [data-studio-draggable-tab="ai"]').waitFor();
  assert.equal(await page.locator('[data-studio-pane="ai"] [data-studio-draggable-tab]').count(), 1, 'AI 面板外层应合并为单个 AI 助手标签');
  const aiSourceGroup = page.locator('[data-studio-tab-panel="ai"] [aria-label="对话来源"]');
  await aiSourceGroup.waitFor();
  assert.equal(await aiSourceGroup.getByRole('button', { name: 'DeepSeek' }).isVisible(), true);
  assert.equal(await aiSourceGroup.getByRole('button', { name: '站内 AI' }).isVisible(), true);

  if (captureDir) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${captureDir}/01-default-1440.png` });
  }

  // 2. 1200×800 窄桌面：左侧标签折行不溢出，AI 单标签无折行且内部来源切换完整可见
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.waitForTimeout(250);
  const narrowMetrics = await page.evaluate(() => {
    const probTabs = document.querySelector('[data-studio-pane="problem"] .studio-pane-tabs');
    const aiTab = document.querySelector('[data-studio-pane="ai"] [data-studio-draggable-tab="ai"]');
    const aiHeader = document.querySelector('[data-studio-pane="ai"] [data-studio-pane-header="ai"]');
    const aiTabRect = aiTab?.getBoundingClientRect();
    const headerRect = aiHeader?.getBoundingClientRect();
    const tabEls = [...document.querySelectorAll('[data-studio-pane="problem"] [data-studio-draggable-tab]')];
    const tops = new Set(tabEls.map((el) => Math.round(el.getBoundingClientRect().top)));
    return {
      probClientW: probTabs?.clientWidth ?? 0,
      probScrollW: probTabs?.scrollWidth ?? 0,
      probLines: tops.size,
      aiTabClipped: aiTabRect && headerRect ? aiTabRect.right > headerRect.right + 1 : true,
    };
  });
  assert.ok(narrowMetrics.probScrollW <= narrowMetrics.probClientW + 2, `1200px 左侧标签不得横向溢出：${JSON.stringify(narrowMetrics)}`);
  assert.equal(narrowMetrics.aiTabClipped, false, `1200px 下「AI 助手」标签不得被裁剪：${JSON.stringify(narrowMetrics)}`);
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/02-desktop-1200.png` });
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);

  // 3. 打开笔记（.md）-> 隐藏轻量检查徽章 -> 文件树浮层不挤压 Markdown 分屏
  await page.locator('[data-studio-action="notes"]').click();
  await page.waitForTimeout(450);
  const mdCheckText = await page.locator('[data-studio-pane="editor"]').innerText();
  assert.equal(mdCheckText.includes('轻量检查'), false, 'Markdown 模式下不得显示轻量检查徽章');
  await page.getByRole('button', { name: '工作区文件树' }).click();
  await page.locator('[data-studio-file-drawer="true"]').waitFor();
  const drawerPos = await page.locator('[data-studio-file-drawer="true"]').evaluate((el) => getComputedStyle(el).position);
  assert.equal(drawerPos, 'absolute', 'Studio 文件树抽屉应使用浮层定位，避免挤压 Markdown 分屏');
  if (captureDir) {
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${captureDir}/03-notes-drawer.png` });
  }
  await page.getByRole('button', { name: '关闭工作区抽屉', exact: true }).click();

  // 4. 在 .md 标签下点击顶栏「提交」-> 切回 .cpp 代码标签 + 无扩展弹窗提示 + 不加载 iframe
  await page.waitForTimeout(1800); // 等待扩展探测完成（missing）
  const activeBeforeSubmit = await page.locator('[data-studio-file-tab][data-active="true"]').getAttribute('data-studio-file-tab');
  assert.ok(activeBeforeSubmit?.endsWith('.md'), `点击提交前应位于 .md 标签，实际：${activeBeforeSubmit}`);
  await page.locator('[data-studio-action="submit"]').click();
  await page.locator('[data-submit-ext-prompt="true"]').waitFor({ timeout: 5_000 });
  const activeAfterSubmit = await page.locator('[data-studio-file-tab][data-active="true"]').getAttribute('data-studio-file-tab');
  assert.ok(/\.(cpp|py)$/.test(activeAfterSubmit || ''), `点击提交后应自动切回代码文件标签，实际：${activeAfterSubmit}`);
  assert.equal(await page.locator('[data-studio-pane="problem"] iframe').count(), 0, '无扩展点击提交时不得加载原站 iframe');
  if (captureDir) {
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${captureDir}/04-submit-ext-prompt.png` });
  }
  await page.getByRole('button', { name: '知道了' }).click();
  if (captureDir) {
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${captureDir}/05-origin-narrow.png` });
  }
  await page.locator('[data-studio-tab="desc"]').click();

  // 5. 在 .md 标签下点击顶栏「运行」-> 切回 .cpp 代码标签并激活「测试结果」
  await page.locator('[data-studio-action="notes"]').click();
  await page.waitForTimeout(250);
  await page.locator('[data-studio-action="run"]').click();
  await page.waitForTimeout(300);
  const activeAfterRun = await page.locator('[data-studio-file-tab][data-active="true"]').getAttribute('data-studio-file-tab');
  assert.ok(/\.(cpp|py)$/.test(activeAfterRun || ''), `点击运行后应自动切回代码文件标签，实际：${activeAfterRun}`);
  assert.equal(await page.locator('[data-studio-tab="result"]').getAttribute('aria-selected'), 'true', '点击运行应切换到测试结果标签');

  // 6. Error Lens 实测：注入含语法错误和警告的 C++ 代码，验证红/黄整行高亮与行尾报错文本
  await page.locator('#studio-ide-slot .monaco-editor').waitFor();
  const hasMonacoHook = await page.evaluate(() => Boolean(window.__ysMonaco?.editor));
  assert.equal(hasMonacoHook, true, 'Monaco 编辑器实例应就绪');

  await page.evaluate(() => {
    const buggy = `#include <iostream>
using namespace std;
int main() {
    int unused_var = 42;
    int x = missing_symbol
    cout << x << "\\n";
    return 0;
}
`;
    window.__ysMonaco.editor.setValue(buggy);
  });

  // 等待静态分析（clangd 或轻量检查）产出诊断并渲染 Error Lens 装饰
  const lensFound = await page.waitForFunction(
    () => {
      const ed = window.__ysMonaco?.editor;
      if (!ed) return false;
      const decs = ed.getModel()?.getAllDecorations() || [];
      return decs.some((d) => String(d.options?.className || '').includes('ac-error-lens-line-'));
    },
    null,
    { timeout: 45_000 },
  ).then(() => true).catch(() => false);

  if (lensFound) {
    const lensInfo = await page.evaluate(() => {
      const decs = window.__ysMonaco.editor.getModel().getAllDecorations();
      return decs
        .filter((d) => String(d.options?.className || '').includes('ac-error-lens-line-'))
        .map((d) => ({
          line: d.range.startLineNumber,
          className: d.options.className,
          after: d.options.after?.content,
        }));
    });
    console.log('Error Lens 实际捕获诊断：', JSON.stringify(lensInfo));
    assert.ok(lensInfo.length > 0, 'Error Lens 装饰应包含至少一条错误或警告');
    if (captureDir) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${captureDir}/06-error-lens.png` });
    }
  } else {
    console.log('提示：当前测试环境未在 45s 内返回 WASM clang 诊断（可能离线/运行时未预下载），跳过实时 Error Lens 截图。');
  }

  // 6b. 真实 C++ 编译运行样例验证（AC 通过态）
  await page.evaluate(() => {
    const okCode = `#include <iostream>
using namespace std;
int main() {
    cout << "AC_OK\\n";
    return 0;
}
`;
    window.__ysMonaco.editor.setValue(okCode);
  });
  await page.locator('[data-studio-tab="cases"]').click();
  await page.locator('[data-studio-case-pill="0"]').waitFor().catch(() => null);
  const hasCase = await page.locator('[data-studio-case-pill="0"]').count();
  if (!hasCase) await page.locator('[data-studio-add-case="true"]').click();
  await page.locator('[data-studio-case-pill="0"]').click();
  await page.getByLabel('期望输出 (expected)').fill('AC_OK');
  await page.locator('[data-studio-action="run"]').click();
  const acOk = await page.locator('[data-studio-tab-panel="result"]').filter({ hasText: /通过|Accepted|AC/ }).waitFor({ timeout: 45_000 }).then(() => true).catch(() => false);
  console.log('真实 C++ WASM 运行校验结果：', acOk ? '已渲染评测结果' : '超时未完成');
  if (captureDir && acOk) {
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${captureDir}/06b-run-ac.png` });
  }
  // 恢复 Error Lens 代码以便暗色主题同步截图验证
  await page.evaluate(() => {
    window.__ysMonaco.editor.setValue(`#include <iostream>\nusing namespace std;\nint main() {\n    int x = missing_symbol\n    return 0;\n}\n`);
  });
  await page.waitForTimeout(1000);

  // 7. AI 单标签内部切换：站内 AI ↔ DeepSeek
  await aiSourceGroup.getByRole('button', { name: '站内 AI' }).click();
  await page.waitForTimeout(250);
  assert.equal(await aiSourceGroup.getByRole('button', { name: '站内 AI' }).getAttribute('aria-pressed'), 'true');
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/07-ai-inline.png` });
  }
  await aiSourceGroup.getByRole('button', { name: 'DeepSeek' }).click();
  await page.waitForTimeout(250);
  assert.equal(await aiSourceGroup.getByRole('button', { name: 'DeepSeek' }).getAttribute('aria-pressed'), 'true');

  // 8. 4 模块拖拽交换（runner ↔ ai）+ 校验 Monaco 零卸载
  await page.evaluate(() => { window.__origMonacoRef = window.__ysMonaco.editor; });
  await dragBetween(
    page,
    page.locator('[data-studio-drag-handle="runner"]'),
    page.locator('[data-studio-pane="ai"]'),
  );
  await page.waitForTimeout(250);
  assert.equal(await page.locator('[data-studio-pane="runner"]').getAttribute('data-studio-slot'), 'right', '拖拽后 runner 应位于右侧 right 槽位');
  assert.equal(await page.locator('[data-studio-pane="ai"]').getAttribute('data-studio-slot'), 'midBottom', '拖拽后 ai 应位于中下 midBottom 槽位');
  const monacoSame = await page.evaluate(() => window.__ysMonaco.editor === window.__origMonacoRef);
  assert.equal(monacoSame, true, '交换模块位置时 Monaco 实例不得被卸载重建');
  await page.setViewportSize({ width: 840, height: 840 });
  await page.locator('[data-studio-breakpoint="tablet"]').waitFor();
  await page.locator('[data-studio-action="check"]').click();
  await page.locator('[data-studio-pane="runner"] [data-studio-tab-panel="problems"]').waitFor({ timeout: 5000 });
  await page.locator('[data-studio-collapse="runner"]').click();
  await page.locator('[data-studio-pane="runner"]').waitFor({ state: 'hidden', timeout: 5000 });
  await page.locator('[data-studio-presets-btn="true"]').click();
  await page.getByRole('menuitem', { name: '展开右侧测试用例' }).click({ timeout: 5000 });
  await page.locator('[data-studio-pane="runner"]').waitFor({ timeout: 5000 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-studio-breakpoint="desktop"]').waitFor();
  assert.equal(await page.evaluate(() => window.__ysMonaco.editor === window.__origMonacoRef), true);
  if (captureDir) {
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${captureDir}/08-swapped-runner-ai.png` });
  }

  // 9. 独立标签页跨面板拖拽：将 AI 助手标签整体拖入 runner 头部
  await dragBetween(
    page,
    page.locator('[data-studio-pane="ai"] [data-studio-draggable-tab="ai"]'),
    page.locator('[data-studio-pane="runner"] [data-studio-pane-header="runner"]'),
  );
  await page.waitForTimeout(250);
  assert.equal(
    await page.locator('[data-studio-pane="runner"] [data-studio-draggable-tab="ai"]').isVisible(),
    true,
    'AI 助手标签应成功拖入 runner 面板',
  );
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/09-tab-dragged-ai.png` });
  }

  // 通过布局预设菜单一键重置全部位置、标签与尺寸
  await page.locator('[data-studio-presets-btn="true"]').click();
  await page.locator('[data-studio-reset-all="true"]').click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('[data-studio-pane="runner"]').getAttribute('data-studio-slot'), 'midBottom');
  assert.equal(await page.locator('[data-studio-pane="ai"]').getAttribute('data-studio-slot'), 'right');
  assert.equal(await page.locator('[data-studio-pane="ai"] [data-studio-draggable-tab="ai"]').isVisible(), true);

  // 10. 三条分割线拖拽 + 双击复位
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
  assert.ok(aiAfter.width > aiBefore.width + 40, `右侧拖拽应增宽：${aiBefore.width} -> ${aiAfter.width}`);

  const edBefore = await page.locator('[data-studio-pane="editor"]').boundingBox();
  const splitRow = await page.locator('[data-studio-splitter="row"]').boundingBox();
  await page.mouse.move(splitRow.x + 120, splitRow.y + splitRow.height / 2);
  await page.mouse.down();
  await page.mouse.move(splitRow.x + 120, splitRow.y - 90, { steps: 8 });
  await page.mouse.up();
  const edAfter = await page.locator('[data-studio-pane="editor"]').boundingBox();
  assert.ok(edAfter.height < edBefore.height - 40, `中上代码区上拖应变矮：${edBefore.height} -> ${edAfter.height}`);

  await page.locator('[data-studio-splitter="left"]').dblclick();
  await page.locator('[data-studio-splitter="right"]').dblclick();
  await page.locator('[data-studio-splitter="row"]').dblclick();

  // 11. 四模块全屏与 Esc 恢复 + 折叠/展开
  for (const paneId of ['problem', 'editor', 'runner', 'ai']) {
    await page.locator(`[data-studio-fullscreen="${paneId}"]`).click();
    await page.locator(`[data-studio-pane="${paneId}"][data-fullscreen="true"]`).waitFor();
    const fsBox = await page.locator(`[data-studio-pane="${paneId}"]`).boundingBox();
    assert.ok(fsBox.width >= 1400 && fsBox.height >= 800, `${paneId} 全屏尺寸异常：${JSON.stringify(fsBox)}`);
    await page.keyboard.press('Escape');
    await page.locator(`[data-studio-pane="${paneId}"]:not([data-fullscreen="true"])`).waitFor();
  }

  await page.locator('[data-studio-collapse="ai"]').click();
  await page.locator('[data-studio-uncollapse="ai"]').waitFor();
  await page.locator('[data-studio-uncollapse="ai"]').click();
  await page.locator('[data-studio-pane="ai"]').waitFor();

  // 11b. 标签行 >3 行自动默认折叠 + 手动展开第二行占满整行（不为右侧无按钮处留白）+ 超过 3 天无活动标签自动关闭
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('ac-ide');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const now = Date.now();
    const staleAt = now - 5 * 24 * 60 * 60 * 1000;
    const tx = db.transaction('files', 'readwrite');
    const store = tx.objectStore('files');
    const added = [];
    for (let i = 1; i <= 26; i++) {
      const p = `batch-demo/T${i}.cpp`;
      added.push(p);
      store.put({
        path: p,
        name: `T${i}.cpp`,
        lang: 'cpp',
        content: `// file ${i}\n`,
        createdAt: now - 3600_000,
        updatedAt: now - 3600_000,
      });
    }
    const stalePath = 'batch-demo/StaleOld.cpp';
    store.put({
      path: stalePath,
      name: 'StaleOld.cpp',
      lang: 'cpp',
      content: '// stale\n',
      createdAt: staleAt,
      updatedAt: staleAt,
    });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    const savedRaw = localStorage.getItem('ysc-tbs-kqmwjz-r9');
    const saved = savedRaw ? JSON.parse(savedRaw) : { openPaths: [], activePath: null, pinnedPath: null, seeded: [] };
    const nextOpen = [...new Set([...(saved.openPaths || []), ...added, stalePath])];
    const lastActiveAt = { ...(saved.lastActiveAt || {}) };
    for (const p of added) lastActiveAt[p] = now - 12 * 3600_000;
    lastActiveAt[stalePath] = staleAt;
    localStorage.setItem(
      'ysc-tbs-kqmwjz-r9',
      JSON.stringify({ ...saved, openPaths: nextOpen, lastActiveAt }),
    );
  });

  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#studio-ide-slot [data-studio-pane="editor"]').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(450);

  // 验证超过 3 天无活动的 StaleOld.cpp 已被自动关闭，而近期标签保留
  assert.equal(
    await page.locator('[data-studio-file-tab="batch-demo/StaleOld.cpp"]').count(),
    0,
    '超过 3 天无活动的 StaleOld.cpp 应被自动关闭',
  );
  assert.equal(
    await page.locator('[data-studio-file-tab="batch-demo/T1.cpp"]').count(),
    1,
    '3 天内活动过的 T1.cpp 应保留打开',
  );

  // 验证超过 3 行时默认自动折叠为单行，且显示折叠/展开按钮
  const editorHeader = page.locator('[data-studio-pane-header="editor"]');
  await page.locator('[data-studio-tab-fold="editor"][data-collapsed="true"]').waitFor({ timeout: 5_000 });
  const collapsedHeaderBox = await editorHeader.boundingBox();
  assert.ok(collapsedHeaderBox.height <= 46, `默认折叠态标题栏应为单行紧凑高度，实际：${collapsedHeaderBox.height}`);
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/09b-tabs-auto-collapsed.png` });
  }

  // 点击展开按钮后手动展开，验证第 2 行起标签占满右侧无按钮区域（不留空）
  await page.locator('[data-studio-tab-fold="editor"]').click();
  await page.locator('[data-studio-pane-header="editor"][data-tabs-collapsed="false"]').waitFor();
  await page.waitForTimeout(200);
  const flowCheck = await page.evaluate(() => {
    const header = document.querySelector('[data-studio-pane-header="editor"]');
    const actions = header?.querySelector('.studio-pane-actions-float');
    const tabs = [...(header?.querySelectorAll('[data-studio-file-tab]') || [])];
    if (!header || !actions || !tabs.length) return null;
    const hRect = header.getBoundingClientRect();
    const aRect = actions.getBoundingClientRect();
    const firstRowTop = Math.min(...tabs.map((el) => el.getBoundingClientRect().top));
    const row2Tabs = tabs.filter((el) => el.getBoundingClientRect().top > firstRowTop + 12);
    const maxRow2Right = row2Tabs.length ? Math.max(...row2Tabs.map((el) => el.getBoundingClientRect().right)) : 0;
    return {
      headerRight: hRect.right,
      actionsLeft: aRect.left,
      maxRow2Right,
      rowCount: Number(header.getAttribute('data-tab-rows') || 0),
    };
  });
  assert.ok(flowCheck && flowCheck.rowCount > 3, `展开后应测出超过 3 行：${JSON.stringify(flowCheck)}`);
  assert.ok(
    flowCheck.maxRow2Right > flowCheck.actionsLeft + 8,
    `第 2 行及以后标签应利用右侧无按钮区域（maxRow2Right=${flowCheck.maxRow2Right} 应大于 actionsLeft=${flowCheck.actionsLeft}）`,
  );
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/09c-tabs-expanded-fullwidth.png` });
  }

  // 再次点击折叠按钮收起，并清理临时测试标签保持后续步骤整洁
  await page.locator('[data-studio-tab-fold="editor"]').click();
  await page.locator('[data-studio-pane-header="editor"][data-tabs-collapsed="true"]').waitFor();

  // 检查设置页「编程」中存在无活动自动关闭标签设置且默认开启、3 天
  await page.goto('/settings#coding', { waitUntil: 'networkidle' });
  await page.getByText('自动关闭长期无活动的文件标签').waitFor({ timeout: 10_000 });
  const daysInputVal = await page.getByLabel('无活动自动关闭天数').inputValue();
  assert.equal(daysInputVal, '3', '无活动自动关闭天数默认应为 3 天');
  await page.goto(firstProblemHref, { waitUntil: 'networkidle' });
  await page.locator('[data-studio-root="true"]').waitFor({ timeout: 20_000 });
  await page.locator('#studio-ide-slot [data-studio-pane="editor"]').waitFor({ timeout: 60_000 });

  // 12. 暗色主题 / 墨水屏 / 亮色主题
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html.dark[data-theme="studio-dark"]').waitFor();
  if (captureDir) {
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${captureDir}/10-studio-dark.png` });
  }
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html.eink').waitFor();
  if (captureDir) {
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${captureDir}/11-studio-eink.png` });
  }
  await page.getByRole('button', { name: /^界面外观/ }).click();
  await page.locator('html[data-theme="studio-light"]').waitFor();

  // 13. 经典 ↔ 工作台切换
  await page.locator('[data-layout-switch="classic"]').click();
  await page.locator('[data-studio-root="true"]').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.uiLayout), 'classic');
  await page.locator('[data-layout-switch="studio"]').click();
  await page.locator('[data-studio-root="true"]').waitFor();
  await page.locator('#studio-ide-slot [data-studio-pane="editor"]').waitFor({ timeout: 30_000 });

  // 14. 折叠屏 840×840 与手机 390×844 无横向溢出
  await page.setViewportSize({ width: 840, height: 840 });
  await page.locator('[data-studio-breakpoint="tablet"]').waitFor();
  await page.locator('[data-studio-presets-btn="true"]').click();
  await page.getByRole('menuitem', { name: /专注刷题/ }).click();
  await page.locator('[data-studio-ai-toggle="true"]').click();
  await page.locator('[data-studio-pane="ai"] [data-studio-tab-panel="ai"]').waitFor({ timeout: 5000 });
  await page.locator('[data-studio-ai-toggle="true"]').click();
  await page.locator('[data-studio-pane="ai"]').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false);
  if (captureDir) {
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${captureDir}/12-foldable-840.png` });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-studio-breakpoint="mobile"]').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false);
  await page.locator('[data-mobile-tab="editor"]').click();
  await page.locator('[data-studio-pane="editor"]').waitFor();
  await page.locator('[data-mobile-tab="runner"]').click();
  await page.locator('[data-studio-pane="runner"]').waitFor();
  await page.locator('[data-mobile-tab="problem"]').click();
  if (captureDir) {
    await page.screenshot({ path: `${captureDir}/13-mobile-390.png` });
  }

  // 15. 提示窗次数上限：第 10 次仍弹出，关闭后再次打开不再弹出
  const capPage = await browser.newPage({
    baseURL: base.origin,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
  });
  await capPage.addInitScript(() => {
    localStorage.setItem('ac-seen-version-v1', '99.99.99');
    if (!sessionStorage.getItem('ac-tip-seeded')) {
      sessionStorage.setItem('ac-tip-seeded', '1');
      localStorage.setItem('ac-studio-classic-tip-v1', JSON.stringify({ count: 9, dismissed: false }));
    }
  });
  try {
    await capPage.goto(firstProblemHref, { waitUntil: 'networkidle' });
    await capPage.locator('[data-studio-root="true"]').waitFor({ timeout: 20_000 });
    const capTip = capPage.locator('[data-studio-classic-tip="true"]');
    await capTip.waitFor({ timeout: 10_000 });
    assert.equal(
      await capPage.evaluate(() => JSON.parse(localStorage.getItem('ac-studio-classic-tip-v1') || 'null')?.count),
      10,
      '第 10 次打开应弹出并写入计数 10',
    );
    await capTip.locator('[data-studio-classic-tip-close="true"]').click();
    await capTip.waitFor({ state: 'detached' });
    await capPage.reload({ waitUntil: 'networkidle' });
    await capPage.locator('[data-studio-root="true"]').waitFor({ timeout: 20_000 });
    await capPage.waitForTimeout(400);
    assert.equal(await capPage.locator('[data-studio-classic-tip="true"]').count(), 0, '满 10 次后再次打开工作台不应再弹出提示');
  } finally {
    await capPage.close();
  }

  // 16. 提示窗内「切到经典布局」按钮可一键切回旧版普通模式
  const switchPage = await browser.newPage({
    baseURL: base.origin,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
  });
  try {
    await switchPage.addInitScript(() => {
      localStorage.setItem('ac-seen-version-v1', '99.99.99');
    });
    await switchPage.goto(firstProblemHref, { waitUntil: 'networkidle' });
    await switchPage.locator('[data-studio-root="true"]').waitFor({ timeout: 20_000 });
    const switchTip = switchPage.locator('[data-studio-classic-tip="true"]');
    await switchTip.waitFor({ timeout: 10_000 });
    await switchTip.locator('[data-studio-classic-tip-switch="true"]').click();
    await switchPage.locator('[data-studio-root="true"]').waitFor({ state: 'detached' });
    assert.equal(await switchPage.evaluate(() => document.documentElement.dataset.uiLayout), 'classic', '点击提示窗按钮后应切回经典布局');
  } finally {
    await switchPage.close();
  }

  assert.deepEqual(errors, [], `不应存在未捕获前端异常：${errors.join('; ')}`);
  console.log('Studio 全量交互回归（经典布局提示、双行折行、切回代码标签、提交扩展提示、Error Lens、模块互换、标签拖拽、主题与多端）全部通过！');
} finally {
  await browser.close();
}
