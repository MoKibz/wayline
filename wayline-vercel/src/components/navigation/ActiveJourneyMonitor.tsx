'use client';

import { useEffect, useRef, useState } from 'react';
import { MONITORING_CONFIG } from '@/domain/constants';
import { isRailMode } from '@/domain/navigation-3d';
import {
  buildNextActionInstruction,
  detectRouteDeviation,
  resolveReplanOrigin,
} from '@/domain/rerouting';
import type { RerouteReason } from '@/domain/types';
import { waylineApi } from '@/lib/api-client';
import { useWaylineStore } from '@/store/wayline-store';

export function requestIosCompassPermission(): void {
  if (typeof window === 'undefined') return;
  const doe = window.DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (typeof doe?.requestPermission === 'function') {
    void doe.requestPermission().catch(() => {
      // Non-fatal: compass falls back to GPS course bearing
    });
  }
}

export function speakGuidance(text: string, enabled: boolean) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-GB';
    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Speech synthesis unavailable
  }
}

/**
 * Headless foreground-aware live GPS (5–10s) & active disruption monitor.
 * Follows the user's live browser location automatically when permission is granted,
 * pauses cleanly when the tab is hidden to save battery, and triggers automatic
 * disruption/off-route replanning during active trips.
 */
export function ActiveJourneyMonitor() {
  const activeSession = useWaylineStore((s) => s.activeSession);
  const settings = useWaylineStore((s) => s.settings);
  const isOffline = useWaylineStore((s) => s.isOffline);
  const pendingOffRouteReplan = useWaylineStore((s) => s.pendingOffRouteReplan);
  const onLiveGpsCoordinate = useWaylineStore((s) => s.onLiveGpsCoordinate);
  const setLiveHeading = useWaylineStore((s) => s.setLiveHeading);
  const setLocationPermission = useWaylineStore((s) => s.setLocationPermission);
  const applyRerouteResult = useWaylineStore((s) => s.applyRerouteResult);
  const clearOffRouteFlag = useWaylineStore((s) => s.clearOffRouteFlag);
  const tickUndergroundProgress = useWaylineStore((s) => s.tickUndergroundProgress);

  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const failureCountRef = useRef(0);
  const checkingRef = useRef(false);
  const lastStepSpokenRef = useRef('');

  // Optional voice guidance when active journey stage changes
  useEffect(() => {
    if (!activeSession?.isActive || !settings.voiceGuidance) return;
    const step = buildNextActionInstruction(
      activeSession.journey,
      activeSession.progress
    );
    const key = `${activeSession.journey.id}:${activeSession.progress.currentLegIndex}:${activeSession.progress.phase}`;
    if (key !== lastStepSpokenRef.current) {
      lastStepSpokenRef.current = key;
      speakGuidance(`${step.headline}. ${step.subline}`, true);
    }
  }, [activeSession, settings.voiceGuidance]);

  // Continuous 6-second foreground live GPS following (zero manual origin entry needed!)
  useEffect(() => {
    if (
      !settings.locationEnabled ||
      typeof navigator === 'undefined' ||
      !navigator.geolocation
    ) {
      return;
    }

    let watchId: number | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let lastWatchFixMs = 0;
    let disposed = false;

    const handlePos = ({ coords }: GeolocationPosition, fromWatch = false) => {
      if (disposed) return;
      if (fromWatch) lastWatchFixMs = Date.now();
      setLocationPermission(true);
      const heading =
        typeof coords.heading === 'number' && Number.isFinite(coords.heading) && coords.heading >= 0
          ? coords.heading
          : undefined;
      const speed =
        typeof coords.speed === 'number' && Number.isFinite(coords.speed) && coords.speed >= 0
          ? coords.speed
          : undefined;
      if (heading !== undefined && (speed ?? 0) >= 0.8) {
        setLiveHeading(Math.round(heading));
      }
      onLiveGpsCoordinate({
        lat: coords.latitude,
        lon: coords.longitude,
        accuracy: coords.accuracy,
        speedMps: speed,
        headingDeg: heading,
      });
    };

    const handleErr = (err: GeolocationPositionError) => {
      if (disposed) return;
      if (err.code === 1) {
        setLocationPermission(false);
      }
    };

    const startTracking = () => {
      if (disposed || (typeof document !== 'undefined' && document.hidden)) return;
      if (watchId === null) {
        watchId = navigator.geolocation.watchPosition(
          (pos) => handlePos(pos, true),
          handleErr,
          {
            enableHighAccuracy: true,
            maximumAge: 6_000,
            timeout: 10_000,
          }
        );
      }
      if (pollTimer === null) {
        // Fallback heartbeat ONLY when watchPosition has been silent for >= 10s (avoids battery drain & double strikes)
        pollTimer = setInterval(() => {
          if (disposed || (typeof document !== 'undefined' && document.hidden)) return;
          if (Date.now() - lastWatchFixMs < 10_000) return;
          navigator.geolocation.getCurrentPosition(
            (pos) => handlePos(pos, false),
            handleErr,
            {
              enableHighAccuracy: true,
              maximumAge: 5_000,
              timeout: 8_000,
            }
          );
        }, 10_000);
      }
    };

    const stopTracking = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    startTracking();

    const onVisibility = () => {
      if (document.hidden) {
        stopTracking();
      } else {
        startTracking();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      stopTracking();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [settings.locationEnabled, onLiveGpsCoordinate, setLiveHeading, setLocationPermission]);

  // Device compass heading for directional "You" cone (foreground-only, smoothed)
  useEffect(() => {
    if (!settings.locationEnabled || typeof window === 'undefined') return;
    let smoothed: number | null = null;
    let lastEmitMs = 0;

    const onOrientation = (ev: Event) => {
      if (document.hidden) return;
      const e = ev as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let heading: number | null = null;
      if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        heading = e.webkitCompassHeading;
      } else if (typeof e.alpha === 'number' && Number.isFinite(e.alpha) && e.absolute !== false) {
        heading = (360 - e.alpha) % 360;
      }
      if (heading === null) return;
      const norm = ((heading % 360) + 360) % 360;
      if (smoothed === null) {
        smoothed = norm;
      } else {
        let delta = norm - smoothed;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        smoothed = (smoothed + delta * 0.28 + 360) % 360;
      }
      const now = Date.now();
      if (now - lastEmitMs >= 160) {
        lastEmitMs = now;
        setLiveHeading(Math.round(smoothed));
      }
    };

    window.addEventListener('deviceorientationabsolute', onOrientation, true);
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation, true);
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [settings.locationEnabled, setLiveHeading]);

  // Foreground-only 1 Hz underground rail progress ticker (paused when tab is hidden)
  useEffect(() => {
    if (!activeSession?.isActive || activeSession.progress.phase !== 'in_transit') return;
    const leg = activeSession.journey.legs[activeSession.progress.currentLegIndex];
    if (!leg || !isRailMode(leg.mode)) return;

    const runTick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      tickUndergroundProgress(Date.now());
    };
    runTick();
    const timer = window.setInterval(runTick, 1_000);
    const onVisibility = () => {
      if (!document.hidden) runTick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    activeSession?.isActive,
    activeSession?.journey.id,
    activeSession?.progress.currentLegIndex,
    activeSession?.progress.phase,
    tickUndergroundProgress,
  ]);

  // Immediate off-route replan when 2 consecutive 6-second GPS readings confirm deviation
  useEffect(() => {
    if (!pendingOffRouteReplan || !activeSession?.isActive || isOffline || checkingRef.current) {
      return;
    }
    clearOffRouteFlag();
    checkingRef.current = true;
    const replanOrigin = resolveReplanOrigin(
      activeSession.journey,
      activeSession.progress,
      activeSession.progress.lastKnownGps
    );
    void waylineApi
      .replanJourney({
        currentJourneyId: activeSession.journey.id,
        destination: activeSession.journey.destination,
        preferences: activeSession.preferences,
        currentLegIndex: activeSession.progress.currentLegIndex,
        phase: activeSession.progress.phase,
        replanOrigin,
        explicitReason: 'deviation_detected',
        lastReroutedAt: activeSession.lastReroutedAt,
      })
      .then((res) => {
        if (res.reroute?.triggered) {
          applyRerouteResult(res.reroute);
        }
      })
      .catch(() => {
        // Non-blocking retry on next interval
      })
      .finally(() => {
        checkingRef.current = false;
      });
  }, [pendingOffRouteReplan, activeSession, isOffline, applyRerouteResult, clearOffRouteFlag]);

  // Adaptive disruption polling with exponential backoff & visibility suspension
  useEffect(() => {
    if (!activeSession?.isActive || isOffline) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const runCheck = async (explicitReason?: RerouteReason) => {
      const current = useWaylineStore.getState().activeSession;
      if (
        cancelled ||
        !current?.isActive ||
        checkingRef.current ||
        (typeof document !== 'undefined' && document.hidden)
      ) {
        return;
      }

      checkingRef.current = true;
      try {
        const gps = current.progress.lastKnownGps;
        const deviated =
          !explicitReason && gps
            ? detectRouteDeviation(current.journey, current.progress, gps)
            : false;

        const replanOrigin = resolveReplanOrigin(
          current.journey,
          current.progress,
          gps
        );

        const res = await waylineApi.replanJourney({
          currentJourneyId: current.journey.id,
          destination: current.journey.destination,
          preferences: current.preferences,
          currentLegIndex: current.progress.currentLegIndex,
          phase: current.progress.phase,
          replanOrigin,
          explicitReason: explicitReason || (deviated ? 'deviation_detected' : undefined),
          lastReroutedAt: current.lastReroutedAt,
        });

        failureCountRef.current = 0;

        if (!cancelled && res.reroute?.triggered) {
          applyRerouteResult(res.reroute);
          const msg = `${res.reroute.headline}. ${res.reroute.explanation} ${res.reroute.nextAction}`;
          setLiveAnnouncement(msg);
          speakGuidance(msg, useWaylineStore.getState().settings.voiceGuidance);
        }
      } catch {
        failureCountRef.current = Math.min(4, failureCountRef.current + 1);
      } finally {
        checkingRef.current = false;
        if (!cancelled) {
          const backoffFactor = Math.pow(2, failureCountRef.current);
          const nextDelay = Math.min(
            240_000,
            MONITORING_CONFIG.activeDisruptionRefreshMs * backoffFactor
          );
          timer = setTimeout(() => void runCheck(), nextDelay);
        }
      }
    };

    timer = setTimeout(
      () => void runCheck(),
      MONITORING_CONFIG.activeDisruptionRefreshMs
    );

    const onVisibility = () => {
      if (!document.hidden) {
        void runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeSession?.isActive, isOffline, applyRerouteResult]);

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      className="sr-only"
    >
      {liveAnnouncement}
    </div>
  );
}
