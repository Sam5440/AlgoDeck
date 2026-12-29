import { problemJudgeType } from './judge-types.mjs';
import { plainTitled } from './problem-title.mjs';

export const MAX_RECENT_FETCHED_PROBLEMS = 200;
const summarySnapshots = new WeakMap();

export function recentProblemLimit(limit) {
  return Math.max(1, Math.min(MAX_RECENT_FETCHED_PROBLEMS, Number(limit) || 40));
}

export function summarizeProblem(problem) {
  const judgeType = problemJudgeType(problem);
  return plainTitled({
    id: problem.id,
    platform: problem.platform,
    contestId: problem.contestId,
    index: problem.index,
    title: problem.title,
    titleZh: problem.titleZh ?? null,
    difficulty: problem.difficulty ?? null,
    ...(judgeType && { judgeType }),
    translated: Boolean(problem.statementZhMd),
    fetched: Boolean(problem.statementMd || problem.statementZhMd || problem.statementPdf),
    reuseOf: problem.reuseOf ?? null,
    fetchedAt: problem.fetchedAt,
  });
}

export function resolveProblemSummaries(problems) {
  const cached = summarySnapshots.get(problems);
  if (cached) return cached;
  const sources = new Map(problems
    .filter((problem) => problem.platform === 'codeforces')
    .map((problem) => [String(problem.id).toLowerCase(), problem]));
  const resolved = problems.map((problem) => {
    if (problem.platform !== 'cf-gyms' || !problem.reuseOf) return problem;
    const source = sources.get(String(problem.reuseOf).toLowerCase());
    if (!source) return problem;
    const judgeType = problemJudgeType(problem) ?? problemJudgeType(source);
    return {
      ...problem,
      titleZh: problem.titleZh ?? source.titleZh ?? null,
      translated: Boolean(problem.translated ?? problem.statementZhMd) || Boolean(source.translated ?? source.statementZhMd),
      fetched: Boolean(problem.fetched ?? (problem.statementMd || problem.statementZhMd || problem.statementPdf))
        || Boolean(source.fetched ?? (source.statementMd || source.statementZhMd || source.statementPdf)),
      ...(judgeType && { judgeType }),
    };
  });
  summarySnapshots.set(problems, resolved);
  return resolved;
}

export function selectRecentlyFetched(summaries, limit = MAX_RECENT_FETCHED_PROBLEMS) {
  return summaries
    .filter((problem) => problem.fetchedAt)
    .sort((first, second) => String(second.fetchedAt).localeCompare(String(first.fetchedAt)))
    .slice(0, recentProblemLimit(limit));
}
