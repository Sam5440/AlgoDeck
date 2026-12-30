import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import {
  AUTO_DOWNLOAD_STORAGE_KEY,
  GITHUB_NEW_ISSUE_URL,
  buildErrorIssueUrl,
  buildErrorLogFilename,
  buildErrorReport,
  buildErrorSignature,
  claimAutoDownload,
  copyErrorReportText,
  extractErrorDetails,
  sanitizeErrorUrl,
  triggerErrorLogDownload,
} from '../lib/error-report.mjs';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

describe('sanitizeErrorUrl', () => {
  test('剥离私有题密码与模拟赛分享 hash，并脱敏敏感查询参数', () => {
    assert.equal(
      sanitizeErrorUrl('https://ac.yslsy.top/contests/private/c1/problems/A#p=my-secret-pass'),
      'https://ac.yslsy.top/contests/private/c1/problems/A',
    );
    assert.equal(
      sanitizeErrorUrl('https://ac.yslsy.top/contests/sim/s1#data=eyJ0aXRsZSI6InRlc3QifQ'),
      'https://ac.yslsy.top/contests/sim/s1',
    );
    assert.equal(
      sanitizeErrorUrl('https://ac.yslsy.top/problems/codeforces/2301A?lang=zh&apiKey=sk-123&token=abc#frag'),
      'https://ac.yslsy.top/problems/codeforces/2301A?lang=zh&apiKey=%5BREDACTED%5D&token=%5BREDACTED%5D',
    );
  });

  test('相对路径与空值容错', () => {
    assert.equal(sanitizeErrorUrl('/problems/codeforces/2301A#top'), '/problems/codeforces/2301A');
    assert.equal(sanitizeErrorUrl('/path?auth=xyz&page=2#hash'), '/path?auth=%5BREDACTED%5D&page=2');
    assert.equal(sanitizeErrorUrl(''), '');
    assert.equal(sanitizeErrorUrl(null), '');
  });
});

describe('extractErrorDetails', () => {
  test('提取 Error 名称、消息、digest、完整堆栈、componentStack、cause 链与扩展字段', () => {
    const rootCause = new TypeError('底层空指针');
    const err = new ReferenceError('useSettings is not defined', { cause: rootCause });
    err.digest = 'DIGEST-42';
    err.componentStack = '\n    at CodeEditor\n    at ProblemIdeHost';
    err.statusCode = 500;

    const details = extractErrorDetails(err);
    assert.equal(details.name, 'ReferenceError');
    assert.equal(details.message, 'useSettings is not defined');
    assert.equal(details.digest, 'DIGEST-42');
    assert.match(details.stack, /ReferenceError: useSettings is not defined/);
    assert.match(details.componentStack, /CodeEditor/);
    assert.equal(details.causes.length, 1);
    assert.equal(details.causes[0].name, 'TypeError');
    assert.equal(details.causes[0].message, '底层空指针');
    assert.match(details.extra, /"statusCode": 500/);
  });

  test('循环 cause 与非 Error 值不会抛错', () => {
    const a = new Error('loop-a');
    const b = new Error('loop-b', { cause: a });
    a.cause = b;
    const details = extractErrorDetails(a);
    assert.ok(details.causes.some((c) => c.name === 'CircularCause'));

    assert.equal(extractErrorDetails('boom').message, 'boom');
    assert.equal(extractErrorDetails(null).name, 'Error');
    assert.equal(extractErrorDetails(404).message, '404');
  });
});

describe('buildErrorLogFilename / buildErrorReport / buildErrorIssueUrl', () => {
  test('生成跨平台安全的 .log 文件名', () => {
    const dt = new Date('2026-12-30T05:33:47.000Z');
    assert.equal(buildErrorLogFilename(dt, 'app/error.jsx'), 'ac-error-20261230-053347Z.log');
    assert.equal(buildErrorLogFilename(dt, 'app/global-error.jsx'), 'ac-global-error-20261230-053347Z.log');
  });

  test('完整报错日志包含堆栈、构建号、脱敏链接、GitHub Issues 提示与隐私说明', () => {
    const err = new ReferenceError('useSettings is not defined');
    err.digest = '987654';
    const report = buildErrorReport({
      error: err,
      boundary: 'app/global-error.jsx',
      kind: 'unknown',
      url: 'https://ac.yslsy.top/problems/codeforces/2301A#p=secret',
      localBuild: 'build-local-1',
      onlineBuild: 'build-online-1',
      offline: false,
      userAgent: 'TestBrowser/1.0',
      viewport: '1440x900 (DPR 2)',
      theme: 'light',
      timestamp: '2026-12-30T05:33:47.000Z',
    });

    assert.ok(report.includes(GITHUB_NEW_ISSUE_URL));
    assert.ok(report.includes('ReferenceError'));
    assert.ok(report.includes('useSettings is not defined'));
    assert.ok(report.includes('987654'));
    assert.ok(report.includes('https://ac.yslsy.top/problems/codeforces/2301A'));
    assert.ok(!report.includes('secret'), '日志不得包含 URL hash 中的密码');
    assert.ok(report.includes('build-local-1'));
    assert.ok(report.includes('TestBrowser/1.0'));
  });

  test('GitHub Issue 预填链接指向仓库新建 Issue，并截断超长堆栈避免 URL 超限', () => {
    const hugeStack = `ReferenceError: boom\n${'    at fn (chunk.js:1:1)\n'.repeat(400)}`;
    const err = new ReferenceError('boom');
    err.stack = hugeStack;

    const issueUrl = buildErrorIssueUrl({
      error: err,
      boundary: 'app/error.jsx',
      kind: 'unknown',
      url: 'https://ac.yslsy.top/problems/codeforces/2301A#p=secret',
      localBuild: 'b1',
      onlineBuild: 'b1',
      offline: false,
      userAgent: 'UA',
      viewport: '390x844 (DPR 3)',
      timestamp: '2026-12-30T05:33:47.000Z',
    });

    const parsed = new URL(issueUrl);
    assert.equal(parsed.origin + parsed.pathname, GITHUB_NEW_ISSUE_URL);
    assert.equal(parsed.searchParams.get('title'), '[页面报错] ReferenceError: boom (/problems/codeforces/2301A)');
    const body = parsed.searchParams.get('body') || '';
    assert.ok(body.includes('https://ac.yslsy.top/problems/codeforces/2301A'));
    assert.ok(!body.includes('secret'));
    assert.ok(body.includes('已截断'));
    assert.ok(body.length <= 4200, `body length too large: ${body.length}`);
  });
});

