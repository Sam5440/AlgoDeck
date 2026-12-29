'use client';

/**
 * LeetCode 风格「测试用例」与「测试结果」视图（供 Studio 工作台复用）。
 *
 * 完整保留原 SamplesPanel 的全部功能（按文件绑定样例、新增/编辑/删除用例、
 * 题库搜索导入样例、单例/全量运行、停止运行、Special Judge 中文拒因与 Diff 对比），
 * 采用 Demo 同款的顶部 Case 1 / Case 2 / + 自定义胶囊 + 左右并排 stdin / expected 卡片排布。
 */

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleX,
  Clock,
  ListX,
  LoaderCircle,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { Spinner } from '@/components/ui/LoadingOverlay';
import DiffView from '@/components/ide/DiffView';
import { AlternativeVerdict, CheckerInfo, CheckerResult } from '@/components/compiler/SampleChecker';
import { awaitingCheck, isAlternative } from '@/lib/compiler/sample-checker.mjs';
import JudgeBadge from '@/components/JudgeBadge';

function ProblemImportPopover({ onPick, onClose }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const s = q.trim();
    if (!s) {
      setItems([]);
      return undefined;
    }
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/problems?q=${encodeURIComponent(s)}`);
        setItems((await res.json()).items ?? []);
      } catch {
        setItems([]);
      } finally {
        setBusy(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="bg-popover text-popover-foreground border-border absolute top-8 right-0 z-30 w-72 rounded-[10px] border p-2 shadow-lg">
      <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold">
        <span>从题库搜索导入样例</span>
        <button type="button" onClick={onClose} className="studio-act-btn size-5" aria-label="关闭导入搜索">
          <X className="size-3" />
        </button>
      </div>
      <div className="relative">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="输入题号或关键词…"
          className="border-input bg-background w-full rounded-[6px] border py-1 pr-7 pl-2 text-xs outline-none focus:border-primary"
        />
        {busy ? (
          <Spinner className="absolute top-1/2 right-2 size-3 -translate-y-1/2" />
        ) : (
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2" />
        )}
      </div>
      {q.trim() && !busy && (
        <div className="mt-1.5 max-h-48 overflow-auto">
          {items.length ? (
            items.map((r) => (
              <button
                key={`${r.platform}:${r.id}`}
                type="button"
                onClick={() => {
                  onPick(r);
                  onClose();
                }}
                className="hover:bg-accent flex w-full items-center gap-1.5 rounded-[6px] px-2 py-1 text-left text-xs"
              >
                <span className="text-primary font-mono text-[11px]">{r.id}</span>
                <span className="min-w-0 flex-1 truncate">{r.titleZh || r.title}</span>
                <JudgeBadge type={r.judgeType} />
              </button>
            ))
          ) : (
            <p className="text-muted-foreground px-2 py-1.5 text-xs">没有匹配的题目</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Demo 同款「测试用例」标签页：Case 1 / Case 2 / + 自定义胶囊 + 并排 stdin / expected。 */
export function StudioTestCasesView({
  filePath,
  set,
  onChangeCases,
  onImportProblem,
  onUnbindProblem,
  importing,
  results = [],
  runningIdx = null,
  onRunOne,
  onRunAll,
}) {
  const cases = set?.cases ?? [];
  const [activeIdx, setActiveIdx] = useState(0);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    setActiveIdx((prev) => (cases.length ? Math.min(prev, cases.length - 1) : 0));
  }, [cases.length, filePath]);

  const editCase = (idx, patch) =>
    onChangeCases(cases.map((c, j) => (j === idx ? { ...c, ...patch } : c)));

  const addCase = () => {
    const next = [...cases, { input: '', output: '' }];
    onChangeCases(next);
    setActiveIdx(next.length - 1);
  };

  const removeCase = (idx) => {
    const next = cases.filter((_, j) => j !== idx);
    onChangeCases(next);
    setActiveIdx((prev) => Math.max(0, Math.min(prev, next.length - 1)));
  };

  if (!filePath) {
    return (
      <div className="text-muted-foreground grid h-full place-items-center p-4 text-xs">
        先在左侧文件树打开一个代码文件，测试用例按文件自动绑定。
      </div>
    );
  }

  const current = cases[activeIdx] || null;
  const running = runningIdx != null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 顶部 Case 胶囊行 */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 pt-2.5 pb-1">
        {cases.map((_, i) => {
          const r = results.find((x) => x.index === i);
          const active = i === activeIdx;
          const dotColor =
            r?.verdict === 'AC'
              ? 'bg-emerald-500'
              : r?.verdict === 'TE'
                ? 'bg-amber-500'
                : r?.verdict
                  ? 'bg-red-500'
                  : 'bg-emerald-500/70';
          return (
            <button
              key={i}
              type="button"
              data-studio-case-pill={i}
              aria-pressed={active}
              onClick={() => setActiveIdx(i)}
              className={`inline-flex h-[26px] items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-foreground text-background shadow-xs'
                  : 'bg-muted text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <span className={`size-1.5 rounded-full ${dotColor}`} />
              <span>Case {i + 1}</span>
            </button>
          );
        })}

        <button
          type="button"
          data-studio-add-case="true"
          onClick={addCase}
          className="bg-muted text-muted-foreground hover:bg-accent hover:text-foreground inline-flex h-[26px] items-center gap-1 rounded-[6px] px-2 text-xs font-medium transition-colors"
          title="新增自定义测试用例"
        >
          <Plus className="size-3.5" />
          <span>自定义</span>
        </button>

        <div className="relative ml-auto flex items-center gap-1">
          {current && onRunOne && (
            <button
              type="button"
              disabled={running}
              onClick={() => onRunOne(activeIdx, cases)}
              title={`仅运行 Case ${activeIdx + 1}`}
              className="border-border bg-card text-foreground hover:bg-accent inline-flex h-[26px] items-center gap-1 rounded-[6px] border px-2 text-[11px] font-medium transition-colors disabled:opacity-50"
            >
              <Play className="size-3 fill-current" />
              <span>跑此例</span>
            </button>
          )}
          {current && cases.length > 0 && (
            <button
              type="button"
              onClick={() => removeCase(activeIdx)}
              title={`删除 Case ${activeIdx + 1}`}
              aria-label={`删除 Case ${activeIdx + 1}`}
              className="studio-act-btn size-[26px] hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
          {onImportProblem && (
            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              title="搜索题库导入样例"
              className="border-border bg-card text-muted-foreground hover:text-foreground inline-flex h-[26px] items-center gap-1 rounded-[6px] border px-2 text-[11px] font-medium transition-colors"
            >
              <Search className="size-3" />
              <span className="hidden sm:inline">导入</span>
            </button>
          )}
          {set?.problem && onUnbindProblem && (
            <button
              type="button"
              onClick={onUnbindProblem}
              title={`解除与 ${set.problem.id} 的题目绑定（保留样例）`}
              className="studio-act-btn size-[26px]"
            >
              <Unlink className="size-3" />
            </button>
          )}
          {importOpen && onImportProblem && (
            <ProblemImportPopover onPick={onImportProblem} onClose={() => setImportOpen(false)} />
          )}
        </div>
      </div>

      {importing && (
        <div className="text-muted-foreground flex items-center gap-1.5 px-3 py-1 text-xs">
          <Spinner className="size-3" /> 正在导入题库样例…
        </div>
      )}

      {/* 左右并排 stdin / expected 编辑区 */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        {current ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-muted-foreground text-[11px] font-semibold">标准输入 (stdin)</span>
              <textarea
                value={current.input}
                onChange={(e) => editCase(activeIdx, { input: e.target.value })}
                spellCheck={false}
                rows={4}
                placeholder="输入测试数据…"
                className="border-border bg-muted/60 focus:border-primary focus:bg-card min-h-[86px] w-full resize-y rounded-[8px] border px-2.5 py-2 font-mono text-xs leading-relaxed outline-none transition-colors"
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-muted-foreground text-[11px] font-semibold">期望输出 (expected)</span>
              <textarea
                value={current.output}
                onChange={(e) => editCase(activeIdx, { output: e.target.value })}
                spellCheck={false}
                rows={4}
                placeholder="期望输出（可留空）…"
                className="border-border bg-muted/60 focus:border-primary focus:bg-card min-h-[86px] w-full resize-y rounded-[8px] border px-2.5 py-2 font-mono text-xs leading-relaxed outline-none transition-colors"
              />
            </label>
          </div>
        ) : (
          <div className="border-border text-muted-foreground flex flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed py-6 text-xs">
            <span>当前文件还没有测试用例</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addCase}
                className="bg-primary text-primary-foreground inline-flex h-7 items-center gap-1 rounded-[6px] px-2.5 text-xs font-medium"
              >
                <Plus className="size-3.5" /> 新增用例
              </button>
              {onRunAll && cases.length > 0 && (
                <button
                  type="button"
                  onClick={() => onRunAll(cases)}
                  className="border-border bg-card inline-flex h-7 items-center gap-1 rounded-[6px] border px-2.5 text-xs font-medium"
                >
                  <Play className="size-3" /> 运行全部
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Demo 同款「测试结果」标签页：总览 Verdict 横幅 + Case 切换 + 实际/期望输出对比 + Special Judge 拒因。 */
export function StudioTestResultsView({
  judge,
  cases = [],
  results = [],
  runningIdx = null,
  stage = '',
  error = null,
  onRunAll,
  onStop,
  onClearResults,
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const running = runningIdx != null;

  useEffect(() => {
    const firstFail = results.find((r) => r.verdict && r.verdict !== 'AC');
    if (firstFail) setSelectedIdx(firstFail.index);
    else if (results.length > 0 && selectedIdx >= cases.length) setSelectedIdx(0);
  }, [results, cases.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const passCount = results.filter((c) => c.verdict === 'AC').length;
  const totalMs = results.reduce((acc, c) => acc + (c.elapsedMs ?? 0), 0);
  const allPassed = !running && results.length > 0 && results.length === cases.length && passCount === cases.length;
  const curResult = results.find((r) => r.index === selectedIdx) || null;
  const curCase = cases[selectedIdx] || null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto p-3">
      {/* 顶部总览状态横幅 */}
      {running ? (
        <div className="mb-2.5 flex items-center justify-between gap-2 rounded-[8px] border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
          <span className="flex min-w-0 items-center gap-2 truncate">
            <LoaderCircle className="size-3.5 shrink-0 animate-spin" />
            <span>{stage || '正在浏览器 WASM 沙盒编译并执行样例…'}</span>
          </span>
          {onStop && (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-[6px] bg-amber-600 px-2 text-[11px] font-semibold text-white hover:bg-amber-700"
            >
              <Square className="size-2.5 fill-current" /> 停止
            </button>
          )}
        </div>
      ) : error ? (
        <div role="alert" className="mb-2.5 rounded-[8px] border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
          <div className="font-semibold">{error.message}</div>
          {error.diagnostics?.length > 0 && (
            <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap font-mono text-[11px]">
              {error.diagnostics
                .map((d) => [d.file, d.line, d.col == null ? null : d.col + 1].filter(Boolean).join(':') + (d.message ? `: ${d.message}` : ''))
                .join('\n')}
            </pre>
          )}
          {error.rawLog && (
            <pre className="mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap font-mono text-[11px] opacity-85">
              {error.rawLog}
            </pre>
          )}
        </div>
      ) : results.length > 0 ? (
        <div
          className={`mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-xs font-semibold ${
            allPassed
              ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {allPassed ? <CheckCircle2 className="size-4" /> : <CircleX className="size-4" />}
            {allPassed
              ? `Accepted · 全部 ${cases.length} 组用例通过`
              : `未全部通过 · ${passCount} / ${cases.length} 组通过`}
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] opacity-80">{totalMs} ms</span>
            {onClearResults && (
              <button
                type="button"
                onClick={onClearResults}
                title="清除本次运行结果"
                className="hover:bg-background/40 inline-flex h-6 items-center gap-1 rounded-[5px] px-1.5 text-[11px] font-medium"
              >
                <ListX className="size-3" /> 清除
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="border-border text-muted-foreground mb-2.5 flex items-center justify-between gap-2 rounded-[8px] border border-dashed px-3 py-2.5 text-xs">
          <span>点击顶部居中「▶ 运行」或右侧按钮，在浏览器本地沙盒执行全部测试用例。</span>
          {onRunAll && cases.length > 0 && (
            <button
              type="button"
              onClick={() => onRunAll(cases)}
              className="bg-primary text-primary-foreground inline-flex h-7 shrink-0 items-center gap-1 rounded-[6px] px-2.5 text-xs font-semibold"
            >
              <Play className="size-3 fill-current" /> 全部运行
            </button>
          )}
        </div>
      )}

      {/* Case 结果切换胶囊 */}
      {results.length > 0 && (
        <>
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            {cases.map((_, i) => {
              const r = results.find((x) => x.index === i);
              const active = i === selectedIdx;
              const isRun = running && (runningIdx === i || (runningIdx === -1 && !r));
              const icon = isRun ? (
                <LoaderCircle className="size-3 animate-spin text-sky-500" />
              ) : r?.verdict === 'AC' ? (
                <CheckCircle2 className="size-3 text-emerald-500" />
              ) : r?.verdict === 'TE' ? (
                <Clock className="size-3 text-amber-500" />
              ) : r?.verdict ? (
                <CircleX className="size-3 text-red-500" />
              ) : null;

              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedIdx(i)}
                  className={`inline-flex h-[26px] items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-foreground text-background shadow-xs'
                      : 'bg-muted text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  {icon}
                  <span>Case {i + 1}</span>
                  {r?.elapsedMs != null && <span className="font-mono text-[10px] opacity-75">{r.elapsedMs}ms</span>}
                </button>
              );
            })}
          </div>

          {curResult && (
            <div className="space-y-2">
              {isAlternative(curResult) && <AlternativeVerdict />}
              {curResult.note && <p className="text-xs text-red-600 dark:text-red-400">{curResult.note}</p>}
              {judge && <CheckerResult result={curResult} />}

              {curResult.verdict !== 'AC' && !awaitingCheck(judge, curResult) && (
                <DiffView result={curResult} compact />
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <div className="text-muted-foreground mb-1 text-[11px] font-semibold">程序实际输出 (stdout)</div>
                  <pre className="border-border bg-muted/60 max-h-36 overflow-auto rounded-[8px] border p-2 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                    {curResult.actual ?? ''}
                  </pre>
                </div>
                <div>
                  <div className="text-muted-foreground mb-1 text-[11px] font-semibold">期望输出 (expected)</div>
                  <pre className="border-border bg-muted/60 max-h-36 overflow-auto rounded-[8px] border p-2 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                    {curResult.expected ?? curCase?.output ?? ''}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {judge && (
        <div className="mt-2">
          <CheckerInfo judge={judge} />
        </div>
      )}
    </div>
  );
}
