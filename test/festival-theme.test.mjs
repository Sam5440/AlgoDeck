import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  DEFAULT_FESTIVAL_EFFECTS,
  DEFAULT_FESTIVAL_THEME,
  FESTIVAL_EFFECT_OPTIONS,
  FESTIVAL_THEME_OPTIONS,
  isNewYearFestivalActive,
  normalizeFestivalEffects,
  normalizeFestivalTheme,
} from '../lib/festival-theme.mjs';
import { importAllSettings } from '../lib/settings-io.js';

describe('元旦动效主题配置归一化', () => {
  test('默认开启元旦动效主题与完整动效', () => {
    assert.equal(DEFAULT_FESTIVAL_THEME, 'newyear');
    assert.equal(DEFAULT_FESTIVAL_EFFECTS, 'full');
    assert.equal(normalizeFestivalTheme(undefined), 'newyear');
    assert.equal(normalizeFestivalTheme(null), 'newyear');
    assert.equal(normalizeFestivalTheme(''), 'newyear');
    assert.equal(normalizeFestivalTheme('unknown-value'), 'newyear');
    assert.equal(normalizeFestivalTheme(true), 'newyear');
    assert.equal(normalizeFestivalEffects(undefined), 'full');
    assert.equal(normalizeFestivalEffects('invalid'), 'full');
  });

  test('显式关闭值与静雅模式可正确归一化', () => {
    assert.equal(normalizeFestivalTheme('off'), 'off');
    assert.equal(normalizeFestivalTheme(false), 'off');
    assert.equal(normalizeFestivalTheme('none'), 'off');
    assert.equal(normalizeFestivalEffects('subtle'), 'subtle');
    assert.equal(normalizeFestivalEffects('minimal'), 'subtle');
    assert.equal(normalizeFestivalEffects('static'), 'subtle');
  });

  test('激活判定与选项元数据完整', () => {
    assert.equal(isNewYearFestivalActive(undefined), true);
    assert.equal(isNewYearFestivalActive({}), true);
    assert.equal(isNewYearFestivalActive({ festivalTheme: 'newyear' }), true);
    assert.equal(isNewYearFestivalActive({ festivalTheme: 'off' }), false);
    assert.equal(isNewYearFestivalActive({ festivalTheme: false }), false);
    assert.deepEqual(FESTIVAL_THEME_OPTIONS.map((o) => o.id), ['newyear', 'off']);
    assert.deepEqual(FESTIVAL_EFFECT_OPTIONS.map((o) => o.id), ['full', 'subtle']);
  });
});

describe('设置导入归一化元旦动效字段', () => {
  test('导入主设置时归一化脏值并保留关闭状态', (context) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const store = new Map();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          setItem: (k, v) => store.set(k, String(v)),
          removeItem: (k) => store.delete(k),
        },
      },
    });
    context.after(() => {
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete globalThis.window;
    });

    const header = { app: 'ac.isam.top', kind: 'settings' };
    importAllSettings({
      ...header,
      items: { 'stmt-settings-v1': { theme: 'studio-light', festivalTheme: 'off', festivalEffects: 'subtle' } },
    });
    const savedOff = JSON.parse(store.get('stmt-settings-v1'));
    assert.equal(savedOff.festivalTheme, 'off');
    assert.equal(savedOff.festivalEffects, 'subtle');

    importAllSettings({
      ...header,
      items: { 'stmt-settings-v1': { theme: 'studio-dark', festivalTheme: 123, festivalEffects: 'broken' } },
    });
    const savedDefault = JSON.parse(store.get('stmt-settings-v1'));
    assert.equal(savedDefault.festivalTheme, 'newyear');
    assert.equal(savedDefault.festivalEffects, 'full');
  });
});
