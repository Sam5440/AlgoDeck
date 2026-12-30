'use client';

/**
 * 应用级错误边界（渲染/客户端异常统一入口）。任何错误都必须给用户留出口。
 *
 * 1. lib/error-classify.mjs 归类决定文案（stale / server / unknown）；
 * 2. 本页 HTML 的构建号（<meta name="ac-build">）≠ 线上 /ac-build.json
 *    → 自动清掉「本页」的缓存条目并重载一次（按构建号去重，保留离线题库与编译器运行时）；
 * 3. 主动作一律是「刷新页面」，另给「重试」「清理页面缓存并刷新」与站内导航兜底；
 * 4. 始终直接展示完整报错信息（含堆栈、构建号、脱敏页面地址），支持一键复制、
 *    自动下载报错日志文件（.log），并提醒用户前往 GitHub Issues 提交反馈。
 */

import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Home,
  RefreshCw,
  RotateCcw,
  Trash2,
  Trophy,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { classifyClientError } from '@/lib/error-classify.mjs';
import {
  GITHUB_ISSUES_URL,
  buildErrorIssueUrl,
  buildErrorLogFilename,
  buildErrorReport,
  buildErrorSignature,
  claimAutoDownload,
  collectBrowserErrorContext,
  copyErrorReportText,
  extractErrorDetails,
  triggerErrorLogDownload,
} from '@/lib/error-report.mjs';

/** 与 components/PwaRegister.jsx 共用同一去重键（值 = 触发重载的构建号）。 */
const STALE_RELOAD_KEY = 'ac-stale-reload';
const PROBE_TIMEOUT_MS = 2500;
/** 「清理页面缓存并刷新」只丢页面与壳：离线题库的资源在 ac-assets、
 *  编译器运行时在 ac-runtime / compiler-runtime-v1 —— 都必须保留。 */
const PURGE_CACHES = ['ac-pages', 'ac-shell'];

function probeSignal() {
  try {
    return typeof AbortSignal !== 'undefined' && AbortSignal.timeout
      ? AbortSignal.timeout(PROBE_TIMEOUT_MS)
      : undefined;
  } catch {
    return undefined;
  }
}

function readSession(key) {
  try {
    return sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeSession(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* 隐私模式：无非是不去重，仍有 sessionStorage 之外的兜底出口 */
  }
}

/** 只删「本页」在 SW 页面缓存里的条目（HTML/壳），保证随后的重载必走网络。 */
async function dropPageCacheEntries() {
  if (typeof caches === 'undefined') return;
  try {
    const pages = await caches.open('ac-pages');
    await Promise.all([location.href, location.pathname].map((url) => pages.delete(url)));
    const shell = await caches.open('ac-shell');
    await shell.delete(location.origin + '/');
  } catch {
    /* 缓存 API 不可用：让随后的 reload 按常规路径重试 */
  }
}

/** 用户手动「清缓存」的自动化版：停同步 → 删页面/壳缓存 → 更新 SW → 重载。 */
async function clearPageCaches() {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: 'ABORT_SYNC' });
  } catch {
    /* 没有 SW 或未受控 */
  }
  try {
    if (typeof caches !== 'undefined') {
      await Promise.all(PURGE_CACHES.map((name) => caches.delete(name)));
    }
  } catch {
    /* 忽略：reload 仍会走网络优先 */
  }
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    await reg?.update?.();
  } catch {
    /* 忽略 */
  }
}

