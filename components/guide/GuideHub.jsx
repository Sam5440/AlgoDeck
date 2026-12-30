'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  PlayCircle,
  Search,
  Sparkles,
  X,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { GUIDE_ARTICLES, GUIDE_LEVELS } from '@/lib/guide-docs';
import { guideProgressCount, readGuideProgress } from '@/lib/guide-progress.mjs';
import {
  articleImage,
  LEVEL_ACCENTS,
  LEVEL_ICONS,
  formatGuideDate,
} from './guide-meta';

function matchesQuery(article, q) {
  if (!q) return true;
  const haystack = [
    article.title,
    article.summary,
    article.readTime,
    ...(article.keywords || []),
    ...article.sections.flatMap((section) => [
      section.heading,
      ...(section.paragraphs || []),
      ...(section.bullets || []),
      section.image?.alt || '',
      section.image?.caption || '',
    ]),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

function highlightText(text, query) {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts = [];
  let cursor = 0;
  let index = lower.indexOf(needle);
  while (index !== -1) {
    if (index > cursor) parts.push(text.slice(cursor, index));
    parts.push(
      <mark key={`${index}-${cursor}`} className="bg-primary/15 text-primary rounded-[4px] px-0.5">
        {text.slice(index, index + q.length)}
      </mark>,
    );
    cursor = index + q.length;
    index = lower.indexOf(needle, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export default function GuideHub() {
  const [query, setQuery] = useState('');
  const [activeLevel, setActiveLevel] = useState('all');
  const [progress, setProgress] = useState({});
  const [ready, setReady] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    const sync = () => {
      setProgress(readGuideProgress());
      setReady(true);
    };
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === 'Escape' && document.activeElement === searchRef.current) {
        if (query) setQuery('');
        else searchRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GUIDE_ARTICLES.filter((article) => {
      if (activeLevel !== 'all' && article.level !== activeLevel) return false;
      return matchesQuery(article, q);
    });
  }, [query, activeLevel]);

  const grouped = useMemo(
    () =>
      GUIDE_LEVELS.map((level) => ({
        ...level,
        articles: filtered
          .filter((article) => article.level === level.id)
          .sort((a, b) => a.order - b.order),
      })).filter((group) => group.articles.length > 0),
    [filtered],
  );

  const total = GUIDE_ARTICLES.length;
  const allSlugs = useMemo(() => GUIDE_ARTICLES.map((article) => article.slug), []);
  const readCount = guideProgressCount(progress, allSlugs);
  const readPercent = total ? Math.round((readCount / total) * 100) : 0;
  const latestUpdate = useMemo(
    () => GUIDE_ARTICLES.map((article) => article.updatedAt).sort().at(-1) || '',
    [],
  );
  const totalImages = useMemo(
    () => GUIDE_ARTICLES.reduce((sum, article) => sum + article.sections.filter((s) => s.image).length, 0),
    [],
  );

  const hasFilter = query.trim().length > 0 || activeLevel !== 'all';
  const resetFilters = () => {
    setQuery('');
    setActiveLevel('all');
    searchRef.current?.focus();
  };

  return (
    <div data-guide-hub="true" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      {/* 顶部 Hero：视觉上与 Studio Nova 工作台统一，12px 外圆角 + 6px 内缩容器 */}
      <section className="bg-card text-card-foreground relative overflow-hidden rounded-[12px] border p-5 sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-90"
          style={{
            backgroundImage:
              'radial-gradient(600px circle at 92% 8%, color-mix(in srgb, var(--primary) 16%, transparent), transparent 62%), radial-gradient(520px circle at 4% 100%, color-mix(in srgb, var(--primary) 9%, transparent), transparent 60%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(to right, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            maskImage: 'linear-gradient(120deg, transparent, black 42%, transparent)',
          }}
        />

        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="border-primary/30 bg-primary/10 text-primary inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold">
                <BookOpen className="size-3.5" />
                使用教程 · Studio Nova 版
              </span>
              <span className="text-muted-foreground inline-flex items-center gap-1 rounded-full border px-2.5 py-1">
                <Sparkles className="size-3" />
                适配默认工作台布局
              </span>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
                AlgoDeck 使用教程
              </h1>
              <p className="text-muted-foreground max-w-2xl text-sm leading-6">
                从 3 分钟找题、双语读题到 Studio 多面板工作台、Error Lens、独立 IDE、AI 双标签助手、
                模拟赛与 PWA 离线，按四个学习阶段系统掌握全站功能。每一篇都配有真实界面截图与可照着操作的分步说明。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="lg" className="rounded-[8px]">
                <Link href="/guide/quick-start" prefetch={false} data-guide-primary-cta="true">
                  <PlayCircle className="size-4" />
                  从 3 分钟快速上手开始
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-[8px]">
                <Link href="/guide/studio-workbench" prefetch={false}>
                  <BookCheck className="size-4" />
                  直达工作台全解
                </Link>
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-[6px] pt-1 sm:grid-cols-4">
              {[
                { icon: BookOpen, label: '图文指南', value: `${total} 篇` },
                { icon: GraduationCap, label: '学习阶段', value: `${GUIDE_LEVELS.length} 级` },
                { icon: ImageIcon, label: '真实截图', value: `${totalImages} 张` },
                { icon: FileText, label: '最近更新', value: formatGuideDate(latestUpdate) },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="bg-background/70 rounded-[8px] border px-3 py-2 backdrop-blur-sm"
                  >
                    <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
                      <Icon className="size-3.5" />
                      <span>{item.label}</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold tabular-nums">{item.value}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 右侧学习路线卡 */}
          <aside className="bg-background/75 relative flex flex-col justify-between gap-4 rounded-[12px] border p-4 backdrop-blur-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  你的学习路线
                </div>
                <div className="mt-1 text-sm font-semibold">
                  {ready && readCount > 0 ? `已读 ${readCount} / ${total} 篇` : '从零开始，循序渐进'}
                </div>
              </div>
              <span className="bg-primary/10 text-primary rounded-[6px] px-2 py-1 text-xs font-bold tabular-nums">
                {readPercent}%
              </span>
            </div>

            <div className="bg-muted h-1.5 overflow-hidden rounded-full">
              <div
                className="bg-primary h-full rounded-full transition-[width] duration-300"
                style={{ width: `${readPercent}%` }}
              />
            </div>

            <ol className="space-y-1.5">
              {GUIDE_LEVELS.map((level, index) => {
                const articles = GUIDE_ARTICLES.filter((article) => article.level === level.id);
                const read = guideProgressCount(progress, articles.map((article) => article.slug));
                const Icon = LEVEL_ICONS[level.id] || BookOpen;
                const accent = LEVEL_ACCENTS[level.id] || LEVEL_ACCENTS.core;
                const active = activeLevel === level.id;
                return (
                  <li key={level.id}>
                    <button
                      type="button"
                      onClick={() => setActiveLevel(active ? 'all' : level.id)}
                      className={`flex w-full items-center gap-2.5 rounded-[8px] border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-primary/45 bg-primary/10'
                          : 'border-transparent hover:bg-accent/70'
                      }`}
                    >
                      <span className={`grid size-7 shrink-0 place-items-center rounded-[6px] border ${accent.icon}`}>
                        <Icon className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">
                          Level {index + 1} · {level.shortLabel}
                        </span>
                        <span className="text-muted-foreground block text-[11px]">
                          {read}/{articles.length} 篇已读 · {articles.length} 篇指南
                        </span>
                      </span>
                      <CheckCircle2
                        className={`size-3.5 shrink-0 ${
                          read > 0 && read === articles.length ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground/50'
                        }`}
                      />
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>
        </div>
      </section>

      {/* 搜索 + 级别筛选条 */}
      <section
        aria-label="教程筛选"
        className="bg-background/88 border-border sticky top-[52px] z-20 -mx-4 mt-5 border-y px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6"
      >
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="按学习阶段筛选">
            <button
              type="button"
              role="tab"
              aria-selected={activeLevel === 'all'}
              data-guide-level-filter="all"
              onClick={() => setActiveLevel('all')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs font-medium transition-colors ${
                activeLevel === 'all'
                  ? 'border-primary/50 bg-primary/12 text-primary'
                  : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <BookOpen className="size-3.5" />
              全部
              <span className="opacity-65 tabular-nums">{total}</span>
            </button>
            {GUIDE_LEVELS.map((level) => {
              const Icon = LEVEL_ICONS[level.id] || BookOpen;
              const count = GUIDE_ARTICLES.filter((article) => article.level === level.id).length;
              const active = activeLevel === level.id;
              return (
                <button
                  key={level.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-guide-level-filter={level.id}
                  onClick={() => setActiveLevel(level.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-primary/50 bg-primary/12 text-primary'
                      : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {level.shortLabel}
                  <span className="opacity-65 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label className="relative block w-full sm:w-72 xl:w-80">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                data-guide-search="true"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索教程：Error Lens / 拖拽 / 模拟赛…"
                aria-label="搜索教程内容"
                className="bg-card focus:ring-ring/40 border-input h-9 w-full rounded-[8px] border pr-14 pl-8 text-xs shadow-xs outline-none focus:ring-2"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清除搜索"
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-8 -translate-y-1/2 rounded-[4px] p-1"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
              <kbd className="text-muted-foreground bg-muted pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]">
                /
              </kbd>
            </label>
            {hasFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] px-2 text-xs transition-colors"
              >
                <X className="size-3.5" />
                重置
              </button>
            )}
          </div>
        </div>
        <div className="text-muted-foreground mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span data-guide-result-count="true">
            {hasFilter
              ? `筛选到 ${filtered.length} 篇指南${query.trim() ? `，关键词「${query.trim()}」` : ''}`
              : `共 ${total} 篇分级指南 · 按 / 立即搜索`}
          </span>
          {activeLevel !== 'all' ? (
            <span>
              当前阶段：
              {GUIDE_LEVELS.find((level) => level.id === activeLevel)?.label}
            </span>
          ) : (
            <span>建议按 Level 1 → Level 4 顺序阅读，每篇约 3–6 分钟</span>
          )}
        </div>
      </section>

      {/* 教程列表 */}
      {grouped.length === 0 ? (
        <div
          data-guide-empty="true"
          className="bg-card mt-6 rounded-[12px] border border-dashed p-10 text-center"
        >
          <div className="bg-muted text-muted-foreground mx-auto grid size-12 place-items-center rounded-full">
            <Search className="size-5" />
          </div>
          <h2 className="mt-3 text-sm font-semibold">没有找到匹配的教程</h2>
          <p className="text-muted-foreground mt-1.5 text-xs leading-6">
            试试更短的关键词（如「编译」「主题」「扩展」），或清除当前级别筛选。
          </p>
          <Button type="button" variant="outline" size="sm" className="mt-4" onClick={resetFilters}>
            <X className="size-3.5" />
            清除全部筛选条件
          </Button>
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {grouped.map((group, groupIndex) => {
            const Icon = LEVEL_ICONS[group.id] || BookOpen;
            const accent = LEVEL_ACCENTS[group.id] || LEVEL_ACCENTS.core;
            const levelArticles = GUIDE_ARTICLES.filter((article) => article.level === group.id);
            const read = guideProgressCount(progress, levelArticles.map((article) => article.slug));
            return (
              <section
                key={group.id}
                data-guide-level-section={group.id}
                aria-labelledby={`guide-level-${group.id}`}
                className="space-y-4"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={`grid size-10 shrink-0 place-items-center rounded-[12px] border ${accent.icon}`}>
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground font-mono text-[11px] font-semibold">
                          LEVEL {groupIndex + 1}
                        </span>
                        <h2 id={`guide-level-${group.id}`} className="text-lg font-semibold tracking-tight">
                          {group.label.replace(/^Level \d+ · /, '')}
                        </h2>
                        <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[11px]">
                          {group.articles.length} 篇
                        </span>
                        {ready && read > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            <Check className="size-3" />
                            已读 {read}/{levelArticles.length}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-muted-foreground mt-1 max-w-3xl text-xs leading-5">
                        {group.description}
                      </p>
                    </div>
                  </div>
                  {levelArticles.length > 0 ? (
                    <div className="hidden w-36 shrink-0 sm:block">
                      <div className="bg-muted h-1 overflow-hidden rounded-full">
                        <div
                          className={`h-full rounded-full ${accent.bar}`}
                          style={{ width: `${Math.round((read / levelArticles.length) * 100)}%` }}
                        />
                      </div>
                      <div className="text-muted-foreground mt-1 text-right text-[10px] tabular-nums">
                        完成度 {Math.round((read / levelArticles.length) * 100)}%
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.articles.map((article) => {
                    const preview = articleImage(article);
                    const isRead = Boolean(progress[article.slug]);
                    const headings = article.sections.slice(0, 3).map((section) => section.heading);
                    return (
                      <Link
                        key={article.slug}
                        href={`/guide/${article.slug}`}
                        prefetch={false}
                        data-guide-card={article.slug}
                        data-read={isRead ? 'true' : undefined}
                        className="bg-card text-card-foreground group hover:border-primary/45 flex flex-col overflow-hidden rounded-[12px] border transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <div className="bg-muted/40 relative aspect-[16/9] w-full overflow-hidden border-b">
                          {preview ? (
                            <img
                              src={preview.src}
                              alt={preview.alt}
                              loading="lazy"
                              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.025]"
                            />
                          ) : (
                            <div className="text-muted-foreground grid h-full place-items-center">
                              <BookOpen className="size-6" />
                            </div>
                          )}
                          <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-2.5">
                            <span className="bg-background/90 text-foreground inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                              {group.badge} · 第 {article.order} 篇
                            </span>
                            {isRead ? (
                              <span className="inline-flex items-center gap-1 rounded-[6px] border border-emerald-500/30 bg-emerald-500/90 px-2 py-0.5 text-[11px] font-semibold text-white shadow-xs">
                                <Check className="size-3" />
                                已读
                              </span>
                            ) : (
                              <span className="bg-background/85 text-muted-foreground inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 text-[11px] backdrop-blur-sm">
                                <Clock className="size-3" />
                                {article.readTime}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col gap-3 p-4">
                          <div className="space-y-1.5">
                            <h3 className="group-hover:text-primary text-[15px] leading-snug font-semibold transition-colors">
                              {highlightText(article.title, query)}
                            </h3>
                            <p className="text-muted-foreground line-clamp-2 text-xs leading-5">
                              {highlightText(article.summary, query)}
                            </p>
                          </div>

                          <ul className="space-y-1">
                            {headings.map((heading) => (
                              <li
                                key={heading}
                                className="text-muted-foreground flex items-start gap-1.5 text-[11px] leading-5"
                              >
                                <ChevronRight className="text-primary/70 mt-1 size-3 shrink-0" />
                                <span className="line-clamp-1">{highlightText(heading, query)}</span>
                              </li>
                            ))}
                          </ul>

                          <div className="text-muted-foreground mt-auto flex items-center justify-between gap-2 border-t pt-3 text-[11px]">
                            <span className="inline-flex items-center gap-2">
                              <span className="inline-flex items-center gap-1">
                                <FileText className="size-3" />
                                {article.sections.length} 节
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <ImageIcon className="size-3" />
                                {article.sections.filter((section) => section.image).length} 图
                              </span>
                              <span className="hidden sm:inline">更新 {formatGuideDate(article.updatedAt)}</span>
                            </span>
                            <span className="text-primary inline-flex shrink-0 items-center gap-1 font-medium">
                              阅读
                              <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
                            </span>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
