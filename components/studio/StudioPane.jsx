'use client';

/**
 * 统一 Studio 工作台面板卡片外壳：
 * - 外层 12px 连续圆角 + 内缩 6px 子元素；
 * - 标题栏左侧拖拽手柄（GripVertical）或空白区拖动可与其他模块交换整个槽位；
 * - 标签页支持宽度不足时自动双行折行，且每个功能标签均支持独立拖拽重排或跨面板移动；
 * - 内部常驻 `[data-studio-tab-host={paneId}]` 供 `StudioTabPortal` 跨组件无闪烁投影内容；
 * - 双击标题栏空白处切换全屏，全屏时原位提升不销毁 DOM 与组件状态。
 */

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GripVertical,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import { STUDIO_MODULE_LABELS } from '@/lib/studio-layout.mjs';
import {
  startPaneSwapDrag,
  StudioDraggableTabButton,
  useStudioDragPreview,
} from './StudioDrag';

export default function StudioPane({
  paneId,
  slotId = null,
  tabIds = [],
  activeTab = null,
  tabBadges = {},
  onTabChange,
  onMoveTab,
  onSwapModules,
  headerLeft = null,
  extraActions = null,
  subbar = null,
  footer = null,
  fullscreen = false,
  onToggleFullscreen,
  onReset,
  collapseDirection = null, // 'left' | 'right' | 'down' | 'up' | null
  collapsed = false,
  onToggleCollapse,
  enableSwapDrag = true,
  className = '',
  style,
  children,
}) {
  const drag = useStudioDragPreview();
  const isSwapTarget = drag?.kind === 'pane' && drag.targetPane === paneId && drag.sourcePane !== paneId;
  const isTabTarget = drag?.kind === 'tab' && drag.targetPane === paneId;

  const CollapseIcon =
    collapseDirection === 'left'
      ? ChevronLeft
      : collapseDirection === 'right'
        ? ChevronRight
        : collapsed
          ? ChevronUp
          : ChevronDown;

  const paneLabel = STUDIO_MODULE_LABELS[paneId] || paneId;

  return (
    <article
      data-studio-pane={paneId}
      data-studio-slot={slotId || undefined}
      data-fullscreen={fullscreen ? 'true' : undefined}
      data-drop-target={isSwapTarget ? 'true' : undefined}
      data-tab-drop-target={isTabTarget ? 'true' : undefined}
      className={`studio-pane ${fullscreen ? 'studio-pane-fullscreen' : ''} ${className}`}
      style={style}
    >
      <header
        data-studio-pane-header={paneId}
        className="studio-pane-header"
        onPointerDown={(e) => {
          if (!enableSwapDrag || !onSwapModules) return;
          if (e.target.closest('button,a,input,select,[data-studio-draggable-tab]')) return;
          startPaneSwapDrag(e, paneId, onSwapModules);
        }}
        onDoubleClick={(e) => {
          if (!onToggleFullscreen || e.target.closest('button,a,input,select')) return;
          onToggleFullscreen(paneId);
        }}
      >
        {enableSwapDrag && onSwapModules && (
          <button
            type="button"
            data-studio-drag-handle={paneId}
            onPointerDown={(e) => {
              e.stopPropagation();
              startPaneSwapDrag(e, paneId, onSwapModules);
            }}
            title={`拖动「${paneLabel}」到其他模块上以交换位置`}
            aria-label={`拖动交换${paneLabel}模块位置`}
            className="studio-grip-btn self-start"
          >
            <GripVertical className="size-3.5" />
          </button>
        )}
        <div className="studio-pane-tabs" role={tabIds.length ? 'tablist' : undefined}>
          {headerLeft}
          {tabIds.map((tabId) => (
            <StudioDraggableTabButton
              key={tabId}
              tabId={tabId}
              paneId={paneId}
              active={tabId === activeTab}
              badgeInfo={tabBadges?.[tabId] || null}
              drag={drag}
              onActivate={onTabChange}
              onMoveTab={onMoveTab}
            />
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 self-start">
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
      {!collapsed && (
        <div
          data-studio-tab-host={paneId}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {children}
        </div>
      )}
      {!collapsed && footer}

      {isSwapTarget && (
        <div className="studio-drop-overlay">
          <span className="bg-primary text-primary-foreground rounded-[8px] px-3 py-1.5 text-xs font-semibold shadow-md">
            松开以交换：{STUDIO_MODULE_LABELS[drag.sourcePane] || drag.sourcePane} ↔ {paneLabel}
          </span>
        </div>
      )}
    </article>
  );
}
