'use client';

import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { DEFAULT_LONDON_CENTER, MODE_COLOURS } from '@/domain/constants';
import { computeRouteBounds, isValidCoordinates } from '@/domain/geo';
import type { Coordinates, Journey } from '@/domain/types';

const DARK_STYLE =
  process.env.NEXT_PUBLIC_MAP_STYLE_DARK ||
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const LIGHT_STYLE =
  process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT ||
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
const FALLBACK_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const FALLBACK_LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/positron';

export interface LondonMap2DProps {
  journey: Journey | null;
  mutedPreviousJourney?: Journey | null;
  activeLegIndex?: number | null;
  userGps?: Coordinates | null;
  isDark: boolean;
  reducedMotion: boolean;
}

export default function LondonMap2D({
  journey,
  mutedPreviousJourney,
  activeLegIndex = null,
  userGps,
  isDark,
  reducedMotion,
}: LondonMap2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [tileWarning, setTileWarning] = useState(false);

  // Initialize MapLibre GL map with explicit public worker URL so Turbopack/Vercel serve module worker with JS MIME type
  useEffect(() => {
    if (!containerRef.current) return;
    let usedFallback = false;
    maplibregl.setWorkerUrl('/maplibre-gl-worker.js');

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: isDark ? DARK_STYLE : LIGHT_STYLE,
      center: [DEFAULT_LONDON_CENTER.lon, DEFAULT_LONDON_CENTER.lat],
      zoom: 11.8,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

    map.on('style.load', () => {
      setStyleLoaded(true);
      setTileWarning(false);
    });

    map.on('error', () => {
      if (!usedFallback) {
        usedFallback = true;
        map.setStyle(isDark ? FALLBACK_DARK_STYLE : FALLBACK_LIGHT_STYLE);
      } else {
        setTileWarning(true);
      }
    });

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setStyleLoaded(false);
    };
  }, [isDark]);

  // Render GeoJSON route layers & stop markers whenever journey changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    // Clean up previous markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const transitFeatures =
      journey?.legs
        .filter((l) => l.mode !== 'walking' && l.geometry.coordinates.length >= 2)
        .map((leg, idx) => ({
          type: 'Feature' as const,
          properties: {
            colour: leg.isBlocked
              ? '#ef4444'
              : leg.disruptions.length > 0
                ? '#f59e0b'
                : leg.lineColour || MODE_COLOURS[leg.mode] || '#00d8ff',
            opacity: activeLegIndex !== null && idx < activeLegIndex ? 0.4 : 0.95,
          },
          geometry: leg.geometry,
        })) ?? [];

    const walkFeatures =
      journey?.legs
        .filter((l) => l.mode === 'walking' && l.geometry.coordinates.length >= 2)
        .map((leg) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: leg.geometry,
        })) ?? [];

    const mutedFeatures =
      mutedPreviousJourney && mutedPreviousJourney.geometry.coordinates.length >= 2
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: mutedPreviousJourney.geometry,
            },
          ]
        : [];

    const setOrAddSource = (id: string, features: unknown[]) => {
      const data = {
        type: 'FeatureCollection' as const,
        features: features as GeoJSON.Feature[],
      };
      const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
      } else {
        map.addSource(id, { type: 'geojson', data });
      }
    };

    setOrAddSource('wayline-muted', mutedFeatures);
    setOrAddSource('wayline-walk', walkFeatures);
    setOrAddSource('wayline-transit', transitFeatures);

    if (!map.getLayer('wayline-muted-line')) {
      map.addLayer({
        id: 'wayline-muted-line',
        type: 'line',
        source: 'wayline-muted',
        paint: {
          'line-color': '#ef4444',
          'line-width': 3.5,
          'line-dasharray': [2, 2],
          'line-opacity': 0.55,
        },
      });
    }

    if (!map.getLayer('wayline-walk-line')) {
      map.addLayer({
        id: 'wayline-walk-line',
        type: 'line',
        source: 'wayline-walk',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? '#38bdf8' : '#0284c7',
          'line-width': 4,
          'line-dasharray': [1.2, 1.8],
        },
      });
    }

    if (!map.getLayer('wayline-transit-casing')) {
      map.addLayer({
        id: 'wayline-transit-casing',
        type: 'line',
        source: 'wayline-transit',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? '#020617' : '#ffffff',
          'line-width': 8,
          'line-opacity': 0.85,
        },
      });
    }

    if (!map.getLayer('wayline-transit-line')) {
      map.addLayer({
        id: 'wayline-transit-line',
        type: 'line',
        source: 'wayline-transit',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'colour'],
          'line-width': 5,
          'line-opacity': ['get', 'opacity'],
        },
      });
    }

    // Add origin, interchange & destination markers
    if (journey && journey.geometry.coordinates.length >= 2) {
      const startCoord = journey.geometry.coordinates[0];
      const endCoord = journey.geometry.coordinates[journey.geometry.coordinates.length - 1];

      const makeDot = (bg: string, label: string) => {
        const el = document.createElement('div');
        el.className = 'wayline-map-pin';
        el.title = label;
        el.style.cssText = `width:16px;height:16px;border-radius:9999px;background:${bg};border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.45);`;
        return el;
      };

      markersRef.current.push(
        new maplibregl.Marker({ element: makeDot('#00d8ff', `Start: ${journey.origin.name}`) })
          .setLngLat(startCoord)
          .addTo(map)
      );

      markersRef.current.push(
        new maplibregl.Marker({ element: makeDot('#10b981', `Destination: ${journey.destination.name}`) })
          .setLngLat(endCoord)
          .addTo(map)
      );

      for (const leg of journey.legs.slice(1)) {
        const pt = leg.geometry.coordinates[0];
        if (!pt) continue;
        const isClosed = leg.boardingStopStatus?.category === 'reported_closure';
        markersRef.current.push(
          new maplibregl.Marker({
            element: makeDot(isClosed ? '#ef4444' : '#f8fafc', leg.startLocation.name),
          })
            .setLngLat(pt)
            .addTo(map)
        );
      }

      const targetLegs =
        activeLegIndex !== null && journey.legs[activeLegIndex]
          ? [journey.legs[activeLegIndex]]
          : journey.legs;
      const bounds = computeRouteBounds(targetLegs);
      if (bounds) {
        map.fitBounds(
          [
            [bounds.minLon, bounds.minLat],
            [bounds.maxLon, bounds.maxLat],
          ],
          {
            padding: 48,
            maxZoom: 15.2,
            duration: reducedMotion ? 0 : 650,
          }
        );
      }
    }

    if (userGps && isValidCoordinates(userGps)) {
      const gpsEl = document.createElement('div');
      gpsEl.title = 'Your GPS position';
      gpsEl.style.cssText =
        'width:14px;height:14px;border-radius:9999px;background:#38bdf8;border:2px solid #fff;box-shadow:0 0 0 6px rgba(56,189,248,0.28);';
      markersRef.current.push(
        new maplibregl.Marker({ element: gpsEl })
          .setLngLat([userGps.lon, userGps.lat])
          .addTo(map)
      );
    }
  }, [journey, mutedPreviousJourney, activeLegIndex, userGps, styleLoaded, isDark, reducedMotion]);

  const handleRecentre = () => {
    const map = mapRef.current;
    if (!map || !journey) return;
    const bounds = computeRouteBounds(journey.legs);
    if (bounds) {
      map.fitBounds(
        [
          [bounds.minLon, bounds.minLat],
          [bounds.maxLon, bounds.maxLat],
        ],
        { padding: 48, maxZoom: 15, duration: reducedMotion ? 0 : 450 }
      );
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />

      {tileWarning && (
        <div className="absolute left-3 top-3 rounded-lg border border-amber-500/40 bg-slate-950/85 px-3 py-1.5 text-xs text-amber-200 backdrop-blur-md">
          Map background tiles offline — route geometry still shown.
        </div>
      )}

      {journey && (
        <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2">
          <button
            type="button"
            onClick={handleRecentre}
            className="pointer-events-auto min-h-8 rounded-full border border-white/20 bg-slate-900/85 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md hover:bg-slate-800"
          >
            Fit route
          </button>
        </div>
      )}
    </div>
  );
}
