'use client';

/**
 * 统一 Studio 工作台面板卡片外壳：
 * - 外层 12px 连续圆角 + 内缩 6px 子元素；
 * - 头部标签切换 + 恢复默认尺寸 / 全屏与恢复 / 折叠操作；
 * - 双击标题栏空白处切换全屏，全屏时原位提升不销毁 DOM 与组件状态。
 */

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Maximize2, Minimize2, RotateCcw } from 'lucide-react';

export default function StudioPane({
  paneId,
  tabs = [],
  activeTab,
  onTabChange,
  headerLeft = null,
  extraActions = null,
  subbar = null,
  footer = null,
  fullscreen = false,
  onToggleFullscreen,
  onReset,
  collapseDirection = null, // 'left' | 'right' | 'down' | null
  collapsed = false,
  onToggleCollapse,
  className = '',
  style,
  children,
}) {
  const CollapseIcon =
    collapseDirection === 'left'
      ? ChevronLeft
      : collapseDirection === 'right'
        ? ChevronRight
        : collapsed
          ? ChevronUp
          : ChevronDown;

  return (
    <article
      data-studio-pane={paneId}
      data-fullscreen={fullscreen ? 'true' : undefined}
      className={`studio-pane ${fullscreen ? 'studio-pane-fullscreen' : ''} ${className}`}
      style={style}
    >
      <header
        className="studio-pane-header"
        onDoubleClick={(e) => {
          if (!onToggleFullscreen || e.target.closest('button,a,input,select')) return;
          onToggleFullscreen(paneId);
        }}
      >
        <div className="studio-pane-tabs" role={tabs.length ? 'tablist' : undefined}>
          {headerLeft}
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-active={active ? 'true' : undefined}
                data-studio-tab={tab.id}
                onClick={() => onTabChange?.(tab.id)}
                className="studio-tab-btn"
              >
                {Icon ? <Icon className={`size-3.5 shrink-0 ${tab.iconClass || ''}`} /> : null}
                <span>{tab.label}</span>
                {tab.badge != null && tab.badge !== '' ? (
                  <span className="bg-muted text-muted-foreground rounded-full px-1.5 text-[10px] font-semibold tabular-nums">
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {extraActions}
          {onReset && (
            <button
              type="button"
              data-studio-reset={paneId}
              onClick={() => onReset(paneId)}
              title="恢复该模块默认尺寸"
              aria-label={`恢复${paneId}默认尺寸`}
              className="studio-act-btn"
            >
              <RotateCcw className="size-3.5" />
            </button>
          )}
          {onToggleFullscreen && (
            <button
              type="button"
              data-studio-fullscreen={paneId}
              data-active={fullscreen ? 'true' : undefined}
              onClick={(e) => onToggleFullscreen(paneId, e.currentTarget)}
              title={fullscreen ? '恢复模块大小（Esc）' : '全屏展开该模块（双击标题栏也可切换）'}
              aria-label={fullscreen ? `恢复${paneId}大小` : `全屏${paneId}`}
              className="studio-act-btn"
            >
              {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
          )}
          {collapseDirection && onToggleCollapse && (
            <button
              type="button"
              data-studio-collapse={paneId}
              onClick={onToggleCollapse}
              title={collapsed ? '展开面板' : '折叠面板'}
              aria-label={collapsed ? `展开${paneId}` : `折叠${paneId}`}
              className="studio-act-btn"
            >
              <CollapseIcon className="size-3.5" />
            </button>
          )}
        </div>
      </header>

      {!collapsed && subbar}
      {!collapsed && <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{children}</div>}
      {!collapsed && footer}
    </article>
  );
}
