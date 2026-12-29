'use client';

import { useEffect, useRef, useState } from 'react';
import { Clock, X } from 'lucide-react';
import {
  computeWaitUntilCountdown,
  formatWaitUntilHeading,
  isValidWaitUntilTime,
  REWARD_MESSAGE,
  type RewardLiveConfig,
} from '@/domain/reward-zone';

interface OrbitButterfly3DSpec {
  id: string;
  phaseOffset: number;
  orbitSpeed: number;
  rxScale: number;
  ryScale: number;
  tiltPlaneDeg: number;
  verticalWaveAmp: number;
  verticalWaveFreq: number;
  flapFreq: number;
  sizePx: number;
  clockwise: boolean;
}

const ORBIT_BUTTERFLIES_3D: readonly OrbitButterfly3DSpec[] = [
  {
    id: 'bf-3d-1',
    phaseOffset: 0.35,
    orbitSpeed: 0.54,
    rxScale: 1.18,
    ryScale: 0.72,
    tiltPlaneDeg: 22,
    verticalWaveAmp: 24,
    verticalWaveFreq: 1.4,
    flapFreq: 10.5,
    sizePx: 46,
    clockwise: true,
  },
  {
    id: 'bf-3d-2',
    phaseOffset: 1.48,
    orbitSpeed: 0.43,
    rxScale: 1.24,
    ryScale: 0.86,
    tiltPlaneDeg: -26,
    verticalWaveAmp: 28,
    verticalWaveFreq: 1.1,
    flapFreq: 9.2,
    sizePx: 40,
    clockwise: false,
  },
  {
    id: 'bf-3d-3',
    phaseOffset: 2.55,
    orbitSpeed: 0.61,
    rxScale: 1.12,
    ryScale: 0.96,
    tiltPlaneDeg: 16,
    verticalWaveAmp: 20,
    verticalWaveFreq: 1.8,
    flapFreq: 12.2,
    sizePx: 36,
    clockwise: true,
  },
  {
    id: 'bf-3d-4',
    phaseOffset: 3.68,
    orbitSpeed: 0.48,
    rxScale: 1.26,
    ryScale: 0.78,
    tiltPlaneDeg: -18,
    verticalWaveAmp: 26,
    verticalWaveFreq: 1.5,
    flapFreq: 10.0,
    sizePx: 44,
    clockwise: false,
  },
  {
    id: 'bf-3d-5',
    phaseOffset: 4.78,
    orbitSpeed: 0.52,
    rxScale: 1.16,
    ryScale: 0.92,
    tiltPlaneDeg: 30,
    verticalWaveAmp: 22,
    verticalWaveFreq: 1.6,
    flapFreq: 11.4,
    sizePx: 34,
    clockwise: true,
  },
  {
    id: 'bf-3d-6',
    phaseOffset: 5.65,
    orbitSpeed: 0.39,
    rxScale: 1.22,
    ryScale: 0.82,
    tiltPlaneDeg: -12,
    verticalWaveAmp: 18,
    verticalWaveFreq: 1.3,
    flapFreq: 8.8,
    sizePx: 38,
    clockwise: false,
  },
];

interface Butterfly3DPose {
  x: number;
  y: number;
  zDepth: number; // -1 = directly behind card, +1 = directly in front of card
  scale: number;
  opacity: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  flapDeg: number;
}

