'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { REWARD_MESSAGE } from '@/domain/reward-zone';

interface ButterflySpec {
  id: string;
  phaseOffset: number;
  orbitSpeed: number;
  radiusXScale: number;
  radiusYScale: number;
  wobbleAmp: number;
  wobbleFreq: number;
  flapFreq: number;
  sizePx: number;
  primary: string;
  secondary: string;
  accent: string;
  clockwise: boolean;
}

const ORBIT_BUTTERFLIES: readonly ButterflySpec[] = [
  {
    id: 'bf-1',
    phaseOffset: 0.25,
    orbitSpeed: 0.56,
    radiusXScale: 1.07,
    radiusYScale: 1.05,
    wobbleAmp: 14,
    wobbleFreq: 1.9,
    flapFreq: 14.5,
    sizePx: 34,
    primary: '#F472B6',
    secondary: '#FCE7F3',
    accent: '#BE185D',
    clockwise: true,
  },
  {
    id: 'bf-2',
    phaseOffset: 1.32,
    orbitSpeed: 0.44,
    radiusXScale: 1.14,
    radiusYScale: 1.12,
    wobbleAmp: 18,
    wobbleFreq: 1.4,
    flapFreq: 12.2,
    sizePx: 30,
    primary: '#EC4899',
    secondary: '#FBCFE8',
    accent: '#FDE68A',
    clockwise: false,
  },
  {
    id: 'bf-3',
    phaseOffset: 2.4,
    orbitSpeed: 0.62,
    radiusXScale: 1.04,
    radiusYScale: 1.14,
    wobbleAmp: 12,
    wobbleFreq: 2.2,
    flapFreq: 16.0,
    sizePx: 28,
    primary: '#F9A8D4',
    secondary: '#FFF1F2',
    accent: '#DB2777',
    clockwise: true,
  },
  {
    id: 'bf-4',
    phaseOffset: 3.55,
    orbitSpeed: 0.49,
    radiusXScale: 1.13,
    radiusYScale: 1.05,
    wobbleAmp: 16,
    wobbleFreq: 1.7,
    flapFreq: 13.4,
    sizePx: 32,
    primary: '#FB7185',
    secondary: '#FFE4E6',
    accent: '#9D174D',
    clockwise: false,
  },
  {
    id: 'bf-5',
    phaseOffset: 4.65,
    orbitSpeed: 0.52,
    radiusXScale: 1.09,
    radiusYScale: 1.16,
    wobbleAmp: 15,
    wobbleFreq: 2.0,
    flapFreq: 15.2,
    sizePx: 26,
    primary: '#E879F9',
    secondary: '#FAE8FF',
    accent: '#BE185D',
    clockwise: true,
  },
  {
    id: 'bf-6',
    phaseOffset: 5.55,
    orbitSpeed: 0.41,
    radiusXScale: 1.15,
    radiusYScale: 1.09,
    wobbleAmp: 13,
    wobbleFreq: 1.5,
    flapFreq: 11.8,
    sizePx: 29,
    primary: '#F43F5E',
    secondary: '#FBCFE8',
    accent: '#FDF2F8',
    clockwise: false,
  },
];

function SilkBowSvg({
  width = 112,
  height = 64,
  className = '',
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const loopGrad = `bow-loop-${uid}`;
  const tailGrad = `bow-tail-${uid}`;
  const knotGrad = `bow-knot-${uid}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox="-60 -34 120 74"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id={loopGrad} cx="45%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#FCE7F3" />
          <stop offset="52%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#DB2777" />
        </radialGradient>
        <linearGradient id={tailGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#BE185D" />
          <stop offset="55%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#F9A8D4" />
        </linearGradient>
        <linearGradient id={knotGrad} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FBCFE8" />
          <stop offset="55%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#BE185D" />
        </linearGradient>
      </defs>

      {[-1, 1].map((s) => (
        <g key={`tail-${s}`} transform={`scale(${s}, 1)`}>
          <path
            d="M 2 3 C 22 14 35 26 42 36 L 28 29 L 22 38 C 15 26 7 14 0 4 Z"
            fill={`url(#${tailGrad})`}
            stroke="rgba(157,23,77,0.45)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </g>
      ))}

      {[-1, 1].map((s) => (
        <g key={`loop-${s}`} transform={`scale(${s}, 1)`}>
          <path
            d="M 0 0 C 22 -32 56 -22 52 2 C 48 22 18 16 0 4 Z"
            fill={`url(#${loopGrad})`}
            stroke="rgba(190,24,93,0.55)"
            strokeWidth="1.3"
          />
          <path
            d="M 6 1 C 22 -6 35 -3 40 3"
            fill="none"
            stroke="rgba(157,23,77,0.52)"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </g>
      ))}

      <rect
        x="-11"
        y="-10"
        width="22"
        height="20"
        rx="8.5"
        fill={`url(#${knotGrad})`}
        stroke="rgba(157,23,77,0.5)"
        strokeWidth="1.2"
      />
    </svg>
  );
}

