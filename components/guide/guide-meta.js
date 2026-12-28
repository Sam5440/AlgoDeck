import { Compass, Layers, Wrench, Zap } from 'lucide-react';

export const LEVEL_ICONS = {
  beginner: Compass,
  core: Zap,
  intermediate: Layers,
  advanced: Wrench,
};

/** 每个级别的强调色都走 token 混合，自动适配亮色 / 暗色 / 墨水屏。 */
export const LEVEL_ACCENTS = {
  beginner: {
    icon: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    bar: 'bg-emerald-500',
    soft: 'bg-emerald-500/10',
  },
  core: {
    icon: 'bg-primary/12 text-primary border-primary/25',
    bar: 'bg-primary',
    soft: 'bg-primary/10',
  },
  intermediate: {
    icon: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
    bar: 'bg-violet-500',
    soft: 'bg-violet-500/10',
  },
  advanced: {
    icon: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
    bar: 'bg-amber-500',
    soft: 'bg-amber-500/10',
  },
};

export function guideSectionId(article, index) {
  return `guide-${article.slug}-sec-${index + 1}`;
}

export function levelMeta(levels, id) {
  return levels.find((level) => level.id === id) || null;
}

export function formatGuideDate(value) {
  if (!value) return '';
  const text = String(value);
  return text.replaceAll('-', '.');
}

export function articleImage(article) {
  return article?.sections?.find((section) => section.image)?.image || null;
}

export function articleImages(article) {
  const list = [];
  for (const [index, section] of (article?.sections || []).entries()) {
    if (section.image) list.push({ ...section.image, sectionHeading: section.heading, sectionId: guideSectionId(article, index) });
  }
  return list;
}