function evaluateButterfly3DPose(
  spec: OrbitButterfly3DSpec,
  t: number,
  halfW: number,
  halfH: number,
  reducedMotion: boolean
): Butterfly3DPose {
  const dir = spec.clockwise ? 1 : -1;
  const tiltRad = (spec.tiltPlaneDeg * Math.PI) / 180;

  const sample3D = (tv: number) => {
    const theta = spec.phaseOffset + dir * tv * spec.orbitSpeed;
    const rx = halfW * spec.rxScale + 26;
    const ry = halfH * spec.ryScale + 24;
    const rawX = Math.cos(theta) * rx;
    const rawY =
      Math.sin(theta) * ry * 0.56 + Math.sin(theta * 2) * spec.verticalWaveAmp;
    const z = Math.sin(theta);
    return {
      x: rawX * Math.cos(tiltRad) - rawY * Math.sin(tiltRad),
      y:
        rawX * Math.sin(tiltRad) +
        rawY * Math.cos(tiltRad) +
        Math.sin(tv * spec.verticalWaveFreq + spec.phaseOffset) * 10,
      z,
    };
  };

  const p = sample3D(t);
  const n = sample3D(t + 0.04);

  const headingDeg = reducedMotion
    ? (spec.phaseOffset * 57.3) % 360
    : (Math.atan2(n.y - p.y, n.x - p.x) * 180) / Math.PI + 90;

  const depthFactor = (p.z + 1) * 0.5;
  const scale = 0.72 + depthFactor * 0.48;
  const opacity = p.z < 0 ? 0.78 + depthFactor * 0.22 : 1;

  // Biological asymmetric wingbeat (swift downstroke, graceful floating apex)
  const flapDeg = reducedMotion
    ? 24
    : (() => {
        const w = Math.sin(t * spec.flapFreq + spec.phaseOffset * 2.3);
        const shaped = w >= 0 ? Math.pow(w, 0.72) : -Math.pow(Math.abs(w), 1.25);
        return 25 + shaped * 49;
      })();

  const pitchDeg = reducedMotion
    ? 18
    : Math.max(-28, Math.min(44, 26 + (n.z - p.z) * 260));
  const rollDeg = reducedMotion
    ? 0
    : Math.max(-22, Math.min(22, (n.x - p.x) * 0.55));

  return {
    x: p.x,
    y: p.y,
    zDepth: p.z,
    scale,
    opacity,
    headingDeg,
    pitchDeg,
    rollDeg,
    flapDeg,
  };
}

/**
 * True 3D realistic swallowtail butterfly composed from pixel-aligned botanical PNGs
 * (left wing, right wing, fuzzy body) hinging in 3D space with perspective rotateY wingbeat.
 */
function RealisticButterfly3D({
  sizePx,
  flapDeg,
  headingDeg,
  pitchDeg,
  rollDeg,
  scale = 1,
  opacity = 1,
}: {
  sizePx: number;
  flapDeg: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  scale?: number;
  opacity?: number;
}) {
  const wingW = sizePx * 0.65;
  const bodyW = sizePx * 0.315;
  const totalW = wingW * 2;

  return (
    <div
      style={{
        width: `${totalW}px`,
        height: `${sizePx}px`,
        opacity,
        perspective: '700px',
      }}
      className="relative flex items-center justify-center"
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          transformStyle: 'preserve-3d',
          transform: `scale(${scale.toFixed(3)}) rotateZ(${headingDeg.toFixed(1)}deg) rotateX(${pitchDeg.toFixed(1)}deg) rotateY(${rollDeg.toFixed(1)}deg)`,
        }}
        className="relative will-change-transform"
      >
        {/* Left wing hinged at spine (transform-origin: 100% 50%) */}
        <img
          src="/reward/butterfly-left-wing.png"
          alt=""
          aria-hidden="true"
          style={{
            width: `${wingW}px`,
            height: `${sizePx}px`,
            transformOrigin: '100% 50%',
            transform: `rotateY(${flapDeg.toFixed(1)}deg)`,
          }}
          className="absolute top-0 left-0 object-contain drop-shadow-[0_2px_4px_rgba(80,7,36,0.28)] select-none"
        />
        {/* Right wing hinged at spine (transform-origin: 0% 50%) */}
        <img
          src="/reward/butterfly-right-wing.png"
          alt=""
          aria-hidden="true"
          style={{
            width: `${wingW}px`,
            height: `${sizePx}px`,
            transformOrigin: '0% 50%',
            transform: `rotateY(${(-flapDeg).toFixed(1)}deg)`,
          }}
          className="absolute top-0 right-0 object-contain drop-shadow-[0_2px_4px_rgba(80,7,36,0.28)] select-none"
        />
        {/* Slender fuzzy body + curled antennae at exact centerline */}
        <img
          src="/reward/butterfly-body.png"
          alt=""
          aria-hidden="true"
          style={{
            width: `${bodyW}px`,
            height: `${sizePx}px`,
          }}
          className="absolute top-0 left-1/2 -translate-x-1/2 object-contain select-none"
        />
      </div>
    </div>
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
  const [flapDeg, setFlapDeg] = useState(20);

  useEffect(() => {
    if (reducedMotion) {
      setFlapDeg(20);
      return;
    }
    let rafId = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const sec = (now - t0) / 1000;
      setFlapDeg(22 + Math.sin(sec * 9.0) * 44);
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
      <img
        src="/reward/pink-floral-bow.png"
        alt=""
        aria-hidden="true"
        className="h-8 w-8 shrink-0 object-contain drop-shadow-sm select-none"
      />

      <span className="min-w-0 flex-1">
        <span className="font-script block truncate text-[17px] leading-tight font-bold text-[#831843] dark:text-[#fce7f3]">
          You&apos;re in the right place
        </span>
        <span className="block truncate text-[11px] font-medium text-[#9d174d]/80 dark:text-[#f9a8d4]/80">
          Tap to view your reward
        </span>
      </span>

      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#fbcfe8] px-2.5 py-1 text-[11px] font-extrabold text-[#9d174d] dark:bg-[#ec4899]/25 dark:text-[#fbcfe8]">
        <RealisticButterfly3D
          sizePx={18}
          flapDeg={flapDeg}
          headingDeg={-18}
          pitchDeg={16}
          rollDeg={0}
        />
        Open
      </span>
    </button>
  );
}

