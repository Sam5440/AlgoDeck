import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { GUIDE_ARTICLES, GUIDE_LEVELS, getGuideArticle, getGuideLevel } from '../lib/guide-docs.js';
import {
  GUIDE_PROGRESS_KEY,
  guideProgressCount,
  readGuideProgress,
  toggleGuideRead,
  writeGuideProgress,
} from '../lib/guide-progress.mjs';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map);
    },
  };
}

test('使用教程数据：级别与文章结构完整且顺序连续', () => {
  const levelIds = GUIDE_LEVELS.map((level) => level.id);
  assert.equal(new Set(levelIds).size, levelIds.length, '教程级别 id 不得重复');
  assert.ok(GUIDE_LEVELS.length >= 4);

  const slugs = GUIDE_ARTICLES.map((article) => article.slug);
  assert.equal(new Set(slugs).size, slugs.length, '教程 slug 不得重复');
  assert.equal(GUIDE_ARTICLES.length, 15);
  assert.deepEqual(
    GUIDE_ARTICLES.map((article) => article.order),
    GUIDE_ARTICLES.map((_, index) => index + 1),
    '文章 order 应按顺序连续编号',
  );

  for (const article of GUIDE_ARTICLES) {
    assert.ok(levelIds.includes(article.level), `${article.slug} 的级别应存在`);
    assert.ok(article.title && article.summary && article.readTime && article.updatedAt);
    assert.ok(article.sections.length >= 1, `${article.slug} 至少包含一节`);
    assert.ok(Array.isArray(article.keywords) && article.keywords.length >= 3, `${article.slug} 应有搜索关键词`);
    for (const section of article.sections) {
      assert.ok(section.heading, `${article.slug} 的小节需要标题`);
      assert.ok(
        (section.paragraphs?.length || 0) + (section.bullets?.length || 0) > 0 || section.image,
        `${article.slug} 的「${section.heading}」应有正文或截图`,
      );
    }
  }
  assert.equal(getGuideArticle('studio-workbench')?.slug, 'studio-workbench');
  assert.equal(getGuideArticle('not-exist'), null);
  assert.equal(getGuideLevel('core')?.id, 'core');
});

test('使用教程数据：所有配图都存在于 public 且同步写入 docs/GUIDE.md', () => {
  const guideMd = fs.readFileSync(path.resolve('docs/GUIDE.md'), 'utf8');
  const imagePaths = new Set();
  for (const article of GUIDE_ARTICLES) {
    assert.ok(guideMd.includes(article.title), `docs/GUIDE.md 应包含文章标题：${article.title}`);
    for (const section of article.sections) {
      if (!section.image) continue;
      const { src, alt } = section.image;
      assert.ok(src.startsWith('/images/guide/'), `配图路径应位于 /images/guide/：${src}`);
      const publicFile = path.resolve('public', src.slice(1));
      assert.ok(fs.existsSync(publicFile), `public 配图不存在：${src}`);
      assert.ok(alt && alt.trim().length > 0, `配图需要 alt：${src}`);
      imagePaths.add(src);
      assert.ok(
        guideMd.includes(`./images/guide/${path.basename(src)}`),
        `docs/GUIDE.md 应引用配图：${src}`,
      );
    }
  }
  assert.ok(imagePaths.size >= 30, '全套教程应覆盖全部核心截图');
  for (const name of ['29-studio-workbench.png', '30-studio-classic.png', '31-studio-error-lens.png', '33-studio-drag-swap.png', '34-studio-mobile.png']) {
    assert.ok(imagePaths.has(`/images/guide/${name}`), `应引用新工作台截图：${name}`);
    const docsFile = path.resolve('docs/images/guide', name);
    assert.ok(fs.existsSync(docsFile), `docs 截图不存在：${name}`);
  }
});

test('教程阅读进度：按 slug 读写、切换与容错', () => {
  const storage = memoryStorage();
  assert.deepEqual(readGuideProgress(storage), {});
  assert.equal(guideProgressCount(readGuideProgress(storage), ['quick-start']), 0);

  const first = toggleGuideRead('quick-start', storage);
  assert.equal(first.read, true);
  assert.equal(guideProgressCount(first.progress, ['quick-start', 'studio-workbench']), 1);
  assert.ok(storage.getItem(GUIDE_PROGRESS_KEY)?.includes('quick-start'));

  const second = toggleGuideRead('quick-start', storage);
  assert.equal(second.read, false);
  assert.equal(readGuideProgress(storage)['quick-start'], undefined);

  storage.setItem(GUIDE_PROGRESS_KEY, '{broken json');
  assert.deepEqual(readGuideProgress(storage), {});

  storage.setItem(GUIDE_PROGRESS_KEY, JSON.stringify({ ok: 123, 'bad slug': '2026-12-29T00:00:00Z', good: '2026-12-29T00:00:00Z' }));
  assert.deepEqual(Object.keys(readGuideProgress(storage)), ['good']);

  assert.equal(writeGuideProgress({ a: '2026-12-29' }, null), false);
  assert.deepEqual(readGuideProgress(null), {});
  assert.equal(toggleGuideRead('', storage).read, false);
});
