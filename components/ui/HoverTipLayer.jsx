'use client';

/**
 * 轻量的全局悬停提示层：为带 title / data-tip 的按钮提供即时、主题化的功能名称。
 *
 * - 浏览器原生 title 提示延迟较长、样式不可控，而且容易被 overflow:hidden 裁掉；
 *   这里监听按钮悬停/聚焦，在视口根（含全屏元素）用 Portal 渲染一个固定定位的
 *   role="tooltip" 浮层；
 * - 顶部工具栏按钮下方显示，底部状态栏/浮钮上方显示；
 * - 保留原始 title 属性（可访问性与既有测试选择器仍可用），悬停时即时展示主题化提示。
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const SELECTOR = '[data-tip], button[title], [role="button"][title]';

function readTip(el) {
  if (!(el instanceof Element)) return null;
  const node = el.closest(SELECTOR);
  if (!node) return null;
  if (node.disabled || node.getAttribute('aria-disabled') === 'true') return null;
  const text = (node.getAttribute('data-tip') || node.getAttribute('title') || '').trim();
  return text ? { node, text } : null;
}

function place(node) {
  const rect = node.getBoundingClientRect();
  const above = rect.top > 72;
  return {
    left: Math.max(56, Math.min(window.innerWidth - 56, rect.left + rect.width / 2)),
    top: above ? rect.top - 8 : rect.bottom + 8,
    placement: above ? 'above' : 'below',
  };
}

export default function HoverTipLayer() {
  const [tip, setTip] = useState(null);
  const activeRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    const clearTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };

    const hide = () => {
      clearTimer();
      activeRef.current = null;
      setTip(null);
    };

    const show = (node, text) => {
      if (activeRef.current === node && tip) return;
      activeRef.current = node;
      setTip({ text, ...place(node) });
    };

    const schedule = (candidate) => {
      clearTimer();
      if (!candidate) return;
      timerRef.current = setTimeout(() => {
        const current = readTip(candidate.node);
        if (current) show(current.node, current.text);
      }, 60);
    };

    const onOver = (event) => {
      const candidate = readTip(event.target);
      if (!candidate) return;
      if (activeRef.current?.contains?.(event.target) && activeRef.current === candidate.node) {
        setTip((prev) => (prev ? { ...prev, ...place(candidate.node) } : prev));
        return;
      }
      if (activeRef.current === candidate.node) return;
      schedule(candidate);
    };

    const onOut = (event) => {
      const active = activeRef.current;
      if (!active) return;
      const next = event.relatedTarget;
      if (next instanceof Node && active.contains(next)) return;
      if (next instanceof Node && active === next) return;
      hide();
    };

    const onFocusIn = (event) => {
      if (!(event.target instanceof Element)) return;
      const candidate = readTip(event.target);
      if (!candidate) return;
      clearTimer();
      show(candidate.node, candidate.text);
    };

    const onFocusOut = (event) => {
      const active = activeRef.current;
      if (!active) return;
      const next = event.relatedTarget;
      if (next instanceof Node && active.contains(next)) return;
      hide();
    };

    const onScroll = () => {
      const active = activeRef.current;
      if (!active) return;
      setTip((prev) => (prev ? { ...prev, ...place(active) } : prev));
    };

    const onDown = () => hide();
    const onResize = () => hide();
    const onBlur = () => hide();

    document.addEventListener('pointerover', onOver, true);
    document.addEventListener('pointerout', onOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    return () => {
      clearTimer();
      hide();
      document.removeEventListener('pointerover', onOver, true);
      document.removeEventListener('pointerout', onOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!tip || typeof document === 'undefined') return null;
  const host = document.fullscreenElement || document.body;
  return createPortal(
    <div
      role="tooltip"
      data-hover-tip=""
      className="bg-popover text-popover-foreground border-border pointer-events-none fixed z-[120] w-max max-w-[min(280px,calc(100vw-16px))] rounded-md border px-2 py-1 text-[11px] leading-4 font-medium shadow-lg"
      style={{
        left: tip.left,
        top: tip.top,
        transform: `translate(-50%, ${tip.placement === 'above' ? '-100%' : '0'})`,
      }}
    >
      {tip.text}
    </div>,
    host,
  );
}
