import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  LENS_STABLE_MS,
  buildErrorLensEntries,
  filterStableLensEntries,
  normalizeLensSeverity,
  sanitizeLensMessage,
} from '../lib/compiler/diagnostics-lens.mjs';

describe('Error Lens 诊断聚合', () => {
  test('归一化错误、警告与提示级别', () => {
    assert.equal(normalizeLensSeverity('error'), 'error');
    assert.equal(normalizeLensSeverity('fatal'), 'error');
    assert.equal(normalizeLensSeverity('warning'), 'warning');
    assert.equal(normalizeLensSeverity('note'), 'info');
    assert.equal(normalizeLensSeverity('info'), 'info');
    assert.equal(normalizeLensSeverity(undefined), 'info');
  });

  test('清洗多行报错并截断超长文本', () => {
    assert.equal(sanitizeLensMessage('  line1\n\t line2   msg '), 'line1 line2 msg');
    const long = sanitizeLensMessage('a'.repeat(200), 20);
    assert.equal(long.length, 20);
    assert.ok(long.endsWith('…'));
  });

  test('同行多条诊断按最高级别聚合，保留数量角标与完整提示', () => {
    const entries = buildErrorLensEntries(
      [
        { line: 5, severity: 'warning', message: 'unused variable x', source: 'clang' },
        { line: 5, severity: 'error', message: "expected ';' before '}'", source: 'clang' },
        { line: 2, severity: 'note', message: 'previous declaration here' },
      ],
      10,
    );
    assert.equal(entries.length, 2);
    assert.equal(entries[0].line, 2);
    assert.equal(entries[0].severity, 'info');
    assert.equal(entries[0].message, 'previous declaration here');

    assert.equal(entries[1].line, 5);
    assert.equal(entries[1].severity, 'error');
    assert.equal(entries[1].count, 2);
    assert.equal(entries[1].message, "expected ';' before '}' (+1)");
    assert.match(entries[1].fullMessage, /unused variable x/);
    assert.match(entries[1].fullMessage, /expected ';'/);
  });

  test('越界行号钳制并跳过非法项与空消息', () => {
    const entries = buildErrorLensEntries(
      [
        null,
        { line: NaN, severity: 'error', message: 'bad line' },
        { line: 2, severity: 'error', message: '   ' },
        { line: 99, severity: 'warning', message: 'eof warning' },
        { line: 0, severity: 'error', message: 'start error' },
      ],
      6,
    );
    assert.deepEqual(
      entries.map((e) => ({ line: e.line, severity: e.severity, message: e.message })),
      [
        { line: 1, severity: 'error', message: 'start error' },
        { line: 6, severity: 'warning', message: 'eof warning' },
      ],
    );
    assert.deepEqual(buildErrorLensEntries([{ line: 1, severity: 'error', message: 'x' }], 0), []);
  });
});

describe('Error Lens 行级稳定期', () => {
  const entries = [
    { line: 1, severity: 'error', message: 'a' },
    { line: 3, severity: 'warning', message: 'b' },
  ];

  test('最近 3 秒内变化过的行不显示，并返回下一条到期时间', () => {
    const now = 10_000;
    const editedAt = new Map([
      [1, now - 1000],
      [3, now - 4_000],
    ]);
    const { visible, nextAt } = filterStableLensEntries(entries, editedAt, now);
    assert.deepEqual(visible.map((e) => e.line), [3]);
    assert.equal(nextAt, now - 1000 + LENS_STABLE_MS);
    assert.equal(LENS_STABLE_MS, 3000);
  });

  test('没有编辑记录的行视为稳定，立即显示', () => {
    const { visible, nextAt } = filterStableLensEntries(entries, new Map(), 10_000);
    assert.deepEqual(visible.map((e) => e.line), [1, 3]);
    assert.equal(nextAt, null);
  });

  test('所有行都未满稳定期时返回最早的到期时间', () => {
    const now = 5_000;
    const editedAt = (line) => (line === 1 ? now - 2000 : now - 500);
    const { visible, nextAt } = filterStableLensEntries(entries, editedAt, now);
    assert.deepEqual(visible, []);
    assert.equal(nextAt, now + 1000);
  });

  test('稳定期到达边界后显示，空列表安全返回', () => {
    const now = 7_000;
    const editedAt = new Map([[1, now - LENS_STABLE_MS]]);
    const { visible, nextAt } = filterStableLensEntries([entries[0]], editedAt, now);
    assert.deepEqual(visible.map((e) => e.line), [1]);
    assert.equal(nextAt, null);
    assert.deepEqual(filterStableLensEntries([], new Map(), now), { visible: [], nextAt: null });
    assert.deepEqual(filterStableLensEntries(null, new Map(), now), { visible: [], nextAt: null });
  });
});
