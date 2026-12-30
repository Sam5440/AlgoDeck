import { notFound } from 'next/navigation';

import GuideReader from '@/components/guide/GuideReader';
import {
  GUIDE_ARTICLES,
  getGuideArticle,
} from '@/lib/guide-docs';

export function generateStaticParams() {
  return GUIDE_ARTICLES.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const article = getGuideArticle(slug);
  if (!article) return { title: '未找到教程 - AlgoDeck' };
  return {
    title: `${article.title} - 使用教程 - AlgoDeck`,
    description: article.summary,
  };
}

export default async function GuideArticlePage({ params }) {
  const { slug } = await params;
  const article = getGuideArticle(slug);
  if (!article) notFound();

  const idx = GUIDE_ARTICLES.findIndex((item) => item.slug === slug);
  const prev = idx > 0 ? GUIDE_ARTICLES[idx - 1] : null;
  const next = idx >= 0 && idx < GUIDE_ARTICLES.length - 1 ? GUIDE_ARTICLES[idx + 1] : null;

  return <GuideReader article={article} prev={prev} next={next} />;
}
