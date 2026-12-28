'use client';

/**
 * 题目页 AI 对话入口：与左下角「题面语言」共用同一条左侧悬浮栏。
 *
 * 按钮根据当前题目的 AI 对话状态切换颜色与图标：
 *   - idle：常态（紫蓝渐变）；
 *   - generating：当前题目正在生成回复（蓝色 + 旋转指示）；
 *   - unread：回复已完成但用户尚未打开查看（绿色 + 未读角标）。
 * 其它题目仍在后台生成时保留小圆点/文案；对话面板仍是独立浮窗，
 * 可在设置 →「AI 对话」中关闭入口。面板首次点开时才加载。
 */

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, LoaderCircle } from 'lucide-react';

import { useSettings } from '@/components/settings';
import { chatClient } from '@/lib/chat-worker-client';
import { baseChatScope, chatSourceOf } from '@/lib/chat-store';
// 对话面板（~950 行 + markdown 渲染）首次点开时才加载，减小题目页首包与水合开销
const ChatPanel = dynamic(() => import('./ChatPanel'), { ssr: false });

export default function AiFab({ problem }) {
  const { settings } = useSettings();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [slot, setSlot] = useState(null);
  const [initialSource, setInitialSource] = useState(null);
  const [activity, setActivity] = useState({ runningScopes: [], unreadScopes: [] });
  useEffect(() => setInteractive(true), []);

  const problemScope = problem?.id ? String(problem.id) : 'global';
  const matchesProblem = (scope) => baseChatScope(scope) === problemScope;

  // 左侧语言浮栏挂载出 slot 后把按钮 portal 进去；首次挂载先后顺序不定，重试监听一次就绪事件。
  useEffect(() => {
    const find = () => {
      const next = document.getElementById('lang-fab-ai-slot');
      setSlot((prev) => (prev === next ? prev : next));
    };
    find();
    window.addEventListener('ac-lang-fab-ready', find);
    const raf = requestAnimationFrame(find);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('ac-lang-fab-ready', find);
    };
  }, []);

  // 引擎常驻，跨路由仍可观测其它题目的生成/未读状态。
  useEffect(
    () =>
      chatClient.subscribeActivity((payload) => {
        setActivity({
          runningScopes: Array.isArray(payload?.runningScopes) ? payload.runningScopes : [],
          unreadScopes: Array.isArray(payload?.unreadScopes) ? payload.unreadScopes : [],
        });
      }),
    [problemScope],
  );

  if (settings.chat?.floatingButton === false) return null;

  const generating = activity.runningScopes.some(matchesProblem);
  const unread = !generating && activity.unreadScopes.some(matchesProblem);
  const bgCount = activity.runningScopes.filter((scope) => !matchesProblem(scope)).length;
  const focusedScope =
    activity.runningScopes.find(matchesProblem) || activity.unreadScopes.find(matchesProblem);
  const state = generating ? 'generating' : unread ? 'unread' : 'idle';

  const tip =
    state === 'generating'
      ? bgCount
        ? `AI 对话：正在生成回复（另有 ${bgCount} 个对话在后台生成中）`
        : 'AI 对话：正在生成回复…'
      : state === 'unread'
        ? 'AI 对话：回复已完成，点击查看未读内容'
        : bgCount
          ? `AI 对话（另有 ${bgCount} 个对话在后台生成中）`
          : 'AI 对话（基于本题与当前代码）';

  const ariaLabel =
    state === 'generating'
      ? bgCount
        ? `AI 对话（正在生成回复，另有 ${bgCount} 个对话在后台生成）`
        : 'AI 对话（正在生成回复）'
      : state === 'unread'
        ? 'AI 对话（有新回复未查看）'
        : bgCount
          ? `AI 对话（另有 ${bgCount} 个对话在后台生成）`
          : 'AI 对话';

  const tone =
    state === 'generating'
      ? 'border-sky-300/70 bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sky-500/35 dark:border-sky-400/40'
      : state === 'unread'
        ? 'border-emerald-300/70 bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-emerald-500/35 dark:border-emerald-400/40'
        : 'border-violet-300/70 bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-violet-500/30 dark:border-violet-400/40';

  const button = (
    <button
      type="button"
      disabled={!interactive}
      onClick={() => {
        setInitialSource(chatSourceOf(focusedScope) || null);
        setLoaded(true);
        setOpen(true);
      }}
      onPointerEnter={() => import('./ChatPanel')}
      data-ai-state={state}
      data-ai-unread={unread ? 'true' : 'false'}
      aria-label={ariaLabel}
      title={tip}
      data-tip={tip}
      className={`relative flex size-10 items-center justify-center rounded-full border shadow-lg transition-all hover:scale-105 active:scale-95 ${tone} ${
        generating ? 'motion-safe:animate-pulse' : ''
      }`}
    >
      <Bot className="size-[19px]" strokeWidth={1.8} />
      {generating && (
        <span
          aria-hidden="true"
          data-ai-spinner=""
          className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full border-2 border-background bg-sky-600 text-white"
        >
          <LoaderCircle className="size-2.5 motion-safe:animate-spin" strokeWidth={2.5} />
        </span>
      )}
      {unread && (
        <span
          aria-hidden="true"
          data-ai-unread-dot=""
          className="absolute -top-0.5 -right-0.5 size-3.5 rounded-full border-2 border-background bg-amber-400 shadow-sm"
        />
      )}
      {!generating && !unread && bgCount > 0 && (
        <span
          aria-hidden="true"
          data-ai-bg-dot=""
          className="absolute top-0.5 right-0.5 size-3 animate-pulse rounded-full border-2 border-background bg-emerald-400"
        />
      )}
    </button>
  );

  return (
    <>
      {slot ? createPortal(button, slot) : null}
      {loaded && (
        <ChatPanel
          problem={problem}
          open={open}
          initialSource={initialSource}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
