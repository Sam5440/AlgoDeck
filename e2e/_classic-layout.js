/**
 * 经典解题布局初始化脚本。
 *
 * Studio 工作台已成为默认布局；仍针对旧版题目页/IDE 分栏做回归的脚本
 * 用这个初始化脚本把 uiLayout 固定为 classic，避免默认布局变化让断言失真。
 * 它必须排在测试自身的设置初始化之后，才能与已有设置合并而不是被覆盖。
 */
export function classicLayoutInit() {
  try {
    const key = 'stmt-settings-v1';
    const raw = localStorage.getItem(key);
    const settings = raw ? JSON.parse(raw) : {};
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return;
    settings.uiLayout = 'classic';
    localStorage.setItem(key, JSON.stringify(settings));
    localStorage.setItem('ac-seen-version-v1', '99.99.99');
  } catch {}
}
