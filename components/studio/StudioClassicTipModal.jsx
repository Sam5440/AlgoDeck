'use client';

import { useEffect } from 'react';
import { ArrowRight, BellOff, LayoutGrid, Settings, X } from 'lucide-react';

import { useSettings } from '@/components/settings';
import { Button } from '@/components/ui/button';

/**
 * Studio 工作台打开提示：告知用户如何在右上角或设置中切回旧版经典布局。
 * 由 StudioProvider 按设备本地次数限制控制是否挂载。
 */
export default function StudioClassicTipModal({ onClose, onDismissPermanently }) {
  const { setSettings } = useSettings();

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const switchToClassic = () => {
    setSettings({ uiLayout: 'classic' });
    onClose();
  };

  return (
    <div
      data-studio-classic-tip="true"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ac-studio-classic-tip-title"
        aria-describedby="ac-studio-classic-tip-desc"
        className="bg-card text-card-foreground border-border flex max-h-[88dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-[12px] border shadow-2xl"
      >
        <header className="border-border flex items-start justify-between gap-3 border-b px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="bg-primary/12 text-primary inline-flex size-7 shrink-0 items-center justify-center rounded-[6px]">
              <LayoutGrid className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 id="ac-studio-classic-tip-title" className="truncate text-[15px] font-semibold tracking-tight">
                欢迎使用 Studio 工作台
              </h2>
              <p className="text-muted-foreground text-[11px]">可随时一键切换回旧版普通阅读模式</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭工作台提示"
            className="text-muted-foreground hover:bg-accent hover:text-foreground inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] transition-colors"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 text-[13px] leading-relaxed">
          <p id="ac-studio-classic-tip-desc">
            当前页面是默认的「工作台」多面板布局。如果想回到旧版普通阅读模式，可以点击右上角布局切换里的
            <span className="text-foreground font-semibold">「经典」</span>，或者：
          </p>

          <div className="bg-muted/50 border-border flex items-center justify-between gap-3 rounded-[8px] border px-3 py-2.5">
            <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <Settings className="size-3.5 shrink-0" />
              设置 → 外观 → 全站界面布局
            </span>
            <span className="bg-background border-border inline-flex shrink-0 items-center gap-0.5 rounded-[6px] border p-[2px] text-[11px] font-medium">
              <span className="text-muted-foreground px-2 py-0.5">工作台</span>
              <span className="bg-primary text-primary-foreground rounded-[4px] px-2 py-0.5">经典</span>
            </span>
          </div>

          <p className="text-muted-foreground text-xs">
            切换布局后，代码草稿、题面设置与 AI 对话都会保留，之后也能随时再切回工作台。
          </p>
          <p className="text-muted-foreground text-[11px]">
            本提示在当前设备最多显示 10 次；点击「以后不再提醒」后将不再弹出。
          </p>
        </div>

        <footer className="border-border flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
          <button
            type="button"
            onClick={onDismissPermanently}
            data-studio-classic-tip-dismiss="true"
            className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-xs transition-colors"
          >
            <BellOff className="size-3.5" />
            以后不再提醒
          </button>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Button type="button" variant="outline" size="sm" className="h-8" onClick={onClose} data-studio-classic-tip-close="true">
              我知道了
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8"
              onClick={switchToClassic}
              data-studio-classic-tip-switch="true"
            >
              切到经典布局
              <ArrowRight className="size-3.5" />
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