describe('claimAutoDownload / triggerErrorLogDownload / copyErrorReportText', () => {
  test('同一错误签名在去重窗口内只自动下载一次，过期后允许再次自动下载', () => {
    const storage = memoryStorage();
    const mem = new Set();
    const sig = buildErrorSignature(extractErrorDetails(new Error('boom')), 'https://ac.yslsy.top/problems/codeforces/2301A', 'app/global-error.jsx');

    assert.equal(claimAutoDownload(sig, { storage, memory: mem, now: 1000 }), true);
    assert.equal(claimAutoDownload(sig, { storage, memory: mem, now: 1500 }), false);
    // 模拟新页面重载（清空内存 Set），仍在 5 分钟 sessionStorage 去重窗口内
    const freshMem = new Set();
    assert.equal(claimAutoDownload(sig, { storage, memory: freshMem, now: 60_000 }), false);
    // 超过 5 分钟后再次出错允许重新自动下载
    const laterMem = new Set();
    assert.equal(claimAutoDownload(sig, { storage, memory: laterMem, now: 400_000 }), true);
    assert.ok(storage.getItem(AUTO_DOWNLOAD_STORAGE_KEY));
  });

  test('triggerErrorLogDownload 创建 Blob 并点击下载链接，稍后释放 URL', () => {
    let clicked = false;
    let removed = false;
    let revoked = '';
    const scheduled = [];
    const anchor = {
      href: '',
      download: '',
      rel: '',
      style: {},
      click() { clicked = true; },
      remove() { removed = true; },
    };
    const fakeEnv = {
      Blob: class FakeBlob {
        constructor(parts, opts) {
          this.parts = parts;
          this.opts = opts;
        }
      },
      URL: {
        createObjectURL() { return 'blob:fake-log'; },
        revokeObjectURL(u) { revoked = u; },
      },
      document: {
        createElement(tag) {
          assert.equal(tag, 'a');
          return anchor;
        },
        body: {
          appendChild(node) { assert.equal(node, anchor); },
        },
      },
      setTimeout(fn) {
        scheduled.push(fn);
        return 1;
      },
    };

    const res = triggerErrorLogDownload('hello log', 'ac-error-test.log', fakeEnv);
    assert.equal(res.ok, true);
    assert.equal(anchor.download, 'ac-error-test.log');
    assert.equal(anchor.href, 'blob:fake-log');
    assert.equal(clicked, true);
    assert.equal(removed, true);
    assert.equal(scheduled.length, 1);
    scheduled[0]();
    assert.equal(revoked, 'blob:fake-log');
  });

  test('copyErrorReportText 优先 Clipboard API，失败时降级 execCommand', async () => {
    let copied = '';
    const ok1 = await copyErrorReportText('full report', {
      navigator: {
        clipboard: {
          async writeText(val) { copied = val; },
        },
      },
    });
    assert.equal(ok1, true);
    assert.equal(copied, 'full report');

    let selected = false;
    let execCalled = false;
    const ta = {
      value: '',
      style: {},
      setAttribute() {},
      focus() {},
      select() { selected = true; },
      remove() {},
    };
    const ok2 = await copyErrorReportText('fallback report', {
      navigator: {
        clipboard: {
          async writeText() { throw new Error('denied'); },
        },
      },
      document: {
        createElement() { return ta; },
        body: { appendChild() {} },
        execCommand(cmd) {
          execCalled = cmd === 'copy';
          return true;
        },
      },
    });
    assert.equal(ok2, true);
    assert.equal(selected, true);
    assert.equal(execCalled, true);
    assert.equal(ta.value, 'fallback report');
  });
});

describe('错误边界接线守卫（app/error.jsx 与 app/global-error.jsx）', () => {
  for (const rel of ['app/error.jsx', 'app/global-error.jsx']) {
    test(`${rel} 完整接入报错展示、复制、自动下载与 GitHub Issues 反馈`, () => {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      assert.match(src, /@\/lib\/error-report\.mjs/);
      assert.match(src, /buildErrorReport/);
      assert.match(src, /buildErrorIssueUrl/);
      assert.match(src, /claimAutoDownload/);
      assert.match(src, /triggerErrorLogDownload/);
      assert.match(src, /copyErrorReportText/);
      assert.match(src, /GitHub Issues/);
      assert.match(src, /data-testid="error-report-text"/);
      assert.doesNotMatch(src, /<details\b/, '完整报错信息应默认直接可见，不得折叠隐藏');
    });
  }
});
