'use client';

/**
 * 2027 元旦动效主题层：
 * - 顶部左右屋檐垂挂精美矢量红金灯笼（「元」「旦」「2027」）与喜庆红鞭炮（带火星微闪）
 * - 最右侧垂挂带金色齿轮徽标的专属设置灯笼：点击直达设置页「外观 → 节日主题与元旦动效」关闭或调整
 * - 可选轻柔礼花与鎏金箔片飘落画布（尊重 prefers-reduced-motion、墨水屏模式、后台标签页暂停）
 */

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { useSettings } from '@/components/settings';
import { startNavProgress } from '@/components/NavigationProgress';
import {
  isNewYearFestivalActive,
  normalizeFestivalEffects,
} from '@/lib/festival-theme.mjs';
import { normalizeUiLayout } from '@/lib/studio-layout.mjs';

export const FESTIVAL_FOCUS_EVENT = 'ac-focus-festival-settings';

/** 传统红金宫灯 SVG */
function PalaceLantern({
  label,
  compactText = false,
  width = 56,
  ropeHeight = 14,
  delay = '0s',
  duration = '4.8s',
  idPrefix,
  className = '',
}) {
  const height = Math.round((width / 56) * (96 + ropeHeight));
  const bodyTop = ropeHeight + 10;
  return (
    <div
      className={`ac-ny-pendulum ac-ny-scale-box ${className}`}
      style={{ '--ny-delay': delay, '--ny-dur': duration }}
      aria-hidden="true"
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 56 ${96 + ropeHeight}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id={`${idPrefix}-body`} cx="45%" cy="38%" r="60%">
            <stop offset="0%" stopColor="#ff7354" />
            <stop offset="46%" stopColor="#dc2626" />
            <stop offset="85%" stopColor="#a61320" />
            <stop offset="100%" stopColor="#7a0d17" />
          </radialGradient>
          <linearGradient id={`${idPrefix}-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffe79e" />
            <stop offset="50%" stopColor="#e5a934" />
            <stop offset="100%" stopColor="#b57714" />
          </linearGradient>
          <radialGradient id={`${idPrefix}-glow`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff2b8" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#ff8a3d" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 挂绳与顶部金环 */}
        <line x1="28" y1="0" x2="28" y2={ropeHeight + 3} stroke={`url(#${idPrefix}-gold)`} strokeWidth="2" />
        <circle cx="28" cy={ropeHeight + 5} r="3" stroke={`url(#${idPrefix}-gold)`} strokeWidth="1.6" fill="#9a131f" />

        {/* 上鎏金灯冠 */}
        <rect x="17" y={bodyTop - 3} width="22" height="5.5" rx="2" fill={`url(#${idPrefix}-gold)`} />
        <rect x="15" y={bodyTop + 1.5} width="26" height="2.4" rx="1.2" fill="#f7d27a" />

        {/* 灯笼主身 */}
        <ellipse cx="28" cy={bodyTop + 24} rx="24" ry="21.5" fill={`url(#${idPrefix}-body)`} />
        {/* 内部暖光呼吸 */}
        <ellipse
          cx="28"
          cy={bodyTop + 23}
          rx="16"
          ry="14"
          fill={`url(#${idPrefix}-glow)`}
          className="ac-ny-lantern-glow"
        />

        {/* 金色灯骨曲线 */}
        <ellipse cx="28" cy={bodyTop + 24} rx="15" ry="21.2" stroke="#f7d27a" strokeOpacity="0.52" strokeWidth="1.1" />
        <ellipse cx="28" cy={bodyTop + 24} rx="7.2" ry="21.2" stroke="#f7d27a" strokeOpacity="0.4" strokeWidth="0.95" />
        <ellipse cx="28" cy={bodyTop + 24} rx="24" ry="21.5" stroke="#f7d27a" strokeOpacity="0.45" strokeWidth="1" />

        {/* 正中典雅金字 */}
        <text
          x="28"
          y={bodyTop + (compactText ? 27.5 : 29.5)}
          textAnchor="middle"
          fill="#fff2be"
          fontSize={compactText ? '10.5' : '16'}
          fontWeight="700"
          fontFamily='"Songti SC", "STKaiti", "KaiTi", "Noto Serif SC", Georgia, serif'
          style={{ textShadow: '0 1px 3px rgba(96, 8, 14, 0.7)' }}
        >
          {label}
        </text>

        {/* 下鎏金底座 */}
        <rect x="16" y={bodyTop + 43.5} width="24" height="2.5" rx="1.2" fill="#f7d27a" />
        <rect x="18" y={bodyTop + 45.5} width="20" height="4.8" rx="1.8" fill={`url(#${idPrefix}-gold)`} />

        {/* 底部中国结与金色摇曳流苏 */}
        <g className="ac-ny-tassel" style={{ '--ny-delay': delay, '--ny-dur': duration }}>
          <path d={`M28 ${bodyTop + 50.5} L32 ${bodyTop + 55} L28 ${bodyTop + 59.5} L24 ${bodyTop + 55} Z`} fill="#dc2626" stroke="#f7d27a" strokeWidth="1.1" />
          <circle cx="28" cy={bodyTop + 62.5} r="2.2" fill={`url(#${idPrefix}-gold)`} />
          <line x1="25" y1={bodyTop + 64} x2="23.5" y2={bodyTop + 81} stroke="#f3c55c" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="28" y1={bodyTop + 64.5} x2="28" y2={bodyTop + 84} stroke="#ffe49e" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="31" y1={bodyTop + 64} x2="32.5" y2={bodyTop + 81} stroke="#f3c55c" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}

/** 精致红金鞭炮串 SVG（含顶部福牌 + 错落爆竹 + 底部闪烁引信火星） */
function FirecrackerString({ idPrefix, delay = '0.4s', className = '' }) {
  const crackers = [
    { x: 11, y: 31, rot: -26 },
    { x: 25, y: 35, rot: 26 },
    { x: 10, y: 44, rot: -24 },
    { x: 26, y: 48, rot: 24 },
    { x: 11, y: 57, rot: -25 },
    { x: 25, y: 61, rot: 25 },
    { x: 12, y: 70, rot: -22 },
  ];
  return (
    <div
      className={`ac-ny-firecracker ac-ny-scale-box ${className}`}
      style={{ '--ny-delay': delay }}
      aria-hidden="true"
    >
      <svg width="42" height="106" viewBox="0 0 42 106" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={`${idPrefix}-fc-red`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ff6550" />
            <stop offset="50%" stopColor="#d92027" />
            <stop offset="100%" stopColor="#8e1019" />
          </linearGradient>
          <linearGradient id={`${idPrefix}-fc-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff0ad" />
            <stop offset="100%" stopColor="#d59421" />
          </linearGradient>
        </defs>

        {/* 挂绳与主红编绳 */}
        <line x1="21" y1="0" x2="21" y2="82" stroke="#e5a934" strokeWidth="1.8" />

        {/* 顶部鎏金菱形福牌 */}
        <polygon points="21,8 31,18 21,28 11,18" fill="#c81e2b" stroke={`url(#${idPrefix}-fc-gold)`} strokeWidth="1.6" />
        <text
          x="21"
          y="21.5"
          textAnchor="middle"
          fill="#ffefae"
          fontSize="9.5"
          fontWeight="700"
          fontFamily='"Songti SC", "STKaiti", "Noto Serif SC", serif'
        >
          福
        </text>

        {/* 错落立体红金爆竹 */}
        {crackers.map((c, idx) => (
          <g key={idx} transform={`translate(${c.x}, ${c.y}) rotate(${c.rot})`}>
            <rect x="-3.4" y="-7.5" width="6.8" height="15" rx="2.2" fill={`url(#${idPrefix}-fc-red)`} />
            <rect x="-3.5" y="-5.2" width="7" height="2" fill={`url(#${idPrefix}-fc-gold)`} />
            <rect x="-3.5" y="3.2" width="7" height="2" fill={`url(#${idPrefix}-fc-gold)`} />
          </g>
        ))}

        {/* 底部红结与引信火星 */}
        <path d="M21 80 Q24 86 20 91" stroke="#f7d27a" strokeWidth="1.4" strokeLinecap="round" fill="none" />
        <g className="ac-ny-spark-a">
          <path d="M20 89 L21.4 92.5 L25 94 L21.4 95.5 L20 99 L18.6 95.5 L15 94 L18.6 92.5 Z" fill="#ffe680" />
        </g>
        <g className="ac-ny-spark-b">
          <circle cx="13" cy="96" r="2.1" fill="#ff9d3b" />
          <circle cx="28" cy="91" r="1.7" fill="#ffe999" />
        </g>
        <g className="ac-ny-spark-c">
          <circle cx="26" cy="99" r="1.9" fill="#ff5a3c" />
          <circle cx="16" cy="101" r="1.4" fill="#fff2b2" />
        </g>
      </svg>
    </div>
  );
}

/** 最右侧带金色齿轮的设置灯笼按钮：点击直达设置页关闭元旦动效 */
function GearLanternButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-festival-gear-lantern="true"
      aria-label="元旦动效设置，点击进入设置界面关闭"
      className="ac-ny-gear-trigger ac-ny-scale-box ac-ny-origin-right"
    >
      <span className="ac-ny-gear-tooltip" role="tooltip">
        元旦动效 · 点击去设置关闭
      </span>
      <svg
        width="58"
        height="106"
        viewBox="0 0 58 106"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="ac-ny-gear-lantern-svg"
      >
        <defs>
          <radialGradient id="ac-ny-gear-body" cx="44%" cy="36%" r="62%">
            <stop offset="0%" stopColor="#ff7b52" />
            <stop offset="45%" stopColor="#d9202d" />
            <stop offset="86%" stopColor="#9e111e" />
            <stop offset="100%" stopColor="#720b15" />
          </radialGradient>
          <linearGradient id="ac-ny-gear-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff3bd" />
            <stop offset="50%" stopColor="#ebb13b" />
            <stop offset="100%" stopColor="#b57613" />
          </linearGradient>
          <radialGradient id="ac-ny-gear-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff6c7" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#ff9138" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 键盘焦点光环 */}
        <ellipse
          cx="29"
          cy="45"
          rx="27"
          ry="25"
          stroke="#ffe48f"
          strokeWidth="2.2"
          strokeDasharray="4 3"
          opacity="0"
          className="ac-ny-gear-focus-ring"
        />

        {/* 挂绳与顶部金环 */}
        <line x1="29" y1="0" x2="29" y2="15" stroke="url(#ac-ny-gear-gold)" strokeWidth="2.2" />
        <circle cx="29" cy="17.5" r="3.2" stroke="url(#ac-ny-gear-gold)" strokeWidth="1.6" fill="#9a131f" />

        {/* 上灯冠 */}
        <rect x="18" y="19.5" width="22" height="5.5" rx="2" fill="url(#ac-ny-gear-gold)" />
        <rect x="16" y="24" width="26" height="2.4" rx="1.2" fill="#fae095" />

        {/* 灯身 */}
        <ellipse cx="29" cy="46" rx="24.5" ry="22" fill="url(#ac-ny-gear-body)" />
        <ellipse cx="29" cy="45" rx="17" ry="15" fill="url(#ac-ny-gear-glow)" className="ac-ny-lantern-glow" />
        <ellipse cx="29" cy="46" rx="16.5" ry="21.5" stroke="#fae095" strokeOpacity="0.45" strokeWidth="1" />
        <ellipse cx="29" cy="46" rx="24.5" ry="22" stroke="#fae095" strokeOpacity="0.58" strokeWidth="1.2" />

        {/* 灯身中央醒目金色齿轮徽标 */}
        <g className="ac-ny-gear-wheel">
          <g transform="translate(17 34)">
            <circle cx="12" cy="12" r="3.4" stroke="#fff4c4" strokeWidth="2.2" fill="#9f1220" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
              stroke="#fff4c4"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="rgba(255, 224, 130, 0.2)"
            />
          </g>
        </g>

        {/* 下底座 */}
        <rect x="17" y="66.5" width="24" height="2.4" rx="1.2" fill="#fae095" />
        <rect x="19" y="68.5" width="20" height="4.8" rx="1.8" fill="url(#ac-ny-gear-gold)" />

        {/* 底部中国结与金色流苏 */}
        <g className="ac-ny-tassel" style={{ '--ny-delay': '-1.1s', '--ny-dur': '4.6s' }}>
          <path d="M29 73.5 L33 78 L29 82.5 L25 78 Z" fill="#dc2626" stroke="#fae095" strokeWidth="1.1" />
          <circle cx="29" cy="85.5" r="2.2" fill="url(#ac-ny-gear-gold)" />
          <line x1="26" y1="87" x2="24.5" y2="101" stroke="#f3c55c" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="29" y1="87.5" x2="29" y2="104" stroke="#ffebaa" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="32" y1="87" x2="33.5" y2="101" stroke="#f3c55c" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </svg>
    </button>
  );
}

/** 轻柔元旦氛围画布：低密度飘落金红箔片 + 顶部两侧远景细线礼花 */
function NewYearAmbientCanvas({ active }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active || typeof window === 'undefined') return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return undefined;
    if (document.documentElement.classList.contains('eink')) return undefined;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let paused = document.hidden;

    const confettiColors = ['#e63946', '#f2bd4e', '#f59e0b', '#ff6b6b', '#fde68a'];
    const flakes = [];
    const bursts = [];

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = width < 768 ? 7 : 15;
      while (flakes.length < targetCount) {
        flakes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          w: 3.5 + Math.random() * 4,
          h: 2.2 + Math.random() * 3,
          vy: 0.28 + Math.random() * 0.42,
          vx: (Math.random() - 0.5) * 0.3,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.035,
          swayPhase: Math.random() * Math.PI * 2,
          alpha: 0.22 + Math.random() * 0.32,
          color: confettiColors[Math.floor(Math.random() * confettiColors.length)],
        });
      }
      if (flakes.length > targetCount) flakes.length = targetCount;
    };

    const spawnBurst = () => {
      if (width < 420) return;
      // 尽量在屏幕顶部左右两侧轻柔绽放，避开正中央正文区
      const leftSide = Math.random() < 0.5;
      const cx = leftSide
        ? 44 + Math.random() * Math.max(40, width * 0.18)
        : width - 44 - Math.random() * Math.max(40, width * 0.18);
      const cy = 76 + Math.random() * Math.min(130, height * 0.18);
      const sparks = [];
      const count = 16;
      const palette = ['#f5b942', '#ff6b57', '#fde68a', '#f87171'];
      for (let i = 0; i < count; i++) {
        const theta = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const speed = 0.75 + Math.random() * 1.15;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(theta) * speed,
          vy: Math.sin(theta) * speed,
          life: 1,
          decay: 0.012 + Math.random() * 0.008,
          color: palette[i % palette.length],
        });
      }
      bursts.push(sparks);
    };

    resize();
    let nextBurstAt = performance.now() + 2600;
    let lastTime = performance.now();

    const frame = (now) => {
      if (paused) return;
      const dt = Math.min(32, now - lastTime) / 16.67;
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      // 飘落金红箔片
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.swayPhase += 0.018 * dt;
        f.x += (f.vx + Math.sin(f.swayPhase) * 0.25) * dt;
        f.angle += f.spin * dt;
        if (f.y > height + 16) {
          f.y = -12;
          f.x = Math.random() * width;
        }
        if (f.x < -16) f.x = width + 12;
        if (f.x > width + 16) f.x = -12;

        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = f.color;
        ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.restore();
      }

      // 轻柔远景礼花
      if (now >= nextBurstAt) {
        spawnBurst();
        nextBurstAt = now + 5200 + Math.random() * 3400;
      }

      for (let b = bursts.length - 1; b >= 0; b--) {
        const sparks = bursts[b];
        let alive = 0;
        for (const s of sparks) {
          if (s.life <= 0) continue;
          const prevX = s.x;
          const prevY = s.y;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vx *= 0.985;
          s.vy = s.vy * 0.985 + 0.018 * dt;
          s.life -= s.decay * dt;
          if (s.life <= 0) continue;
          alive++;
          ctx.save();
          ctx.globalAlpha = Math.max(0, s.life * 0.58);
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 1.35;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(s.x, s.y);
          ctx.stroke();
          ctx.restore();
        }
        if (alive === 0) bursts.splice(b, 1);
      }

      raf = window.requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      paused = document.hidden;
      if (!paused) {
        lastTime = performance.now();
        raf = window.requestAnimationFrame(frame);
      } else if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    if (!paused) raf = window.requestAnimationFrame(frame);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active]);

  if (!active) return null;
  return <canvas ref={canvasRef} className="ac-festival-canvas" aria-hidden="true" />;
}