function SwallowtailButterflySvg({
  size,
  flapScale,
  primary,
  secondary,
  accent,
}: {
  size: number;
  flapScale: number;
  primary: string;
  secondary: string;
  accent: string;
}) {
  const uid = useId().replace(/:/g, '');
  const wingGrad = `bf-w-${uid}`;

  return (
    <svg width={size} height={size} viewBox="-32 -32 64 64" aria-hidden="true">
      <defs>
        <radialGradient id={wingGrad} cx="40%" cy="35%" r="72%">
          <stop offset="0%" stopColor={secondary} />
          <stop offset="58%" stopColor={primary} />
          <stop offset="100%" stopColor={accent} />
        </radialGradient>
      </defs>

      {[-1, 1].map((s) => (
        <g key={s} transform={`scale(${s * flapScale}, 1)`}>
          <path
            d="M 0 -3 C 9 -30 32 -24 27 -3 C 24 5 9 5 0 2 Z"
            fill={`url(#${wingGrad})`}
            stroke={accent}
            strokeOpacity="0.55"
            strokeWidth="1.1"
          />
          <path
            d="M 0 1 C 18 2 24 18 14 24 C 7 27 2 16 0 8 Z"
            fill={`url(#${wingGrad})`}
            stroke={accent}
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <circle cx="17" cy="-11" r="2.8" fill="rgba(255,255,255,0.85)" />
          <circle cx="11.5" cy="13" r="2.1" fill="rgba(255,255,255,0.75)" />
        </g>
      ))}

      <line
        x1="0"
        y1="-11"
        x2="0"
        y2="13"
        stroke="#500724"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M 0 -10 Q -4 -18 -8 -20 M 0 -10 Q 4 -18 8 -20"
        fill="none"
        stroke="#500724"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Persistent decorated top-of-screen reopen banner that stays pinned at the top
 * once the reward is unlocked (never reveals the location name).
 */
export function RewardTopReopenPill({
  reducedMotion,
  onClick,
}: {
  reducedMotion: boolean;
  onClick: () => void;
}) {
  const [flap, setFlap] = useState(0.92);

  useEffect(() => {
    if (reducedMotion) {
      setFlap(0.92);
      return;
    }
    let rafId = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const sec = (now - t0) / 1000;
      setFlap(0.32 + 0.68 * Math.abs(Math.sin(sec * 8.5)));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [reducedMotion]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open your arrival reward message"
      data-testid="reward-top-reopen-pill"
      className="wl-tactile pointer-events-auto flex min-h-11 w-full items-center gap-2.5 rounded-full border border-[#f472b6] bg-gradient-to-r from-[#fff1f6] via-[#ffe4ef] to-[#fff1f6] px-3 py-1.5 text-left shadow-lg shadow-pink-500/20 dark:from-[#3e192d] dark:via-[#2d1222] dark:to-[#3a172b]"
    >
      <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
        {/* Realistic 3/4 side-angle pink rose spray emblem */}
        <img
          src="/reward/pink-rose-spray.png"
          alt=""
          aria-hidden="true"
          className="h-8 w-8 object-contain drop-shadow-sm"
        />
        <SilkBowSvg
          width={18}
          height={11}
          className="absolute -top-1 left-1/2 -translate-x-1/2"
        />
      </span>

      <span className="min-w-0 flex-1">
        <span className="font-script block truncate text-[17px] leading-tight font-bold text-[#831843] dark:text-[#fce7f3]">
          You&apos;re in the right place
        </span>
        <span className="block truncate text-[11px] font-medium text-[#9d174d]/80 dark:text-[#f9a8d4]/80">
          Tap to view your reward
        </span>
      </span>

      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#fbcfe8] px-2.5 py-1 text-[11px] font-extrabold text-[#9d174d] dark:bg-[#ec4899]/25 dark:text-[#fbcfe8]">
        <SwallowtailButterflySvg
          size={18}
          flapScale={flap}
          primary="#EC4899"
          secondary="#FCE7F3"
          accent="#9D174D"
        />
        Open
      </span>
    </button>
  );
}

/**
 * Decorated animated arrival popup with realistic 3/4 side-angle pink garden roses,
 * satin silk bows, refined cursive typography with clear visual hierarchy, an unobstructed
 * close (X) button, and 6 swallowtail butterflies orbiting continuously around the popup.
 */
export function RewardFloralPopup({
  open,
  reducedMotion,
  onDismiss,
}: {
  open: boolean;
  reducedMotion: boolean;
  onDismiss: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [cardDims, setCardDims] = useState({ halfW: 165, halfH: 200 });
  const [timeSec, setTimeSec] = useState(0);

  useEffect(() => {
    if (!open) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([24, 38, 24]);
      } catch {
        // Ignore vibrate block
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onDismiss]);

  useEffect(() => {
    if (!open || !cardRef.current) return;
    const measure = () => {
      if (!cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCardDims({ halfW: rect.width / 2, halfH: rect.height / 2 });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(measure);
    obs.observe(cardRef.current);
    return () => obs.disconnect();
  }, [open]);

  useEffect(() => {
    if (!open || reducedMotion) {
      setTimeSec(0);
      return;
    }
    let rafId = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      setTimeSec((now - t0) / 1000);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, reducedMotion]);

  if (!open) return null;

  const t = reducedMotion ? 0 : timeSec;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Special arrival reward"
      data-testid="reward-floral-popup"
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#190813]/65 p-6 backdrop-blur-[3px]"
    >
      {/* Soft romantic pink radial halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, rgba(244,114,182,0.36) 0%, rgba(236,72,153,0.14) 38%, transparent 70%)',
        }}
      />

      {/* Centered card + orbiting flying butterflies stage */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-[348px] flex-col items-center pt-7"
      >
        {/* Top crowning pink satin ribbon bow */}
        <div className="pointer-events-none absolute top-0 left-1/2 z-30 -translate-x-1/2 drop-shadow-md">
          <SilkBowSvg width={114} height={64} />
        </div>

        {/* Main blush-pearl / velvet-plum invitation card */}
        <div
          ref={cardRef}
          className="relative w-full overflow-hidden rounded-[28px] border-[1.75px] border-[#f472b6]/90 bg-gradient-to-b from-[#fffafc] via-[#fff0f5] to-[#ffe4ef] px-7 pt-14 pb-9 text-center shadow-[0_24px_56px_rgba(190,24,93,0.44)] dark:from-[#331426] dark:via-[#260f1d] dark:to-[#1d0b16]"
        >
          {/* Inner delicate hairline frame */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 rounded-[20px] border border-[#f9a8d4]/75 dark:border-[#fbcfe8]/25"
          />

          {/* Top-left realistic 3/4 side-angle pink garden rose spray (top-right kept completely clear for X!) */}
          <img
            src="/reward/pink-rose-spray.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 -left-3 z-10 w-[98px] -rotate-12 object-contain opacity-95 drop-shadow-[0_4px_10px_rgba(80,7,36,0.28)] select-none"
          />

          {/* Bottom-left realistic 3/4 side-angle pink rose spray + dainty satin bow */}
          <img
            src="/reward/pink-rose-spray.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2.5 -left-3 z-10 w-[96px] rotate-6 object-contain drop-shadow-[0_4px_10px_rgba(80,7,36,0.28)] select-none"
          />
          <div className="pointer-events-none absolute bottom-[22px] left-[22px] z-20 -rotate-12 drop-shadow-sm">
            <SilkBowSvg width={28} height={17} />
          </div>

          {/* Bottom-right mirrored realistic 3/4 side-angle pink rose spray + dainty satin bow */}
          <img
            src="/reward/pink-rose-spray.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -right-3 -bottom-2.5 z-10 w-[96px] -scale-x-100 -rotate-6 object-contain drop-shadow-[0_4px_10px_rgba(80,7,36,0.28)] select-none"
          />
          <div className="pointer-events-none absolute right-[22px] bottom-[22px] z-20 rotate-12 drop-shadow-sm">
            <SilkBowSvg width={28} height={17} />
          </div>

          {/* Clean, unobstructed top-right close button (X) seated comfortably inside the frame */}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close reward popup"
            data-testid="reward-close-x"
            className="wl-tactile absolute top-4 right-4 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#f472b6]/70 bg-white/95 text-[#9d174d] shadow-md transition-colors hover:bg-[#ffe4ef] dark:bg-[#4b1c36] dark:text-[#fce7f3] dark:hover:bg-[#5e2343]"
          >
            <X className="h-[18px] w-[18px] stroke-[2.4]" aria-hidden="true" />
          </button>

          {/* Visual Hierarchy: Eyebrow -> Hero Cursive -> Primary Cursive -> Ornament -> Supporting Cursive -> Quiet Action */}
          <div className="relative z-20 flex flex-col items-center">
            {/* Tier 1: Quiet airy eyebrow (zero heavy box competition) */}
            <span className="text-[10.5px] font-semibold tracking-[0.22em] text-[#be185d]/75 uppercase dark:text-[#f9a8d4]/75">
              ✦ &nbsp;Special Arrival&nbsp; ✦
            </span>

            {/* Tier 2 + 3 + 4: Exact verbatim message structured with graceful cursive hierarchy */}
            <div className="mt-3 flex flex-col items-center">
              <span className="sr-only">{REWARD_MESSAGE}</span>
              <span
                aria-hidden="true"
                className="font-script text-[44px] leading-[1.06] font-bold text-[#6b0f36] drop-shadow-[0_2px_10px_rgba(244,114,182,0.32)] dark:text-[#fff7fa]"
              >
                welcome
              </span>
              <span
                aria-hidden="true"
                className="font-script mt-1.5 text-[27px] leading-[1.22] font-semibold text-[#831843] dark:text-[#fce7f3]"
              >
                you are in the right place
              </span>

              {/* Delicate rose-gold ornament divider */}
              <div
                aria-hidden="true"
                className="my-3.5 flex items-center gap-2.5 text-[#f472b6]/75"
              >
                <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#f472b6]/75" />
                <span className="text-[10px]">✦</span>
                <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#f472b6]/75" />
              </div>

              <span
                aria-hidden="true"
                className="font-script max-w-[235px] text-[22px] leading-[1.38] font-medium text-[#9d174d]/90 dark:text-[#fbcfe8]/92"
              >
                just a bit of time and you shall get ur reward
              </span>
            </div>

            {/* Tier 5: Refined, understated secondary dismiss pill so the cursive message stays the hero */}
            <button
              type="button"
              onClick={onDismiss}
              className="wl-tactile mt-7 inline-flex min-h-10 items-center justify-center rounded-full border border-[#f472b6]/65 bg-[#fce7f3]/85 px-5 py-2 text-xs font-semibold tracking-wide text-[#9d174d] shadow-sm transition-colors hover:bg-[#fbcfe8] dark:bg-[#ec4899]/20 dark:text-[#fce7f3] dark:hover:bg-[#ec4899]/30"
            >
              Keep pinned at top
            </button>
          </div>
        </div>

        {/* Orbiting animated butterflies & rose-gold sparkles flying AROUND the popup */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 z-40 h-0 w-0"
        >
          {Array.from({ length: 12 }).map((_, i) => {
            const ang = (i * 2 * Math.PI) / 12 + t * 0.18;
            const rX = cardDims.halfW + 18 + Math.sin(t * 1.4 + i) * 12;
            const rY = cardDims.halfH + 24 + Math.cos(t * 1.1 + i * 1.7) * 12;
            const x = Math.cos(ang) * rX;
            const y = Math.sin(ang) * rY;
            const op = reducedMotion ? 0.6 : 0.25 + 0.75 * Math.abs(Math.sin(t * 2.6 + i * 0.9));
            return (
              <span
                key={`spark-${i}`}
                style={{
                  transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`,
                  opacity: op,
                  color: i % 2 === 0 ? '#FBCFE8' : '#FDE68A',
                }}
                className="absolute text-xs select-none"
              >
                ✦
              </span>
            );
          })}

          {ORBIT_BUTTERFLIES.map((spec) => {
            const dir = spec.clockwise ? 1 : -1;
            const theta = spec.phaseOffset + dir * t * spec.orbitSpeed;
            const dt = 0.04;
            const thetaNext = spec.phaseOffset + dir * (t + dt) * spec.orbitSpeed;

            const sample = (ang: number, tv: number) => {
              const wobble = Math.sin(tv * spec.wobbleFreq + spec.phaseOffset) * spec.wobbleAmp;
              const rx = cardDims.halfW * spec.radiusXScale + 14 + wobble;
              const ry = cardDims.halfH * spec.radiusYScale + 22 + wobble * 0.85;
              return {
                x: Math.cos(ang) * rx + Math.sin(ang * 2) * 10,
                y: Math.sin(ang) * ry + Math.cos(ang * 2) * 8,
              };
            };

            const pos = sample(theta, t);
            const nextPos = sample(thetaNext, t + dt);
            const headingDeg = reducedMotion
              ? (spec.phaseOffset * 57.3) % 360
              : (Math.atan2(nextPos.y - pos.y, nextPos.x - pos.x) * 180) / Math.PI + 90;
            const flap = reducedMotion
              ? 0.92
              : 0.22 + 0.78 * Math.abs(Math.sin(t * spec.flapFreq + spec.phaseOffset * 2));

            return (
              <div
                key={spec.id}
                style={{
                  transform: `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px) translate(-50%, -50%) rotate(${headingDeg.toFixed(1)}deg)`,
                }}
                className="absolute will-change-transform"
              >
                <SwallowtailButterflySvg
                  size={spec.sizePx}
                  flapScale={flap}
                  primary={spec.primary}
                  secondary={spec.secondary}
                  accent={spec.accent}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