/**
 * True 3D animated arrival popup:
 * - 3D floating invitation card with gentle perspective float & physical rim depth
 * - Protruding 3/4 side-angle pink garden roses blooming OUTWARD beyond the card borders
 * - User's exact attached watercolor floral pink silk bow crowning the top edge
 * - 6 realistic 3D wing-flapping butterflies flying BEHIND the card (z < 0) and swooping UP IN FRONT (z >= 0)
 * - Live remote-synced "wait until hh:mm" timer & creator's custom note right beneath the timer
 */
export function RewardFloralPopup({
  open,
  config,
  reducedMotion,
  onDismiss,
}: {
  open: boolean;
  config: RewardLiveConfig;
  reducedMotion: boolean;
  onDismiss: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [cardDims, setCardDims] = useState({ halfW: 162, halfH: 205 });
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

  const poses = ORBIT_BUTTERFLIES_3D.map((spec) => ({
    spec,
    pose: evaluateButterfly3DPose(spec, t, cardDims.halfW, cardDims.halfH, reducedMotion),
  }));
  const backButterflies = poses
    .filter((p) => p.pose.zDepth < 0)
    .sort((a, b) => a.pose.zDepth - b.pose.zDepth);
  const frontButterflies = poses
    .filter((p) => p.pose.zDepth >= 0)
    .sort((a, b) => a.pose.zDepth - b.pose.zDepth);

  const hasTimer = Boolean(config.waitUntil && isValidWaitUntilTime(config.waitUntil));
  const countdownText = hasTimer ? computeWaitUntilCountdown(config.waitUntil) : null;
  const customNote = (config.customText || '').trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Special arrival reward"
      data-testid="reward-floral-popup"
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#38152a]/55 p-7 backdrop-blur-[3px] dark:bg-[#190813]/70"
    >
      {/* 1. Soft romantic pink radial halo + ambient drifting sparkles */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, rgba(244,114,182,0.38) 0%, rgba(236,72,153,0.14) 38%, transparent 70%)',
        }}
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 z-10 h-0 w-0"
      >
        {Array.from({ length: 12 }).map((_, i) => {
          const ang = (i * 2 * Math.PI) / 12 + t * 0.16;
          const rX = cardDims.halfW + 28 + Math.sin(t * 1.3 + i) * 14;
          const rY = cardDims.halfH + 34 + Math.cos(t * 1.1 + i * 1.7) * 14;
          const x = Math.cos(ang) * rX;
          const y = Math.sin(ang) * rY;
          const op = reducedMotion ? 0.6 : 0.25 + 0.75 * Math.abs(Math.sin(t * 2.5 + i * 0.9));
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
      </div>

      {/* 2. BACK 3D BUTTERFLY LAYER — physically behind the 3D popup card (z < 0) */}
      <div
        aria-hidden="true"
        data-testid="reward-butterflies-back"
        className="pointer-events-none absolute top-1/2 left-1/2 z-10 h-0 w-0"
      >
        {backButterflies.map(({ spec, pose }) => (
          <div
            key={spec.id}
            style={{
              transform: `translate(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px) translate(-50%, -50%)`,
            }}
            className="absolute will-change-transform"
          >
            <RealisticButterfly3D
              sizePx={spec.sizePx}
              flapDeg={pose.flapDeg}
              headingDeg={pose.headingDeg}
              pitchDeg={pose.pitchDeg}
              rollDeg={pose.rollDeg}
              scale={pose.scale}
              opacity={pose.opacity}
            />
          </div>
        ))}
      </div>

      {/* 3. 3D LAYERED INVITATION CARD + UNCLIPPED PROTRUDING ROSES + ATTACHED WATERCOLOR BOW (z-20) */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ perspective: '1100px' }}
        className="relative z-20 flex w-full max-w-[338px] flex-col items-center"
      >
        <div
          style={{
            transformStyle: 'preserve-3d',
            transform: 'rotateX(2deg)',
          }}
          className="relative w-full pt-10"
        >
          {/* 3D physical rose-gold beveled thickness rim beneath the floating card */}
          <div
            aria-hidden="true"
            style={{
              transform: 'translate3d(0px, 6px, -10px)',
            }}
            className="pointer-events-none absolute inset-x-0 top-10 bottom-0 rounded-[28px] bg-[#f472b6]/65 shadow-[0_24px_48px_rgba(131,24,67,0.38)] dark:bg-[#6b1d46]/80"
          />

          {/* Main card face (roses & bow live OUTSIDE this clip so they protrude freely!) */}
          <div
            ref={cardRef}
            className="relative w-full rounded-[28px] border-[1.75px] border-[#f472b6]/90 bg-gradient-to-b from-[#fffcfd] via-[#fff1f6] to-[#ffe5f0] px-6 pt-[96px] pb-8 text-center shadow-[0_26px_60px_rgba(190,24,93,0.40)] dark:from-[#331426] dark:via-[#260f1d] dark:to-[#1d0b16]"
          >
            {/* Delicate inner hairline frame */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-3 rounded-[20px] border border-[#f9a8d4]/75 dark:border-[#fbcfe8]/25"
            />

            {/* Clean unobstructed top-right close (X) button */}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Close reward popup"
              data-testid="reward-close-x"
              className="wl-tactile absolute top-4 right-4 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#f472b6]/75 bg-white/95 text-[#9d174d] shadow-md transition-colors hover:bg-[#ffe4ef] dark:bg-[#4b1c36] dark:text-[#fce7f3] dark:hover:bg-[#5e2343]"
            >
              <X className="h-[18px] w-[18px] stroke-[2.4]" aria-hidden="true" />
            </button>

            {/* Visual Hierarchy Content */}
            <div className="relative z-20 flex flex-col items-center">
              <span className="text-[10px] font-semibold tracking-[0.22em] text-[#be185d]/75 uppercase dark:text-[#f9a8d4]/78">
                ✦ &nbsp;Special Arrival&nbsp; ✦
              </span>

              <div className="mt-2.5 flex flex-col items-center">
                <span className="sr-only">{REWARD_MESSAGE}</span>
                <span
                  aria-hidden="true"
                  className="font-script text-[44px] leading-[1.06] font-bold text-[#6b0f36] drop-shadow-[0_2px_10px_rgba(244,114,182,0.32)] dark:text-[#fff7fa]"
                >
                  welcome
                </span>
                <span
                  aria-hidden="true"
                  className="font-script mt-1 text-[26px] leading-[1.22] font-semibold text-[#831843] dark:text-[#fce7f3]"
                >
                  you are in the right place
                </span>

                <div
                  aria-hidden="true"
                  className="my-3 flex items-center gap-2.5 text-[#f472b6]/75"
                >
                  <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#f472b6]/75" />
                  <span className="text-[10px]">✦</span>
                  <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#f472b6]/75" />
                </div>

                <span
                  aria-hidden="true"
                  className="font-script max-w-[238px] text-[21.5px] leading-[1.35] font-medium text-[#9d174d]/90 dark:text-[#fbcfe8]/92"
                >
                  just a bit of time and you shall get ur reward
                </span>
              </div>

              {/* Live Creator-Set "wait until HH:mm" Timer + Custom Note Beneath */}
              {(hasTimer || customNote.length > 0) && (
                <div
                  data-testid="reward-timer-plaque"
                  className="mt-4 flex w-full flex-col items-center gap-1 rounded-[18px] border border-[#f472b6]/55 bg-white/80 px-4 py-3 shadow-sm dark:bg-[#4a1834]/85"
                >
                  {hasTimer && config.waitUntil && (
                    <>
                      <div className="flex items-center gap-1.5 text-base font-bold tracking-wide text-[#6b0f36] dark:text-[#fff7fa]">
                        <Clock className="h-4 w-4 text-[#db2777]" aria-hidden="true" />
                        <span>{formatWaitUntilHeading(config.waitUntil)}</span>
                      </div>
                      {countdownText && (
                        <span className="text-[11px] font-semibold text-[#be185d]/75 dark:text-[#f9a8d4]/80">
                          {countdownText}
                        </span>
                      )}
                    </>
                  )}

                  {customNote.length > 0 && (
                    <p
                      data-testid="reward-custom-text"
                      className="font-script mt-0.5 text-[21px] leading-[1.3] font-semibold text-[#831843] dark:text-[#fce7f3]"
                    >
                      {customNote}
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onDismiss}
                className="wl-tactile mt-5 inline-flex min-h-10 items-center justify-center rounded-full border border-[#f472b6]/65 bg-[#fce7f3]/90 px-5 py-2 text-xs font-semibold tracking-wide text-[#9d174d] shadow-sm transition-colors hover:bg-[#fbcfe8] dark:bg-[#ec4899]/22 dark:text-[#fce7f3] dark:hover:bg-[#ec4899]/32"
              >
                Keep pinned at top
              </button>
            </div>
          </div>

          {/* PROTRUDING 3/4 SIDE-ANGLE PINK GARDEN ROSES — bursting OUTWARD past the card borders! */}
          <img
            src="/reward/pink-rose-spray.png"
            alt=""
            aria-hidden="true"
            style={{ transform: 'translateZ(18px) rotate(-16deg)' }}
            className="pointer-events-none absolute top-2 -left-8 z-30 w-[118px] object-contain drop-shadow-[0_6px_12px_rgba(80,7,36,0.28)] select-none"
          />

          <img
            src="/reward/pink-rose-spray.png"
            alt=""
            aria-hidden="true"
            style={{ transform: 'translateZ(18px) rotate(8deg)' }}
            className="pointer-events-none absolute -bottom-7 -left-8 z-30 w-[126px] object-contain drop-shadow-[0_6px_12px_rgba(80,7,36,0.28)] select-none"
          />

          <img
            src="/reward/pink-rose-spray.png"
            alt=""
            aria-hidden="true"
            style={{ transform: 'translateZ(18px) scaleX(-1) rotate(8deg)' }}
            className="pointer-events-none absolute -right-8 -bottom-7 z-30 w-[126px] object-contain drop-shadow-[0_6px_12px_rgba(80,7,36,0.28)] select-none"
          />

          {/* USER'S EXACT ATTACHED WATERCOLOR FLORAL PINK BOW crowning & draping cleanly above the eyebrow text! */}
          <img
            src="/reward/pink-floral-bow.png"
            alt=""
            aria-hidden="true"
            style={{ transform: 'translateX(-50%) translateZ(24px)' }}
            className="pointer-events-none absolute -top-9 left-1/2 z-30 w-[158px] object-contain drop-shadow-[0_6px_14px_rgba(80,7,36,0.26)] select-none"
          />
        </div>
      </div>

      {/* 4. FRONT 3D BUTTERFLY LAYER — swooping OUT FROM BEHIND & soaring IN FRONT of the 3D card (z >= 0) */}
      <div
        aria-hidden="true"
        data-testid="reward-butterflies-front"
        className="pointer-events-none absolute top-1/2 left-1/2 z-40 h-0 w-0"
      >
        {frontButterflies.map(({ spec, pose }) => (
          <div
            key={spec.id}
            style={{
              transform: `translate(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px) translate(-50%, -50%)`,
            }}
            className="absolute will-change-transform"
          >
            <RealisticButterfly3D
              sizePx={spec.sizePx}
              flapDeg={pose.flapDeg}
              headingDeg={pose.headingDeg}
              pitchDeg={pose.pitchDeg}
              rollDeg={pose.rollDeg}
              scale={pose.scale}
              opacity={pose.opacity}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
