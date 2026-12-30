/**
 * 节日主题叠加配置（当前内置：2027 元旦动效主题）。
 *
 * 设计为叠加在任意当前主题（亮色 / 暗色 / 模板 / 自定义主题）之上的节日氛围层：
 * - 'newyear'：默认开启。叠加元旦红金风格 + 顶部灯笼、红鞭炮、轻柔礼花与最右侧齿轮设置灯笼；
 * - 'off'：关闭。恢复当前主题原本的纯净外观，不显示任何节日挂件与粒子。
 */

export const DEFAULT_FESTIVAL_THEME = 'newyear';
export const DEFAULT_FESTIVAL_EFFECTS = 'full';

export const FESTIVAL_THEME_OPTIONS = [
  { id: 'newyear', label: '开启（2027 元旦）' },
  { id: 'off', label: '关闭' },
];

export const FESTIVAL_EFFECT_OPTIONS = [
  { id: 'full', label: '完整动效（含礼花与金箔）' },
  { id: 'subtle', label: '静雅挂饰（仅灯笼与鞭炮）' },
];

/** 归一化节日主题值（容忍缺失、布尔值或脏数据；默认开启元旦动效主题）。 */
export function normalizeFestivalTheme(value) {
  if (value === 'off' || value === false || value === 'none') return 'off';
  return DEFAULT_FESTIVAL_THEME;
}

/** 归一化元旦动效丰富度（'full' 含礼花金箔 | 'subtle' 仅灯笼与鞭炮）。 */
export function normalizeFestivalEffects(value) {
  if (value === 'subtle' || value === 'minimal' || value === 'static') return 'subtle';
  return DEFAULT_FESTIVAL_EFFECTS;
}

/** 当前设置是否开启元旦动效主题。 */
export function isNewYearFestivalActive(settings) {
  return normalizeFestivalTheme(settings?.festivalTheme) === 'newyear';
}
