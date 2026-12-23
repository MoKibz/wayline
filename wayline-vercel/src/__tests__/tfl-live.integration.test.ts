// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '@/domain/constants';
import {
  getNetworkStatusAndDisruptions,
  planJourneys,
  searchPlaces,
} from '@/server/journey-service';

const RUN_LIVE = process.env.WAYLINE_LIVE_TFL === '1';

describe.skipIf(!RUN_LIVE)('Live Transport for London Unified API Integration Tests', () => {
  it(
    'fetches live London station matches, live rail status, and plans a real Stratford -> London Bridge journey',
    async () => {
      const places = await searchPlaces('Stratford');
      expect(places.matches.length).toBeGreaterThan(0);
      const stratford = places.matches.find((m) => m.name.toLowerCase().includes('stratford'));
      expect(stratford).toBeDefined();

      const status = await getNetworkStatusAndDisruptions('tube');
      expect(status.lines.length).toBeGreaterThanOrEqual(10);

      const plan = await planJourneys({
        origin: {
          id: '51.5416,-0.0034',
          name: 'Stratford',
          type: 'hub',
          coordinates: { lat: 51.5416, lon: -0.0034 },
        },
        destination: {
          id: '51.5054,-0.0865',
          name: 'London Bridge',
          type: 'hub',
          coordinates: { lat: 51.5054, lon: -0.0865 },
        },
        preferences: DEFAULT_PREFERENCES,
      });

      expect(plan.status).toBe('ok');
      expect(plan.recommended).not.toBeNull();
      expect(plan.recommended!.estimatedDurationMinutes).toBeGreaterThan(5);
      expect(plan.recommended!.legs.length).toBeGreaterThan(0);

      // Also verify live Bus-Only journey against live TfL API!
      const busPlan = await planJourneys({
        origin: {
          id: '51.5308,-0.1238',
          name: "King's Cross",
          type: 'hub',
          coordinates: { lat: 51.5308, lon: -0.1238 },
        },
        destination: {
          id: '51.5152,-0.1419',
          name: 'Oxford Circus',
          type: 'station',
          coordinates: { lat: 51.5152, lon: -0.1419 },
        },
        preferences: {
          ...DEFAULT_PREFERENCES,
          profile: 'bus-only',
          allowedModes: ['public-bus'],
        },
      });

      expect(busPlan.status).toBe('ok');
      expect(busPlan.recommended).not.toBeNull();
      expect(
        busPlan.recommended!.legs.every(
          (l) => l.mode === 'public-bus' || l.mode === 'walking'
        )
      ).toBe(true);
    },
    30_000
  );
});