export default function Error({ error, reset }) {
  const [offline, setOffline] = useState(false);
  const [kind, setKind] = useState('unknown');
  const [localBuild, setLocalBuild] = useState('');
  const [onlineBuild, setOnlineBuild] = useState('');
  const [healing, setHealing] = useState(false);
  const [purged, setPurged] = useState(false);
  const [envCtx, setEnvCtx] = useState({
    url: '',
    userAgent: '',
    viewport: '',
    theme: 'light',
    timestamp: '',
  });
  const [logFilename, setLogFilename] = useState('ac-error.log');
  const [downloadState, setDownloadState] = useState('idle'); // idle | downloaded | deduped | failed | waiting
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);
  const autoDownloadedRef = useRef(false);

  const details = useMemo(() => extractErrorDetails(error), [error]);

  useEffect(() => {
    // Next 官方模板的标准动作：错误现场进控制台，生产排障依赖它
    console.error(error);
    const detectedKind = classifyClientError(error?.message);
    setKind(detectedKind);

    const captured = collectBrowserErrorContext();
    const isoTs = captured.timestamp instanceof Date ? captured.timestamp.toISOString() : '';
    const filename = buildErrorLogFilename(captured.timestamp, 'app/error.jsx');
    setLocalBuild(captured.localBuild);
    setOffline(captured.offline);
    setLogFilename(filename);
    setEnvCtx({
      url: captured.url,
      userAgent: captured.userAgent,
      viewport: captured.viewport,
      theme: captured.theme,
      timestamp: isoTs,
    });

    const runAutoDownload = (onlineVal = '') => {
      if (autoDownloadedRef.current) return;
      autoDownloadedRef.current = true;
      const sig = buildErrorSignature(details, captured.url, 'app/error.jsx');
      if (!claimAutoDownload(sig)) {
        setDownloadState('deduped');
        return;
      }
      const reportText = buildErrorReport({
        details,
        boundary: 'app/error.jsx',
        kind: detectedKind,
        url: captured.url,
        localBuild: captured.localBuild,
        onlineBuild: onlineVal,
        offline: captured.offline,
        userAgent: captured.userAgent,
        viewport: captured.viewport,
        theme: captured.theme,
        timestamp: isoTs,
      });
      const res = triggerErrorLogDownload(reportText, filename);
      setDownloadState(res.ok ? 'downloaded' : 'failed');
    };

    // 非旧构建残留错误：立即自动下载一份完整报错日志；stale 错误先探测是否触发换版自愈
    if (detectedKind !== 'stale') {
      runAutoDownload('');
    } else {
      setDownloadState('waiting');
    }

    const sync = () => setOffline(!navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);

    // 换版自愈：本页是旧构建 → 丢掉本页缓存并自动重载一次（防循环去重）。
    let cancelled = false;
    (async () => {
      const local = document.querySelector('meta[name="ac-build"]')?.getAttribute('content') || captured.localBuild;
      setLocalBuild(local);
      let online = '';
      try {
        const res = await fetch('/ac-build.json', { cache: 'no-store', signal: probeSignal() });
        online = (await res.json())?.build || '';
        if (cancelled) return;
        if (online) setOnlineBuild(online);
        if (local && online && local !== online && readSession(STALE_RELOAD_KEY) !== online) {
          writeSession(STALE_RELOAD_KEY, online);
          setHealing(true);
          await dropPageCacheEntries();
          location.reload();
          return;
        }
      } catch {
        /* 离线或探测失败：保留手动出口 */
      }
      if (!cancelled && detectedKind === 'stale') {
        runAutoDownload(online);
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [error, details]);

  const reportContext = useMemo(
    () => ({
      details,
      boundary: 'app/error.jsx',
      kind,
      url: envCtx.url,
      localBuild,
      onlineBuild,
      offline,
      userAgent: envCtx.userAgent,
      viewport: envCtx.viewport,
      theme: envCtx.theme,
      timestamp: envCtx.timestamp,
      purged,
    }),
    [details, kind, envCtx, localBuild, onlineBuild, offline, purged],
  );

  const fullReport = useMemo(() => buildErrorReport(reportContext), [reportContext]);
  const issueUrl = useMemo(() => buildErrorIssueUrl(reportContext), [reportContext]);

  const handleCopy = useCallback(async () => {
    const ok = await copyErrorReportText(fullReport);
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
  }, [fullReport]);

  const handleDownload = useCallback(() => {
    const res = triggerErrorLogDownload(fullReport, logFilename);
    setDownloadState(res.ok ? 'downloaded' : 'failed');
  }, [fullReport, logFilename]);

  const stale = kind === 'stale';
  const serverRender = kind === 'server';
  const reason = offline
    ? '当前处于离线状态，页面所需的部分资源尚未缓存。'
    : stale
      ? '站点刚刚更新，本页引用的旧版脚本/数据已失效，刷新即可加载新版。'
      : serverRender
        ? '这一次是服务端渲染本页时出错（多为刚部署或数据瞬时异常），刷新一次通常即可。'
        : '渲染此页面时发生了意外错误。完整报错信息已展示在下方，方便你复制或提交反馈。';
  const primaryLabel = healing ? '正在刷新…' : stale ? '刷新加载新版' : serverRender ? '刷新重试' : '刷新页面';

  const downloadHint =
    downloadState === 'downloaded'
      ? `已自动下载报错日志文件：${logFilename}`
      : downloadState === 'deduped'
        ? `本标签页已自动下载过相同报错日志（${logFilename}），也可随时点击右侧按钮重新下载。`
        : downloadState === 'failed'
          ? '自动下载可能被浏览器拦截，请点击下方「下载报错日志」手动保存。'
          : downloadState === 'waiting'
            ? '正在核对站点版本，若无法自动恢复将自动下载报错日志…'
            : `报错日志文件：${logFilename}`;

  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-[18px] px-[12px] py-[24px] sm:px-[18px] sm:py-[36px]"
      role="alert"
    >
      {/* 顶部错误摘要与恢复操作卡片 */}
      <section className="bg-card text-card-foreground border-border rounded-[12px] border p-[18px] shadow-xs sm:p-[24px]">
        <div className="flex flex-col items-start gap-[12px] sm:flex-row sm:items-center">
          <div className="bg-destructive/10 text-destructive grid size-12 shrink-0 place-items-center rounded-[6px]">
            {offline ? <WifiOff className="size-6" /> : <AlertTriangle className="size-6" />}
          </div>
          <div className="min-w-0 flex-1 space-y-[6px]">
            <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
              {offline ? '离线页面出错' : '页面出错了'}
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">{reason}</p>
          </div>
        </div>

        <div className="mt-[18px] flex flex-wrap items-center gap-[6px]">
          <button
            type="button"
            disabled={healing}
            onClick={() => location.reload()}
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center gap-[6px] rounded-[6px] px-[12px] py-[6px] text-sm font-medium transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${healing ? 'animate-spin' : ''}`} />
            {primaryLabel}
          </button>
          <button
            type="button"
            onClick={() => reset()}
            title="不刷新，原地重新渲染本页（对旧缓存引起的错误通常无效）"
            className="border-border bg-background hover:bg-accent hover:text-accent-foreground inline-flex items-center gap-[6px] rounded-[6px] border px-[12px] py-[6px] text-sm transition-colors"
          >
            <RotateCcw className="size-4" />
            重试
          </button>
          <button
            type="button"
            disabled={healing}
            onClick={async () => {
              setPurged(true);
              await clearPageCaches();
              location.reload();
            }}
            title="清掉本站页面缓存（保留离线题库与编译器运行时）后重新加载"
            className="border-border bg-background hover:bg-accent hover:text-accent-foreground inline-flex items-center gap-[6px] rounded-[6px] border px-[12px] py-[6px] text-sm transition-colors disabled:opacity-60"
          >
            <Trash2 className="size-4" />
            清理页面缓存并刷新
          </button>
        </div>

        <div className="border-border mt-[12px] flex flex-wrap items-center gap-[6px] border-t pt-[12px]">
          <Link
            href="/"
            className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex items-center gap-[6px] rounded-[6px] px-[12px] py-[6px] text-sm transition-colors"
          >
            <Home className="size-4" />
            返回首页
          </Link>
          <Link
            href="/problems"
            className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex items-center gap-[6px] rounded-[6px] px-[12px] py-[6px] text-sm transition-colors"
          >
            <BookOpen className="size-4" />
            浏览题库
          </Link>
          <Link
            href="/contests"
            className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex items-center gap-[6px] rounded-[6px] px-[12px] py-[6px] text-sm transition-colors"
          >
            <Trophy className="size-4" />
            查看比赛
          </Link>
        </div>
      </section>

      {/* GitHub Issues 反馈引导与报错日志下载卡片 */}
      <section className="bg-card text-card-foreground border-destructive/30 rounded-[12px] border p-[18px] shadow-xs sm:p-[24px]">
        <div className="flex flex-col gap-[12px]">
          <div className="space-y-[6px]">
            <h2 className="flex items-center gap-[6px] text-sm font-semibold">
              <FileText className="text-destructive size-4 shrink-0" />
              请将报错日志反馈到 GitHub Issues
            </h2>
            <p className="text-muted-foreground text-xs leading-relaxed sm:text-sm">
              系统已为你整理完整报错信息并尝试自动下载日志文件。请点击下方按钮前往{' '}
              <a
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noreferrer"
                className="text-primary font-medium underline underline-offset-4"
              >
                GitHub Issues
              </a>
              ，将自动下载的 <code className="bg-muted rounded-[6px] px-[6px] py-[1px] font-mono text-xs">.log</code>{' '}
              日志文件直接拖入 Issue 编辑框，或粘贴复制的完整报错信息提交，以便我们快速排查修复。
            </p>
            <p
              data-testid="error-download-status"
              className="bg-muted/70 text-foreground rounded-[6px] px-[12px] py-[6px] font-mono text-xs break-all"
            >
              {downloadHint}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-[6px]">
            <a
              href={issueUrl}
              target="_blank"
              rel="noreferrer"
              data-testid="error-github-issue-link"
              className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center gap-[6px] rounded-[6px] px-[12px] py-[6px] text-sm font-medium transition-colors"
            >
              <ExternalLink className="size-4" />
              前往 GitHub Issues 提交报错
            </a>
            <button
              type="button"
              onClick={handleCopy}
              data-testid="error-copy-button"
              className="border-border bg-background hover:bg-accent hover:text-accent-foreground inline-flex items-center gap-[6px] rounded-[6px] border px-[12px] py-[6px] text-sm font-medium transition-colors"
            >
              {copied ? <Check className="size-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="size-4" />}
              {copied ? '已复制完整报错' : '复制完整报错信息'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              data-testid="error-download-button"
              className="border-border bg-background hover:bg-accent hover:text-accent-foreground inline-flex items-center gap-[6px] rounded-[6px] border px-[12px] py-[6px] text-sm transition-colors"
            >
              <Download className="size-4" />
              {downloadState === 'downloaded' ? '重新下载报错日志' : '下载报错日志'}
            </button>
          </div>
        </div>

        {/* 完整报错信息直出展示区 */}
        <div className="mt-[18px] space-y-[6px]">
          <div className="flex flex-wrap items-center justify-between gap-[6px]">
            <span className="text-foreground text-xs font-semibold">完整报错信息（可直接全选复制）</span>
            <span className="text-muted-foreground font-mono text-[11px]">
              {details.name}
              {details.digest ? ` · digest: ${details.digest}` : ''}
            </span>
          </div>
          <pre
            data-testid="error-report-text"
            className="bg-muted/60 text-foreground border-border max-h-[360px] overflow-auto rounded-[6px] border p-[12px] font-mono text-xs leading-relaxed whitespace-pre-wrap break-all select-text sm:break-words"
          >
            {fullReport}
          </pre>
        </div>
      </section>
    </div>
  );
}
