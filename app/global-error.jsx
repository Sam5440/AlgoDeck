'use client';

/**
 * 根级错误边界（layout / 根渲染崩溃时使用，Next 要求自带 <html>/<body>）。
 * 此刻全局样式与路由器都可能不可用：使用自包含 CSS token（同步适配亮色默认与暗色主题）
 * 与原生 <a> 导航，同时完整展示报错信息、支持一键复制、自动下载报错日志文件（.log）
 * 并引导用户提交至 GitHub Issues。
 */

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

const PROBE_TIMEOUT_MS = 2500;

const GLOBAL_ERROR_CSS = `
:root {
  color-scheme: light;
  --ge-bg: #f0f2f5;
  --ge-card: #ffffff;
  --ge-fg: #18181b;
  --ge-muted: #667085;
  --ge-surface: #f4f5f7;
  --ge-border: #e2e5ea;
  --ge-primary: #2563eb;
  --ge-primary-fg: #ffffff;
  --ge-danger: #dc2626;
  --ge-danger-soft: rgba(220, 38, 38, 0.1);
  --ge-danger-border: rgba(220, 38, 38, 0.28);
  --ge-hover: #ebedf0;
  --ge-space-1: 6px;
  --ge-space-2: 12px;
  --ge-space-3: 18px;
  --ge-space-4: 24px;
  --ge-radius-outer: 12px;
  --ge-radius-inner: 6px;
}
html[data-ge-theme="dark"] {
  color-scheme: dark;
  --ge-bg: #16151a;
  --ge-card: #212027;
  --ge-fg: #f4f4f5;
  --ge-muted: #a1a1aa;
  --ge-surface: #2b2a33;
  --ge-border: rgba(255, 255, 255, 0.12);
  --ge-primary: #60a5fa;
  --ge-primary-fg: #111827;
  --ge-danger: #f87171;
  --ge-danger-soft: rgba(248, 113, 113, 0.14);
  --ge-danger-border: rgba(248, 113, 113, 0.34);
  --ge-hover: #32313c;
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--ge-bg);
  color: var(--ge-fg);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
.ge-page {
  min-height: 100vh;
  width: 100%;
  display: flex;
  justify-content: center;
  padding: var(--ge-space-4) var(--ge-space-2);
}
.ge-wrap {
  width: 100%;
  max-width: 768px;
  display: flex;
  flex-direction: column;
  gap: var(--ge-space-3);
}
.ge-card {
  background: var(--ge-card);
  border: 1px solid var(--ge-border);
  border-radius: var(--ge-radius-outer);
  padding: var(--ge-space-3);
}
.ge-card-danger {
  border-color: var(--ge-danger-border);
}
@media (min-width: 640px) {
  .ge-page { padding: 36px var(--ge-space-3); }
  .ge-card { padding: var(--ge-space-4); }
}
.ge-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--ge-space-2);
  flex-wrap: wrap;
}
.ge-head-main {
  display: flex;
  align-items: flex-start;
  gap: var(--ge-space-2);
  min-width: 0;
  flex: 1 1 240px;
}
.ge-icon {
  width: 48px;
  height: 48px;
  border-radius: var(--ge-radius-inner);
  background: var(--ge-danger-soft);
  color: var(--ge-danger);
  display: grid;
  place-items: center;
  font-size: 22px;
  flex-shrink: 0;
}
.ge-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.35;
}
.ge-desc {
  margin: var(--ge-space-1) 0 0;
  color: var(--ge-muted);
  font-size: 14px;
}
.ge-actions {
  margin-top: var(--ge-space-3);
  display: flex;
  flex-wrap: wrap;
  gap: var(--ge-space-1);
}
.ge-nav {
  margin-top: var(--ge-space-2);
  padding-top: var(--ge-space-2);
  border-top: 1px solid var(--ge-border);
  display: flex;
  flex-wrap: wrap;
  gap: var(--ge-space-1);
}
.ge-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--ge-space-1);
  padding: 6px 12px;
  border-radius: var(--ge-radius-inner);
  border: 1px solid var(--ge-border);
  background: transparent;
  color: var(--ge-fg);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  line-height: 1.4;
}
.ge-btn:hover { background: var(--ge-hover); }
.ge-btn-primary {
  background: var(--ge-primary);
  border-color: var(--ge-primary);
  color: var(--ge-primary-fg);
}
.ge-btn-primary:hover { opacity: 0.92; background: var(--ge-primary); }
.ge-btn-ghost {
  border-color: transparent;
  color: var(--ge-muted);
}
.ge-btn-ghost:hover { color: var(--ge-fg); background: var(--ge-hover); }
.ge-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ge-fg);
}
.ge-note {
  margin: var(--ge-space-1) 0 0;
  font-size: 13px;
  color: var(--ge-muted);
}
.ge-link {
  color: var(--ge-primary);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ge-status {
  margin: var(--ge-space-2) 0 0;
  padding: var(--ge-space-1) var(--ge-space-2);
  border-radius: var(--ge-radius-inner);
  background: var(--ge-surface);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  word-break: break-all;
}
.ge-report-bar {
  margin-top: var(--ge-space-3);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ge-space-1);
  font-size: 12px;
}
.ge-report-meta {
  color: var(--ge-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
}
.ge-pre {
  margin: var(--ge-space-1) 0 0;
  padding: var(--ge-space-2);
  border-radius: var(--ge-radius-inner);
  border: 1px solid var(--ge-border);
  background: var(--ge-surface);
  color: var(--ge-fg);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  max-height: 360px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  user-select: text;
}
@media (min-width: 640px) {
  .ge-pre { word-break: break-word; }
}
`;

