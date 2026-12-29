'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Home,
  Image as ImageIcon,
  Maximize2,
  Menu,
  Sparkles,
  X,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { GUIDE_ARTICLES, GUIDE_LEVELS, getGuideLevel } from '@/lib/guide-docs';
import {
  guideProgressCount,
  readGuideProgress,
  toggleGuideRead,
} from '@/lib/guide-progress.mjs';
import { toast } from '@/lib/toast';
import {
  formatGuideDate,
  guideSectionId,
  articleImages,
  LEVEL_ACCENTS,
  LEVEL_ICONS,
} from './guide-meta';

function RichText({ text }) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${key++}`} className="text-foreground font-semibold">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${key++}`}
          className="bg-muted text-foreground rounded-[4px] px-1 py-0.5 font-mono text-[0.86em]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function GuideNavTree({ articleSlug, progress, onNavigate, compact = false }) {
  const [openLevels, setOpenLevels] = useState(() => new Set(GUIDE_LEVELS.map((level) => level.id)));

  const toggleLevel = (levelId) => {
    setOpenLevels((prev) => {
      const next = new Set(prev);
      if (next.has(levelId)) next.delete(levelId);
      else next.add(levelId);
      return next;
    });
  };

  return (
    <nav aria-label="教程章节目录" className="space-y-3">
      {GUIDE_LEVELS.map((level) => {
        const items = GUIDE_ARTICLES.filter((article) => article.level === level.id).sort(
          (a, b) => a.order - b.order,
        );
        const Icon = LEVEL_ICONS[level.id] || BookOpen;
        const accent = LEVEL_ACCENTS[level.id] || LEVEL_ACCENTS.core;
        const expanded = openLevels.has(level.id);
        const read = guideProgressCount(progress, items.map((item) => item.slug));
        return (
          <div key={level.id} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleLevel(level.id)}
              aria-expanded={expanded}
              className="text-muted-foreground hover:bg-accent/70 flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[11px] font-semibold transition-colors"
            >
              <span className={`grid size-5 shrink-0 place-items-center rounded-[4px] border ${accent.icon}`}>
                <Icon className="size-3" />
              </span>
              <span className="min-w-0 flex-1 truncate">{level.shortLabel}</span>
              <span className="tabular-nums opacity-70">
                {read}/{items.length}
              </span>
              <ChevronRight
                className={`size-3 transition-transform ${expanded ? 'rotate-90' : ''}`}
              />
            </button>
            {expanded ? (
              <ul className={`space-y-0.5 ${compact ? '' : 'ml-2 border-l pl-1.5'}`}>
                {items.map((item) => {
                  const active = item.slug === articleSlug;
                  const isRead = Boolean(progress[item.slug]);
                  return (
                    <li key={item.slug}>
                      <Link
                        href={`/guide/${item.slug}`}
                        prefetch={false}
                        onClick={onNavigate}
                        aria-current={active ? 'page' : undefined}
                        data-guide-nav-item={item.slug}
                        className={`group flex items-start gap-1.5 rounded-[6px] px-2 py-1.5 text-[12px] leading-snug transition-colors ${
                          active
                            ? 'bg-primary/12 text-primary font-semibold'
                            : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                        }`}
                      >
                        <span
                          className={`mt-[3px] grid size-3.5 shrink-0 place-items-center rounded-full border text-[8px] font-bold tabular-nums ${
                            active
                              ? 'border-primary/50 bg-primary/15 text-primary'
                              : isRead
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'border-border text-muted-foreground'
                          }`}
                        >
                          {isRead ? <Check className="size-2.5" /> : item.order}
                        </span>
                        <span className="min-w-0 flex-1 line-clamp-2">{item.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}

export default function GuideReader({ article, prev, next }) {
  const [progress, setProgress] = useState({});
  const [activeSection, setActiveSection] = useState(0);
  const [readingPercent, setReadingPercent] = useState(0);
  const [lightbox, setLightbox] = useState(null);
  const [navOpen, setNavOpen] = useState(false);
  const articleRef = useRef(null);

  const level = getGuideLevel(article.level);
  const accent = LEVEL_ACCENTS[article.level] || LEVEL_ACCENTS.core;
  const LevelIcon = LEVEL_ICONS[article.level] || BookOpen;
  const images = useMemo(() => articleImages(article), [article]);
  const sectionIds = useMemo(
    () => article.sections.map((_, index) => guideSectionId(article, index)),
    [article],
  );
  const isRead = Boolean(progress[article.slug]);
  const allSlugs = useMemo(() => GUIDE_ARTICLES.map((item) => item.slug), []);
  const readCount = guideProgressCount(progress, allSlugs);

  useEffect(() => {
    setProgress(readGuideProgress());
  }, []);

  useEffect(() => {
    setActiveSection(0);
    setReadingPercent(0);
    setNavOpen(false);
    setLightbox(null);
  }, [article.slug]);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const doc = document.documentElement;
      const max = Math.max(doc.scrollHeight - window.innerHeight, 1);
      const percent = Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100)));
      setReadingPercent(percent);
      let current = 0;
      for (let index = 0; index < sectionIds.length; index += 1) {
        const el = document.getElementById(sectionIds[index]);
        if (el && el.getBoundingClientRect().top <= 150) current = index;
      }
      if (window.scrollY < 60 && sectionIds.length > 1) current = 0;
      setActiveSection(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [sectionIds]);

  useEffect(() => {
    if (!lightbox && !navOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setLightbox(null);
        setNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    if (lightbox) document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      if (lightbox) document.body.style.overflow = previousOverflow;
    };
  }, [lightbox, navOpen]);

  const handleToggleRead = () => {
    const result = toggleGuideRead(article.slug);
    setProgress(result.progress);
    if (result.read) toast.success('已标记本篇为已读');
    else toast.info('已取消本篇已读标记');
  };

  const jumpToSection = (index) => {
    const el = document.getElementById(sectionIds[index]);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveSection(index);
    setNavOpen(false);
  };

  return (
    <div data-guide-reader="true" data-guide-slug={article.slug} className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
      {/* 顶部阅读进度细条 */}
      <div className="pointer-events-none fixed inset-x-0 top-[52px] z-40 h-[2px] bg-transparent" aria-hidden="true">
        <div
          className="bg-primary h-full transition-[width] duration-150"
          style={{ width: `${readingPercent}%` }}
        />
      </div>

      {/* 面包屑与顶部操作 */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <nav aria-label="面包屑" className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-1.5">
          <Link href="/" className="hover:text-foreground inline-flex items-center gap-1 transition-colors">
            <Home className="size-3.5" />
            <span>首页</span>
          </Link>
          <span>/</span>
          <Link href="/guide" className="hover:text-foreground inline-flex items-center gap-1 transition-colors">
            <BookOpen className="size-3.5" />
            <span>使用教程</span>
          </Link>
          {level ? (
            <>
              <span>/</span>
              <span className="hidden sm:inline">{level.shortLabel}</span>
            </>
          ) : null}
          <span>/</span>
          <span className="text-foreground max-w-[200px] truncate font-medium sm:max-w-sm">
            {article.title}
          </span>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            data-guide-open-nav="true"
            className="text-muted-foreground hover:bg-accent hover:text-foreground bg-card inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs transition-colors lg:hidden"
          >
            <Menu className="size-3.5" />
            教程目录
          </button>
          <button
            type="button"
            onClick={handleToggleRead}
            data-guide-mark-read="true"
            data-read={isRead ? 'true' : 'false'}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs font-medium transition-colors ${
              isRead
                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            {isRead ? <CheckCircle2 className="size-3.5" /> : <Check className="size-3.5" />}
            {isRead ? '已读' : '标记已读'}
          </button>
          <Link
            href="/guide"
            prefetch={false}
            className="text-muted-foreground hover:bg-accent hover:text-foreground bg-card hidden h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs transition-colors sm:inline-flex"
          >
            <ArrowLeft className="size-3.5" />
            教程目录
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_196px]">
        {/* 左侧：分级教程目录（桌面常驻） */}
        <aside className="hidden lg:block">
          <div className="bg-card text-card-foreground sticky top-[68px] max-h-[calc(100dvh-84px)] space-y-4 overflow-y-auto rounded-[12px] border p-3">
            <div className="flex items-center justify-between gap-2 border-b pb-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <BookOpen className="text-primary size-3.5" />
                <span>分级教程目录</span>
              </div>
              <span className="text-muted-foreground text-[10px] tabular-nums">
                {readCount}/{GUIDE_ARTICLES.length}
              </span>
            </div>
            <GuideNavTree articleSlug={article.slug} progress={progress} />
          </div>
        </aside>

        {/* 中间：文章正文 */}
        <main className="min-w-0 space-y-5" ref={articleRef}>
          <header className="bg-card text-card-foreground relative overflow-hidden rounded-[12px] border p-5 sm:p-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  'radial-gradient(520px circle at 96% 0%, color-mix(in srgb, var(--primary) 14%, transparent), transparent 62%)',
              }}
            />
            <div className="relative space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${accent.icon}`}
                >
                  <LevelIcon className="size-3.5" />
                  {level?.label || article.level}
                </span>
                <span className="text-muted-foreground bg-muted/70 inline-flex items-center gap-1 rounded-full px-2.5 py-1">
                  <FileText className="size-3" />
                  第 {article.order} 篇 · 共 {article.sections.length} 节
                </span>
                <span className="text-muted-foreground bg-muted/70 inline-flex items-center gap-1 rounded-full px-2.5 py-1">
                  <Clock className="size-3" />
                  预计 {article.readTime}
                </span>
                <span className="text-muted-foreground bg-muted/70 inline-flex items-center gap-1 rounded-full px-2.5 py-1">
                  更新于 {formatGuideDate(article.updatedAt)}
                </span>
                {isRead ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="size-3" />
                    已读
                  </span>
                ) : null}
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl leading-tight font-bold tracking-tight sm:text-[28px]">
                  {article.title}
                </h1>
                <p className="text-muted-foreground max-w-3xl text-sm leading-6">{article.summary}</p>
              </div>

              {article.keywords?.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {article.keywords.map((keyword) => (
                    <span
                      key={keyword}
                      className="text-muted-foreground bg-background/70 rounded-[6px] border px-2 py-0.5 text-[11px]"
                    >
                      #{keyword}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                {article.routeHint ? (
                  <Button asChild size="sm" className="rounded-[8px]">
                    <Link href={article.routeHint.href} prefetch={false}>
                      <span>{article.routeHint.label}</span>
                      <ExternalLink className="size-3.5" />
                    </Link>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant={isRead ? 'secondary' : 'outline'}
                  className="rounded-[8px]"
                  onClick={handleToggleRead}
                >
                  {isRead ? <CheckCircle2 className="size-3.5" /> : <Check className="size-3.5" />}
                  {isRead ? '已完成本篇（点击取消）' : '学完标记为已读'}
                </Button>
                <span className="text-muted-foreground text-[11px]">
                  支持一边阅读教程、一边在对应页面实际操作
                </span>
              </div>
            </div>
          </header>

          {/* 窄屏本页目录 */}
          <details
            className="bg-card text-card-foreground group rounded-[12px] border xl:hidden"
            data-guide-mobile-toc="true"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-semibold marker:hidden">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="text-primary size-3.5" />
                本页目录 · {article.sections.length} 节
              </span>
              <ChevronRight className="text-muted-foreground size-3.5 transition-transform group-open:rotate-90" />
            </summary>
            <ol className="border-t p-2 sm:grid sm:grid-cols-2 sm:gap-1">
              {article.sections.map((section, index) => (
                <li key={section.heading}>
                  <a
                    href={`#${sectionIds[index]}`}
                    onClick={(event) => {
                      event.preventDefault();
                      jumpToSection(index);
                    }}
                    className={`flex items-start gap-2 rounded-[6px] px-2.5 py-2 text-xs leading-snug transition-colors ${
                      activeSection === index
                        ? 'bg-primary/12 text-primary font-medium'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    }`}
                  >
                    <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>{section.heading}</span>
                  </a>
                </li>
              ))}
            </ol>
          </details>

          <div className="space-y-4">
            {article.sections.map((section, index) => {
              const id = sectionIds[index];
              const imageIndex = images.findIndex((image) => image.src === section.image?.src);
              return (
                <section
                  key={id}
                  id={id}
                  data-guide-section={index}
                  className="scroll-mt-[72px] bg-card text-card-foreground space-y-4 rounded-[12px] border p-5 sm:p-6"
                >
                  <div className="flex items-start gap-3">
                    <span className="bg-primary/10 text-primary border-primary/20 mt-0.5 grid size-7 shrink-0 place-items-center rounded-[6px] border font-mono text-[11px] font-bold">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <h2 className="min-w-0 flex-1 text-base leading-snug font-semibold tracking-tight sm:text-lg">
                      {section.heading}
                    </h2>
                  </div>

                  {section.paragraphs?.map((paragraph, pIndex) => (
                    <p
                      key={pIndex}
                      className="text-muted-foreground text-[14px] leading-7"
                    >
                      <RichText text={paragraph} />
                    </p>
                  ))}

                  {section.bullets?.length > 0 ? (
                    <ul className="space-y-2.5">
                      {section.bullets.map((item, bIndex) => (
                        <li
                          key={bIndex}
                          className="text-muted-foreground flex items-start gap-2.5 text-[14px] leading-6"
                        >
                          <span className="bg-primary/70 mt-[9px] size-1.5 shrink-0 rounded-full" />
                          <span className="min-w-0 flex-1">
                            <RichText text={item} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {section.image ? (
                    <figure className="bg-background/60 overflow-hidden rounded-[12px] border">
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            ...section.image,
                            sectionHeading: section.heading,
                            index: imageIndex,
                          })
                        }
                        data-guide-image-open={section.image.src}
                        aria-label={`放大查看截图：${section.image.alt}`}
                        className="group relative block w-full cursor-zoom-in"
                      >
                        <img
                          src={section.image.src}
                          alt={section.image.alt}
                          loading="lazy"
                          className="block w-full object-contain"
                        />
                        <span className="bg-background/85 text-foreground absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-[6px] border px-2 py-1 text-[11px] opacity-0 shadow-xs backdrop-blur-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                          <Maximize2 className="size-3" />
                          点击放大
                        </span>
                      </button>
                      {section.image.caption ? (
                        <figcaption className="text-muted-foreground border-t px-4 py-2.5 text-center text-xs leading-5">
                          {section.image.caption}
                        </figcaption>
                      ) : null}
                    </figure>
                  ) : null}
                </section>
              );
            })}
          </div>

          {/* 学完打卡提示 */}
          <div
            className={`flex flex-col items-start justify-between gap-3 rounded-[12px] border p-4 sm:flex-row sm:items-center ${
              isRead
                ? 'border-emerald-500/35 bg-emerald-500/8'
                : 'bg-card text-card-foreground'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-[8px] border ${
                  isRead
                    ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'border-border bg-muted text-muted-foreground'
                }`}
              >
                <CheckCircle2 className="size-4" />
              </span>
              <div>
                <div className="text-sm font-semibold">
                  {isRead ? '本篇已读完' : '读完了？标记进度，继续下一篇'}
                </div>
                <div className="text-muted-foreground mt-0.5 text-xs leading-5">
                  {isRead
                    ? '你的阅读进度保存在本机浏览器，不会随设置导出。'
                    : '标记只保存在本机，可随时再次点击取消。'}
                </div>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant={isRead ? 'outline' : 'default'}
              className="shrink-0 rounded-[8px]"
              onClick={handleToggleRead}
              data-guide-mark-read-bottom="true"
            >
              {isRead ? '取消已读' : '标记本篇为已读'}
            </Button>
          </div>

          {/* 上一篇 / 下一篇 */}
          <footer className="grid gap-3 pt-1 sm:grid-cols-2">
            {prev ? (
              <Link
                href={`/guide/${prev.slug}`}
                prefetch={false}
                data-guide-prev={prev.slug}
                className="bg-card text-card-foreground hover:border-primary/45 group flex items-center gap-3 rounded-[12px] border p-4 transition-colors"
              >
                <ArrowLeft className="text-muted-foreground group-hover:text-primary size-4 shrink-0 transition-colors" />
                <div className="min-w-0">
                  <div className="text-muted-foreground text-[11px]">上一篇</div>
                  <div className="mt-0.5 truncate text-sm font-medium">{prev.title}</div>
                </div>
              </Link>
            ) : (
              <div className="hidden sm:block" />
            )}

            {next ? (
              <Link
                href={`/guide/${next.slug}`}
                prefetch={false}
                data-guide-next={next.slug}
                className="bg-card text-card-foreground hover:border-primary/45 group flex items-center justify-between gap-3 rounded-[12px] border p-4 text-right transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-muted-foreground text-[11px]">下一篇</div>
                  <div className="mt-0.5 truncate text-sm font-medium">{next.title}</div>
                </div>
                <ArrowRight className="text-muted-foreground group-hover:text-primary size-4 shrink-0 transition-colors" />
              </Link>
            ) : null}
          </footer>
        </main>

        {/* 右侧：本页目录与快捷操作（超宽桌面） */}
        <aside className="hidden xl:block">
          <div className="sticky top-[68px] space-y-3">
            <div className="bg-card text-card-foreground rounded-[12px] border p-3">
              <div className="text-muted-foreground mb-2 flex items-center gap-1.5 px-1 text-[11px] font-semibold">
                <FileText className="text-primary size-3.5" />
                本页目录
              </div>
              <ol className="max-h-[46dvh] space-y-0.5 overflow-y-auto pr-0.5">
                {article.sections.map((section, index) => {
                  const active = activeSection === index;
                  return (
                    <li key={section.heading}>
                      <a
                        href={`#${sectionIds[index]}`}
                        data-guide-toc-item={index}
                        onClick={(event) => {
                          event.preventDefault();
                          jumpToSection(index);
                        }}
                        className={`flex items-start gap-1.5 rounded-[6px] px-2 py-1.5 text-[11px] leading-snug transition-colors ${
                          active
                            ? 'bg-primary/12 text-primary font-semibold'
                            : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                        }`}
                      >
                        <span className="mt-px font-mono text-[10px] tabular-nums opacity-70">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 flex-1">{section.heading}</span>
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="bg-card text-card-foreground space-y-3 rounded-[12px] border p-3">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-muted-foreground font-semibold">阅读进度</span>
                <span className="text-primary font-bold tabular-nums">{readingPercent}%</span>
              </div>
              <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full rounded-full transition-[width] duration-150"
                  style={{ width: `${readingPercent}%` }}
                />
              </div>
              <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="size-3" />
                  本篇 {images.length} 张截图
                </span>
                <span>{article.sections.length} 节</span>
              </div>
              <div className="space-y-1.5 border-t pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant={isRead ? 'secondary' : 'outline'}
                  className="w-full justify-start rounded-[8px] text-xs"
                  onClick={handleToggleRead}
                >
                  {isRead ? <CheckCircle2 className="size-3.5" /> : <Check className="size-3.5" />}
                  {isRead ? '取消已读标记' : '标记本篇已读'}
                </Button>
                {article.routeHint ? (
                  <Button asChild size="sm" variant="outline" className="w-full justify-start rounded-[8px] text-xs">
                    <Link href={article.routeHint.href} prefetch={false}>
                      <Sparkles className="size-3.5" />
                      {article.routeHint.label}
                    </Link>
                  </Button>
                ) : null}
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="text-muted-foreground hover:bg-accent hover:text-foreground flex w-full items-center gap-1.5 rounded-[8px] px-2.5 py-2 text-xs transition-colors"
                >
                  <ArrowUp className="size-3.5" />
                  回到文章顶部
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* 移动端教程目录抽屉 */}
      {navOpen ? (
        <div
          className="fixed inset-0 z-[110] bg-black/35 backdrop-blur-[1px] lg:hidden"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setNavOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="教程章节目录"
            data-guide-nav-drawer="true"
            className="bg-card border-border fixed inset-y-0 left-0 flex w-[min(340px,88vw)] flex-col border-r shadow-2xl"
          >
            <header className="border-border flex h-12 shrink-0 items-center justify-between border-b px-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <BookOpen className="text-primary size-4" />
                <span>使用教程目录</span>
              </div>
              <button
                type="button"
                onClick={() => setNavOpen(false)}
                aria-label="关闭教程目录"
                className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-8 place-items-center rounded-[6px]"
              >
                <X className="size-4" />
              </button>
            </header>
            <div className="text-muted-foreground flex items-center justify-between border-b px-3 py-2 text-[11px]">
              <span>共 {GUIDE_ARTICLES.length} 篇指南</span>
              <span>已读 {readCount} 篇</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <GuideNavTree
                articleSlug={article.slug}
                progress={progress}
                compact
                onNavigate={() => setNavOpen(false)}
              />
            </div>
            <div className="border-t p-3">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="w-full rounded-[8px]"
                onClick={() => setNavOpen(false)}
              >
                <Link href="/guide" prefetch={false}>
                  <ChevronLeft className="size-3.5" />
                  返回教程首页
                </Link>
              </Button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* 截图灯箱 */}
      {lightbox ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`查看截图：${lightbox.alt}`}
          data-guide-lightbox="true"
          className="fixed inset-0 z-[140] flex flex-col items-center justify-center gap-3 bg-black/80 p-4 backdrop-blur-sm"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setLightbox(null);
          }}
        >
          <div className="flex w-full max-w-6xl items-center justify-between gap-3 text-white">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{lightbox.alt}</div>
              <div className="text-xs text-white/65">
                第 {lightbox.index + 1} / {images.length} 张截图 · {lightbox.sectionHeading}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="关闭截图大图"
              data-guide-lightbox-close="true"
              className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center">
            <img
              src={lightbox.src}
              alt={lightbox.alt}
              className="max-h-full max-w-full rounded-[12px] border border-white/15 object-contain shadow-2xl"
            />
          </div>
          {lightbox.caption ? (
            <p className="max-w-3xl text-center text-xs leading-5 text-white/75">{lightbox.caption}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
