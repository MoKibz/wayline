import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/domain/constants';
import {
  BRITISH_LIBRARY_ZONE,
  E7_9DY_ZONE,
  REWARD_MESSAGE,
  computeWaitUntilCountdown,
  distanceToRewardZoneMetres,
  evaluateRewardZoneUpdate,
  findMatchingRewardZone,
  formatWaitUntilHeading,
  isValidWaitUntilTime,
} from '@/domain/reward-zone';
import { GET as getRewardConfigRoute, POST as postRewardConfigRoute } from '@/app/api/reward/config/route';
import { resetMemoryRewardConfigForTests } from '@/server/reward-config-store';
import { useWaylineStore } from '@/store/wayline-store';

describe('British Library & E7 9DY 100m Reward Zone Geofence', () => {
  it('contains the exact reward message required by the user', () => {
    expect(REWARD_MESSAGE).toBe(
      'welcome you are in the right place just a bit of time and you shall get ur reward'
    );
  });

  it('triggers within 100m radius of the exact British Library coordinate (51°31\'47.60"N 0°07\'39.72"W) and not outside 100m', () => {
    // Exact British Library coordinate: (51.529889, -0.127700)
    expect(
      distanceToRewardZoneMetres({ lat: 51.529889, lon: -0.1277 }, BRITISH_LIBRARY_ZONE)
    ).toBe(0);
    expect(findMatchingRewardZone({ lat: 51.529889, lon: -0.1277 })?.id).toBe(
      'british_library'
    );

    // ~75m south of exact pin -> inside 100m radius
    const within75m = { lat: 51.52921, lon: -0.1277 };
    const distWithin = distanceToRewardZoneMetres(within75m, BRITISH_LIBRARY_ZONE);
    expect(distWithin).toBeGreaterThan(60);
    expect(distWithin).toBeLessThanOrEqual(100);
    expect(findMatchingRewardZone(within75m)?.id).toBe('british_library');

    // ~140m south of exact pin -> outside 100m radius
    const outside140m = { lat: 51.52862, lon: -0.1277 };
    expect(distanceToRewardZoneMetres(outside140m, BRITISH_LIBRARY_ZONE)).toBeGreaterThan(100);
    expect(findMatchingRewardZone(outside140m)).toBeNull();
  });

  it('triggers at postcode E7 9DY (51.554635, 0.015711) and within 100m radius, but not outside 100m', () => {
    // Exact E7 9DY centroid
    expect(distanceToRewardZoneMetres({ lat: 51.554635, lon: 0.015711 }, E7_9DY_ZONE)).toBe(0);
    expect(findMatchingRewardZone({ lat: 51.554635, lon: 0.015711 })?.id).toBe('e7_9dy');

    // ~75m north of E7 9DY centroid (0.00067 deg lat ≈ 74.5m) -> inside 100m
    const within75m = { lat: 51.555305, lon: 0.015711 };
    const dist = distanceToRewardZoneMetres(within75m, E7_9DY_ZONE);
    expect(dist).toBeGreaterThan(60);
    expect(dist).toBeLessThanOrEqual(100);
    expect(findMatchingRewardZone(within75m)?.id).toBe('e7_9dy');

    // ~150m north of E7 9DY -> outside 100m
    const outside150m = { lat: 51.5560, lon: 0.015711 };
    expect(distanceToRewardZoneMetres(outside150m, E7_9DY_ZONE)).toBeGreaterThan(100);
    expect(findMatchingRewardZone(outside150m)).toBeNull();
  });

  it('ignores wildly inaccurate >150m GPS jumps so distant cell towers never trigger false positives', () => {
    const res = evaluateRewardZoneUpdate({
      point: { lat: 51.529802, lon: -0.127537 },
      accuracyMetres: 420,
      unlockedZoneIds: [],
      popupVisible: false,
    });
    expect(res.newlyTriggered).toBe(false);
    expect(res.unlockedZoneIds).toEqual([]);
    expect(res.popupVisible).toBe(false);
  });

  it('auto-opens popup on first entry to E7 9DY, does not spam after dismiss, persists unlocked state, and auto-opens fresh when later reaching British Library', () => {
    // 1. Far away (Oxford Circus) -> stays hidden
    const far = evaluateRewardZoneUpdate({
      point: { lat: 51.5152, lon: -0.1419 },
      accuracyMetres: 15,
      unlockedZoneIds: [],
      popupVisible: false,
    });
    expect(far.newlyTriggered).toBe(false);
    expect(far.unlockedZoneIds).toEqual([]);
    expect(far.popupVisible).toBe(false);

    // 2. Arrives at E7 9DY -> unlocks & opens popup automatically
    const atTestZone = evaluateRewardZoneUpdate({
      point: { lat: 51.554635, lon: 0.015711 },
      accuracyMetres: 20,
      unlockedZoneIds: far.unlockedZoneIds,
      popupVisible: far.popupVisible,
    });
    expect(atTestZone.newlyTriggered).toBe(true);
    expect(atTestZone.activeZone?.id).toBe('e7_9dy');
    expect(atTestZone.unlockedZoneIds).toContain('e7_9dy');
    expect(atTestZone.popupVisible).toBe(true);

    // 3. User dismisses popup (popupVisible = false); next GPS tick still at E7 9DY must NOT spam-reopen
    const stillAtTestZone = evaluateRewardZoneUpdate({
      point: { lat: 51.5547, lon: 0.0157 },
      accuracyMetres: 18,
      unlockedZoneIds: atTestZone.unlockedZoneIds,
      popupVisible: false,
    });
    expect(stillAtTestZone.newlyTriggered).toBe(false);
    expect(stillAtTestZone.popupVisible).toBe(false);
    expect(stillAtTestZone.unlockedZoneIds).toContain('e7_9dy');

    // 4. User leaves zone -> unlockedZoneIds stays persisted so top banner stays available forever
    const walkedAway = evaluateRewardZoneUpdate({
      point: { lat: 51.5152, lon: -0.1419 },
      accuracyMetres: 15,
      unlockedZoneIds: stillAtTestZone.unlockedZoneIds,
      popupVisible: false,
    });
    expect(walkedAway.unlockedZoneIds).toContain('e7_9dy');
    expect(walkedAway.popupVisible).toBe(false);

    // 5. Later arrives at The British Library -> triggers fresh auto-open for the second zone too!
    const atBritishLibrary = evaluateRewardZoneUpdate({
      point: { lat: 51.529802, lon: -0.127537 },
      accuracyMetres: 25,
      unlockedZoneIds: walkedAway.unlockedZoneIds,
      popupVisible: false,
    });
    expect(atBritishLibrary.newlyTriggered).toBe(true);
    expect(atBritishLibrary.activeZone?.id).toBe('british_library');
    expect(atBritishLibrary.unlockedZoneIds).toEqual(
      expect.arrayContaining(['e7_9dy', 'british_library'])
    );
    expect(atBritishLibrary.popupVisible).toBe(true);
  });

  it('wires live GPS into WaylineStore to unlock, dismiss to top pill, and reopen on demand', () => {
    useWaylineStore.getState().resetRewardState();
    expect(useWaylineStore.getState().rewardUnlockedZoneIds).toEqual([]);
    expect(useWaylineStore.getState().rewardPopupVisible).toBe(false);

    // Live GPS hits E7 9DY -> opens popup & unlocks
    useWaylineStore.getState().onLiveGpsCoordinate({
      lat: 51.554635,
      lon: 0.015711,
      accuracy: 16,
    });
    expect(useWaylineStore.getState().rewardPopupVisible).toBe(true);
    expect(useWaylineStore.getState().rewardUnlockedZoneIds).toContain('e7_9dy');
    expect(useWaylineStore.getState().rewardActiveZoneId).toBe('e7_9dy');

    // Dismiss popup -> unlocked remains true for persistent top banner
    useWaylineStore.getState().dismissRewardPopup();
    expect(useWaylineStore.getState().rewardPopupVisible).toBe(false);
    expect(useWaylineStore.getState().rewardUnlockedZoneIds).toContain('e7_9dy');

    // Reopen via top banner tap
    useWaylineStore.getState().openRewardPopup();
    expect(useWaylineStore.getState().rewardPopupVisible).toBe(true);

    // Async hydrateFromStorage must never wipe an in-flight GPS unlock
    useWaylineStore.getState().resetRewardState();
    const hydratePromise = useWaylineStore.getState().hydrateFromStorage();
    useWaylineStore.getState().onLiveGpsCoordinate({
      lat: 51.554635,
      lon: 0.015711,
      accuracy: 16,
    });
    return hydratePromise.then(() => {
      expect(useWaylineStore.getState().rewardUnlockedZoneIds).toContain('e7_9dy');
      useWaylineStore.getState().dismissRewardPopup();
      expect(useWaylineStore.getState().rewardPopupVisible).toBe(false);
      expect(useWaylineStore.getState().rewardUnlockedZoneIds).toContain('e7_9dy');
      useWaylineStore.getState().resetRewardState();
    });
  });

  it('defaults app theme to light mode and validates/formats wait until hh:mm timer & countdown', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('light');
    expect(isValidWaitUntilTime('15:30')).toBe(true);
    expect(isValidWaitUntilTime('09:05')).toBe(true);
    expect(isValidWaitUntilTime('25:10')).toBe(false);
    expect(isValidWaitUntilTime('5:00')).toBe(false);
    expect(formatWaitUntilHeading('15:30')).toBe('wait until "15:30"');

    // 2026-12-29T15:00:00Z (Europe/London GMT)
    const nowMs = Date.parse('2026-12-29T15:00:00Z');
    expect(computeWaitUntilCountdown('15:30', nowMs)).toBe('30 min remaining');
    expect(computeWaitUntilCountdown('16:15', nowMs)).toBe('1 hr 15 min remaining');
    expect(computeWaitUntilCountdown('14:55', nowMs)).toBe("It's time ✦");
  });

  it('protects POST /api/reward/config with creator PIN and syncs live waitUntil + customText via GET', async () => {
    resetMemoryRewardConfigForTests();

    // Rejects wrong PIN with 401
    const badRes = await postRewardConfigRoute(
      new Request('http://localhost/api/reward/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
        body: JSON.stringify({ pin: '000000', waitUntil: '16:00', customText: 'hack' }),
      })
    );
    expect(badRes.status).toBe(401);

    // Accepts valid creator PIN and saves timer + custom text
    const goodRes = await postRewardConfigRoute(
      new Request('http://localhost/api/reward/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
        body: JSON.stringify({
          pin: '513147',
          waitUntil: '16:45',
          customText: 'Meet me by the entrance bench, wearing your favourite coat',
        }),
      })
    );
    expect(goodRes.status).toBe(200);
    const saved = await goodRes.json();
    expect(saved.config.waitUntil).toBe('16:45');
    expect(saved.config.customText).toBe(
      'Meet me by the entrance bench, wearing your favourite coat'
    );

    // Public GET immediately serves the live config without leaking any secret
    const getRes = await getRewardConfigRoute();
    expect(getRes.status).toBe(200);
    const fetched = await getRes.json();
    expect(fetched.config.waitUntil).toBe('16:45');
    expect(fetched.config.customText).toBe(
      'Meet me by the entrance bench, wearing your favourite coat'
    );
    expect(JSON.stringify(fetched)).not.toContain('513147');

    resetMemoryRewardConfigForTests();
  });
});