function detectInitialTheme() {
  try {
    const saved = localStorage.getItem('stmt-settings-v1');
    if (saved) {
      const parsed = JSON.parse(saved);
      const t = String(parsed?.theme || '');
      if (t === 'dark' || t.includes('dark') || t.includes('night') || t.includes('mocha')) {
        return 'dark';
      }
      if (t === 'light' || t === 'eink') return 'light';
    }
  } catch { /* ignore */ }
  try {
    if (window.matchMedia?.('(prefers-color-scheme: dark)')?.matches) return 'dark';
  } catch { /* ignore */ }
  return 'light';
}

export default function GlobalError({ error, reset }) {
  const [theme, setTheme] = useState('light');
  const [offline, setOffline] = useState(false);
  const [kind, setKind] = useState('unknown');
  const [localBuild, setLocalBuild] = useState('');
  const [onlineBuild, setOnlineBuild] = useState('');
  const [envCtx, setEnvCtx] = useState({
    url: '',
    userAgent: '',
    viewport: '',
    timestamp: '',
  });
  const [logFilename, setLogFilename] = useState('ac-global-error.log');
  const [downloadState, setDownloadState] = useState('idle'); // idle | downloaded | deduped | failed
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);
  const autoDownloadedRef = useRef(false);

  const details = useMemo(() => extractErrorDetails(error), [error]);

  useEffect(() => {
    console.error(error);
    const detectedTheme = detectInitialTheme();
    setTheme(detectedTheme);

    const detectedKind = classifyClientError(error?.message);
    setKind(detectedKind);

    const captured = collectBrowserErrorContext({ theme: detectedTheme });
    const isoTs = captured.timestamp instanceof Date ? captured.timestamp.toISOString() : '';
    const filename = buildErrorLogFilename(captured.timestamp, 'app/global-error.jsx');
    setLocalBuild(captured.localBuild);
    setOffline(captured.offline);
    setLogFilename(filename);
    setEnvCtx({
      url: captured.url,
      userAgent: captured.userAgent,
      viewport: captured.viewport,
      timestamp: isoTs,
    });

    if (!autoDownloadedRef.current) {
      autoDownloadedRef.current = true;
      const sig = buildErrorSignature(details, captured.url, 'app/global-error.jsx');
      if (!claimAutoDownload(sig)) {
        setDownloadState('deduped');
      } else {
        const reportText = buildErrorReport({
          details,
          boundary: 'app/global-error.jsx',
          kind: detectedKind,
          url: captured.url,
          localBuild: captured.localBuild,
          onlineBuild: '',
          offline: captured.offline,
          userAgent: captured.userAgent,
          viewport: captured.viewport,
          theme: detectedTheme,
          timestamp: isoTs,
        });
        const res = triggerErrorLogDownload(reportText, filename);
        setDownloadState(res.ok ? 'downloaded' : 'failed');
      }
    }

    let cancelled = false;
    (async () => {
      try {
        const signal =
          typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(PROBE_TIMEOUT_MS)
            : undefined;
        const res = await fetch('/ac-build.json', { cache: 'no-store', signal });
        const online = (await res.json())?.build || '';
        if (!cancelled && online) setOnlineBuild(online);
      } catch {
        /* 离线或接口不可用 */
      }
    })();

    const syncOnline = () => setOffline(!navigator.onLine);
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [error, details]);

  const reportContext = useMemo(
    () => ({
      details,
      boundary: 'app/global-error.jsx',
      kind,
      url: envCtx.url,
      localBuild,
      onlineBuild,
      offline,
      userAgent: envCtx.userAgent,
      viewport: envCtx.viewport,
      theme,
      timestamp: envCtx.timestamp,
    }),
    [details, kind, envCtx, localBuild, onlineBuild, offline, theme],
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

  const downloadHint =
    downloadState === 'downloaded'
      ? `已自动下载报错日志文件：${logFilename}`
      : downloadState === 'deduped'
        ? `本标签页已自动下载过相同报错日志（${logFilename}），也可随时点击下方按钮重新下载。`
        : downloadState === 'failed'
          ? '自动下载可能被浏览器拦截，请点击下方「下载报错日志」手动保存。'
          : `报错日志文件：${logFilename}`;

  return (
    <html lang="zh-CN" data-ge-theme={theme}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>页面出错了 · AlgoDeck</title>
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_ERROR_CSS }} />
      </head>
      <body>
        <main className="ge-page" role="alert">
          <div className="ge-wrap">
            <section className="ge-card">
              <div className="ge-head">
                <div className="ge-head-main">
                  <div className="ge-icon" aria-hidden="true">
                    {offline ? '📴' : '⚠️'}
                  </div>
                  <div>
                    <h1 className="ge-title">页面出错了</h1>
                    <p className="ge-desc">
                      应用发生了严重错误。可尝试刷新页面、重试或返回首页；离线时可先浏览已缓存的题目。
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="ge-btn ge-btn-ghost"
                  onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                >
                  {theme === 'dark' ? '切换亮色' : '切换暗色'}
                </button>
              </div>

              <div className="ge-actions">
                <button
                  type="button"
                  className="ge-btn ge-btn-primary"
                  onClick={() => location.reload()}
                >
                  刷新页面
                </button>
                <button type="button" className="ge-btn" onClick={() => reset?.()}>
                  重试
                </button>
              </div>

              <nav className="ge-nav" aria-label="快捷导航">
                <a href="/" className="ge-btn ge-btn-ghost">
                  🏠 返回首页
                </a>
                <a href="/problems" className="ge-btn ge-btn-ghost">
                  📚 题库
                </a>
                <a href="/contests" className="ge-btn ge-btn-ghost">
                  🏆 比赛
                </a>
              </nav>
            </section>

            <section className="ge-card ge-card-danger">
              <h2 className="ge-section-title">请将报错日志反馈到 GitHub Issues</h2>
              <p className="ge-note">
                系统已整理完整报错信息并尝试自动下载日志文件。请前往{' '}
                <a
                  href={GITHUB_ISSUES_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="ge-link"
                >
                  GitHub Issues
                </a>
                ，将自动下载的 <code>.log</code> 日志文件拖入 Issue 正文，或粘贴复制的完整报错信息提交，方便我们快速排查修复。
              </p>
              <p className="ge-status" data-testid="error-download-status">
                {downloadHint}
              </p>

              <div className="ge-actions">
                <a
                  href={issueUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="error-github-issue-link"
                  className="ge-btn ge-btn-primary"
                >
                  前往 GitHub Issues 提交报错
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  data-testid="error-copy-button"
                  className="ge-btn"
                >
                  {copied ? '已复制完整报错' : '复制完整报错信息'}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  data-testid="error-download-button"
                  className="ge-btn"
                >
                  {downloadState === 'downloaded' ? '重新下载报错日志' : '下载报错日志'}
                </button>
              </div>

              <div className="ge-report-bar">
                <strong>完整报错信息（可直接全选复制）</strong>
                <span className="ge-report-meta">
                  {details.name}
                  {details.digest ? ` · digest: ${details.digest}` : ''}
                </span>
              </div>
              <pre className="ge-pre" data-testid="error-report-text">
                {fullReport}
              </pre>
            </section>
          </div>
        </main>
      </body>
    </html>
  );
}