export default function NewYearFestivalLayer() {
  const { settings } = useSettings();
  const pathname = usePathname();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !isNewYearFestivalActive(settings)) return null;

  const uiLayout = normalizeUiLayout(settings?.uiLayout);
  const isProblemPath =
    pathname.startsWith('/problems/') ||
    /^\/contests\/sim\/[^/]+\/problems\/[^/]+\/?$/.test(pathname) ||
    /^\/contests\/private\/[^/]+\/problems\/[^/]+\/?$/.test(pathname);
  const studioProblem = uiLayout === 'studio' && isProblemPath;
  const fullEffects = normalizeFestivalEffects(settings?.festivalEffects) === 'full';

  const handleOpenFestivalSettings = () => {
    if (pathname === '/settings') {
      if (window.location.hash !== '#festival') {
        window.history.replaceState(null, '', '#festival');
      }
      window.dispatchEvent(new CustomEvent(FESTIVAL_FOCUS_EVENT));
      return;
    }
    startNavProgress();
    router.push('/settings#festival');
  };

  return (
    <>
      <NewYearAmbientCanvas active={fullEffects} />
      <div className="ac-festival-root" data-festival-layer="newyear">
        <div className="ac-festival-hang-bar" data-studio={studioProblem ? 'true' : 'false'}>
          {/* 左侧挂饰：大红「元」灯笼 + 错落「旦」灯笼 + 红金「福」鞭炮串 */}
          <div className="ac-festival-cluster ac-festival-cluster-left ac-festival-decor-passive">
            <PalaceLantern
              idPrefix="ac-ny-l1"
              label="元"
              width={50}
              ropeHeight={10}
              delay="0s"
              duration="4.8s"
              className="ac-ny-origin-left"
            />
            <PalaceLantern
              idPrefix="ac-ny-l2"
              label="旦"
              width={42}
              ropeHeight={3}
              delay="-1.6s"
              duration="5.2s"
              className="ac-ny-only-md -ml-1.5"
            />
            <FirecrackerString
              idPrefix="ac-ny-fc-left"
              delay="-0.7s"
              className="ac-ny-only-xl -ml-1.5"
            />
          </div>

          {/* 右侧挂饰：红金鞭炮串 + 「2027」新年灯笼 + 最右侧带齿轮的设置灯笼 */}
          <div className="ac-festival-cluster ac-festival-cluster-right">
            <FirecrackerString
              idPrefix="ac-ny-fc-right"
              delay="-2.1s"
              className="ac-ny-only-xl ac-festival-decor-passive -mr-1.5"
            />
            <PalaceLantern
              idPrefix="ac-ny-r1"
              label="2027"
              compactText
              width={42}
              ropeHeight={4}
              delay="-2.4s"
              duration="5.0s"
              className="ac-ny-only-md ac-festival-decor-passive -mr-1.5"
            />
            <GearLanternButton onClick={handleOpenFestivalSettings} />
          </div>
        </div>
      </div>
    </>
  );
}
