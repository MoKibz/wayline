'use client';

import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { DEFAULT_LONDON_CENTER, MODE_COLOURS } from '@/domain/constants';
import { formatDistanceMetres, haversineMetres, isValidCoordinates } from '@/domain/geo';
import {
  buildExtrusionScene,
  computeChaseCamera,
  resolveActiveVehiclePose,
  samplePolylineByFraction,
  shortestAngleDeltaDeg,
  shouldUseXRayMode,
  type ActiveVehiclePose,
} from '@/domain/navigation-3d';
import type { Coordinates, Journey, JourneySession, NearbyStop } from '@/domain/types';

// OpenFreeMap OpenMapTiles vector styles (identical 3D extruded building source to Wayline Android)
const STYLE_DARK =
  process.env.NEXT_PUBLIC_MAP_STYLE_DARK || 'https://tiles.openfreemap.org/styles/dark';
const STYLE_LIGHT =
  process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || 'https://tiles.openfreemap.org/styles/positron';
const FALLBACK_DARK = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const FALLBACK_LIGHT = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

function computeAdaptivePitch(zoom: number, is3D: boolean): number {
  if (!is3D) return 0;
  if (zoom >= 14.1) return 52;
  if (zoom <= 11.8) return 10;
  const t = (zoom - 11.8) / (14.1 - 11.8);
  return 10 + t * 42;
}

function contrastingInk(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.5 ? '#111318' : '#ffffff';
}

export interface LondonMapCanvasProps {
  journey: Journey | null;
  activeSession: JourneySession | null;
  mutedPreviousJourney: Journey | null;
  nearbyStops?: NearbyStop[];
  liveGps: Coordinates | null;
  liveHeadingDeg?: number | null;
  followUser: boolean;
  is3D: boolean;
  isDark: boolean;
  reducedMotion: boolean;
  recenterTick: number;
  replayTick: number;
  zoomStepTick: number;
  zoomStepDelta: number;
  topPaddingPx: number;
  bottomPaddingPx: number;
  onUserDrag: () => void;
  onSelectStop?: (stopId: string, stopName?: string) => void;
}

export default function LondonMapCanvas({
  journey,
  activeSession,
  mutedPreviousJourney,
  nearbyStops = [],
  liveGps,
  liveHeadingDeg = null,
  followUser,
  is3D,
  isDark,
  reducedMotion,
  recenterTick,
  replayTick,
  zoomStepTick,
  zoomStepDelta,
  topPaddingPx,
  bottomPaddingPx,
  onUserDrag,
  onSelectStop,
}: LondonMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const calloutMarkersRef = useRef<maplibregl.Marker[]>([]);
  const youMarkerRef = useRef<maplibregl.Marker | null>(null);
  const youConeRef = useRef<HTMLDivElement | null>(null);
  const liveHeadingRef = useRef<number | null>(liveHeadingDeg);
  const initialGpsCenteredRef = useRef(false);
  const is3DRef = useRef(is3D);
  const reducedMotionRef = useRef(reducedMotion);
  const onUserDragRef = useRef(onUserDrag);
  const onSelectStopRef = useRef(onSelectStop);
  const prevPoseRef = useRef<ActiveVehiclePose | null>(null);
  const chaseBearingRef = useRef<number | null>(null);
  const lastCameraTargetRef = useRef<{ center: Coordinates; bearing: number; key: string } | null>(null);
  const appliedXRayRef = useRef<boolean | null>(null);
  const savedCameraRef = useRef<{ center: [number, number]; zoom: number; pitch: number; bearing: number } | null>(null);

  const [styleReady, setStyleReady] = useState(false);
  const [tileWarning, setTileWarning] = useState(false);

  is3DRef.current = is3D;
  reducedMotionRef.current = reducedMotion;
  onUserDragRef.current = onUserDrag;
  onSelectStopRef.current = onSelectStop;
  liveHeadingRef.current = liveHeadingDeg;

  // 1. Initialize MapLibre GL JS with real 3D extruded London buildings + preserved camera across theme swaps
  useEffect(() => {
    if (!containerRef.current) return;
    let usedFallback = false;
    let tileErrorCount = 0;
    maplibregl.setWorkerUrl('/maplibre-gl-worker.js');

    const restored = savedCameraRef.current;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: isDark ? STYLE_DARK : STYLE_LIGHT,
      center: restored?.center ?? [DEFAULT_LONDON_CENTER.lon, DEFAULT_LONDON_CENTER.lat],
      zoom: restored?.zoom ?? 14.2,
      pitch: restored?.pitch ?? computeAdaptivePitch(14.2, is3DRef.current),
      bearing: restored?.bearing ?? (is3DRef.current ? -10 : 0),
      attributionControl: { compact: true },
    });

    const installWaylineLayers = () => {
      // Prune minor POI icons at low zoom for rapid zoomed-out rendering
      const style = map.getStyle();
      for (const layer of style?.layers ?? []) {
        if (layer.id.toLowerCase().includes('poi') && layer.type === 'symbol') {
          try {
            map.setLayerZoomRange(layer.id, 15.2, 24);
          } catch {
            // Skip layers that disallow zoom range edits
          }
        }
      }

      // Directional architectural lighting so 3D buildings show sunlit roofs & shaded walls
      try {
        map.setLight({
          anchor: 'viewport',
          color: '#ffffff',
          intensity: isDark ? 0.45 : 0.35,
          position: [1.35, 210, 38],
        });
      } catch {
        // Non-critical
      }

      // 3D Extruded London Buildings (LOD minzoom 13.3 so zoomed-out panning stays super fast!)
      const hasOpenMapTiles = Boolean(map.getSource('openmaptiles'));
      if (hasOpenMapTiles && !map.getLayer('wayline-3d-buildings')) {
        const firstSymbol = style?.layers?.find((l) => l.type === 'symbol')?.id;
        map.addLayer(
          {
            id: 'wayline-3d-buildings',
            source: 'openmaptiles',
            'source-layer': 'building',
            type: 'fill-extrusion',
            minzoom: 13.3,
            paint: {
              'fill-extrusion-color': isDark ? '#1e232d' : '#dadfe7',
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 15],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
              'fill-extrusion-opacity': is3DRef.current
                ? ['interpolate', ['linear'], ['zoom'], 13.3, 0, 14.1, 0.9]
                : 0,
            },
          },
          firstSymbol
        );
      }

      const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
      const sources = [
        'wayline-nearby-stops',
        'wayline-muted',
        'wayline-travelled',
        'wayline-walk',
        'wayline-active-walk',
        'wayline-transit',
        'wayline-3d-shadows',
        'wayline-3d-stations',
        'wayline-3d-vehicles',
        'wayline-stops',
        'wayline-glider',
      ];
      for (const id of sources) {
        if (!map.getSource(id)) {
          map.addSource(id, { type: 'geojson', data: emptyFc });
        }
      }

      // Invalidated rerouted path
      if (!map.getLayer('wayline-muted-line')) {
        map.addLayer({
          id: 'wayline-muted-line',
          type: 'line',
          source: 'wayline-muted',
          layout: { 'line-cap': 'round' },
          paint: {
            'line-color': '#dc2626',
            'line-width': 3.5,
            'line-dasharray': [2, 2],
            'line-opacity': 0.5,
          },
        });
      }

      // Travelled trail behind "You"
      if (!map.getLayer('wayline-travelled-line')) {
        map.addLayer({
          id: 'wayline-travelled-line',
          type: 'line',
          source: 'wayline-travelled',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#5a6272' : '#9aa1ae',
            'line-width': 4.5,
            'line-opacity': 0.45,
          },
        });
      }

      // Upcoming secondary walking legs
      if (!map.getLayer('wayline-walk-line')) {
        map.addLayer({
          id: 'wayline-walk-line',
          type: 'line',
          source: 'wayline-walk',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#cbd5e1' : '#334155',
            'line-width': 4.2,
            'line-dasharray': [0.9, 1.6],
          },
        });
      }

      // Luminous sky-blue active walk ahead of "You"
      if (!map.getLayer('wayline-active-walk-glow')) {
        map.addLayer({
          id: 'wayline-active-walk-glow',
          type: 'line',
          source: 'wayline-active-walk',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#38bdf8',
            'line-width': 14,
            'line-blur': 6,
            'line-opacity': 0.34,
          },
        });
      }
      if (!map.getLayer('wayline-active-walk-line')) {
        map.addLayer({
          id: 'wayline-active-walk-line',
          type: 'line',
          source: 'wayline-active-walk',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#38bdf8',
            'line-width': 4.8,
            'line-dasharray': [1.1, 1.5],
          },
        });
      }

      // Subsurface Tube tunnel casing (revealed cleanly during X-Ray 3D Tube mode)
      if (!map.getLayer('wayline-tunnel-casing-layer')) {
        map.addLayer({
          id: 'wayline-tunnel-casing-layer',
          type: 'line',
          source: 'wayline-transit',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#0a1628',
            'line-width': 24,
            'line-opacity': 0,
          },
        });
      }

      // 3-layer luminous TfL transit ribbon (outer halo + contrast casing + official TfL core)
      if (!map.getLayer('wayline-transit-glow')) {
        map.addLayer({
          id: 'wayline-transit-glow',
          type: 'line',
          source: 'wayline-transit',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['get', 'colour'],
            'line-width': 16,
            'line-blur': 6.5,
            'line-opacity': 0.34,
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
            'line-color': isDark ? '#0b0d11' : '#ffffff',
            'line-width': 8.8,
            'line-opacity': 0.96,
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
            'line-width': 5.4,
            'line-opacity': 1,
          },
        });
      }

      // 3D Mode-Aware Navigation layers: vehicle ground shadow + 3D station pillars + 3D extruded bus/train/beacon
      if (!map.getLayer('wayline-3d-shadow-layer')) {
        map.addLayer({
          id: 'wayline-3d-shadow-layer',
          type: 'fill',
          source: 'wayline-3d-shadows',
          paint: {
            'fill-color': '#000000',
            'fill-opacity': 0.3,
          },
        });
      }
      if (!map.getLayer('wayline-3d-stations-layer')) {
        map.addLayer({
          id: 'wayline-3d-stations-layer',
          type: 'fill-extrusion',
          source: 'wayline-3d-stations',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-base': ['get', 'base'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-opacity': 0.94,
          },
        });
      }
      if (!map.getLayer('wayline-3d-vehicles-layer')) {
        map.addLayer({
          id: 'wayline-3d-vehicles-layer',
          type: 'fill-extrusion',
          source: 'wayline-3d-vehicles',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-base': ['get', 'base'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-opacity': 0.98,
          },
        });
      }

      // Interactive nearby London stations & bus stops (tap for live departure board)
      if (!map.getLayer('wayline-nearby-stops-layer')) {
        map.addLayer({
          id: 'wayline-nearby-stops-layer',
          type: 'circle',
          source: 'wayline-nearby-stops',
          minzoom: 13.3,
          paint: {
            'circle-radius': ['get', 'radius'],
            'circle-color': ['get', 'fill'],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2.2,
            'circle-opacity': 0.94,
          },
        });
      }

      // Stop / interchange / closed-stop dots
      if (!map.getLayer('wayline-stops-layer')) {
        map.addLayer({
          id: 'wayline-stops-layer',
          type: 'circle',
          source: 'wayline-stops',
          paint: {
            'circle-radius': ['get', 'radius'],
            'circle-color': ['get', 'fill'],
            'circle-stroke-color': ['get', 'stroke'],
            'circle-stroke-width': 2.6,
          },
        });
      }

      // Skippable preview glider dot
      if (!map.getLayer('wayline-glider-layer')) {
        map.addLayer({
          id: 'wayline-glider-layer',
          type: 'circle',
          source: 'wayline-glider',
          paint: {
            'circle-radius': 7.5,
            'circle-color': ['get', 'colour'],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2.8,
          },
        });
      }

      appliedXRayRef.current = null;
      setStyleReady(true);
      setTileWarning(false);
    };

    map.on('style.load', installWaylineLayers);
    map.on('dragstart', () => onUserDragRef.current());

    // Tap any nearby or route stop dot on the map to open its live departure board
    const handleStopClick = (e: maplibregl.MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      const stopId = feat?.properties?.stopId as string | undefined;
      const stopName = feat?.properties?.stopName as string | undefined;
      if (stopId && onSelectStopRef.current) {
        onSelectStopRef.current(stopId, stopName);
      }
    };
    const setPointer = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const clearPointer = () => {
      map.getCanvas().style.cursor = '';
    };
    map.on('click', 'wayline-stops-layer', handleStopClick);
    map.on('click', 'wayline-nearby-stops-layer', handleStopClick);
    map.on('mouseenter', 'wayline-stops-layer', setPointer);
    map.on('mouseleave', 'wayline-stops-layer', clearPointer);
    map.on('mouseenter', 'wayline-nearby-stops-layer', setPointer);
    map.on('mouseleave', 'wayline-nearby-stops-layer', clearPointer);

    // Zoom-adaptive pitch ease when user pinches/scrolls out vs in
    map.on('zoomend', () => {
      if (!is3DRef.current) return;
      const z = map.getZoom();
      const currentPitch = map.getPitch();
      const targetPitch = computeAdaptivePitch(z, true);
      if ((z < 12.6 && currentPitch > 26) || (z >= 14.2 && currentPitch < 35)) {
        map.easeTo({
          pitch: targetPitch,
          duration: reducedMotionRef.current ? 0 : 220,
        });
      }
    });

    map.on('error', () => {
      tileErrorCount += 1;
      // Ignore isolated transient tile blips so 3D buildings aren't permanently lost
      if (tileErrorCount < 3) return;
      if (!usedFallback) {
        usedFallback = true;
        map.setStyle(isDark ? FALLBACK_DARK : FALLBACK_LIGHT);
      } else {
        setTileWarning(true);
      }
    });

    mapRef.current = map;
    return () => {
      const c = map.getCenter();
      savedCameraRef.current = {
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
      };
      calloutMarkersRef.current.forEach((m) => m.remove());
      calloutMarkersRef.current = [];
      youMarkerRef.current?.remove();
      youMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      appliedXRayRef.current = null;
      setStyleReady(false);
    };
  }, [isDark]);

  // 2. Toggle 3D buildings & pitch cleanly (yields to Effect 4c during active 3D chase/X-Ray!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    appliedXRayRef.current = null;
    if (activeSession?.isActive && is3D) return;
    if (map.getLayer('wayline-3d-buildings')) {
      map.setPaintProperty(
        'wayline-3d-buildings',
        'fill-extrusion-opacity',
        is3D ? ['interpolate', ['linear'], ['zoom'], 13.3, 0, 14.1, 0.85] : 0
      );
    }
    const z = map.getZoom();
    const targetZoom = is3D && z < 13.8 && !journey ? 14.3 : z;
    map.easeTo({
      zoom: targetZoom,
      pitch: computeAdaptivePitch(targetZoom, is3D),
      bearing: is3D ? -10 : 0,
      duration: reducedMotion ? 0 : 360,
    });
  }, [is3D, styleReady, journey, activeSession?.isActive, reducedMotion]);

  // 3. Step zoom (+ / - rail buttons)
  useEffect(() => {
    if (zoomStepTick === 0) return;
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const nextZoom = Math.max(9.8, Math.min(17.5, map.getZoom() + zoomStepDelta));
    map.easeTo({
      zoom: nextZoom,
      pitch: computeAdaptivePitch(nextZoom, is3D),
      duration: reducedMotion ? 0 : 220,
    });
  }, [zoomStepTick, zoomStepDelta, is3D, styleReady, reducedMotion]);

  // 4. Render real WGS84 route geometry, split travelled/remaining path, on-map distance pills & "You" beacon
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;

    calloutMarkersRef.current.forEach((m) => m.remove());
    calloutMarkersRef.current = [];

    const mutedFeatures: GeoJSON.Feature[] = [];
    const travelledFeatures: GeoJSON.Feature[] = [];
    const walkFeatures: GeoJSON.Feature[] = [];
    const activeWalkFeatures: GeoJSON.Feature[] = [];
    const transitFeatures: GeoJSON.Feature[] = [];
    const stopFeatures: GeoJSON.Feature[] = [];

    if (mutedPreviousJourney && mutedPreviousJourney.geometry.coordinates.length >= 2) {
      mutedFeatures.push({
        type: 'Feature',
        properties: {},
        geometry: mutedPreviousJourney.geometry,
      });
    }

    const activeIdx = activeSession?.isActive ? activeSession.progress.currentLegIndex : null;

    if (journey) {
      journey.legs.forEach((leg, idx) => {
        const isDone = activeIdx !== null && idx < activeIdx;
        const isCurrent = activeIdx !== null && idx === activeIdx;
        const legColour = leg.isBlocked
          ? '#dc2626'
          : leg.lineColour || MODE_COLOURS[leg.mode] || '#0ea5e9';

        if (isDone) {
          if (leg.geometry.coordinates.length >= 2) {
            travelledFeatures.push({
              type: 'Feature',
              properties: {},
              geometry: leg.geometry,
            });
          }
        } else if (isCurrent && activeSession) {
          const trav = activeSession.progress.travelledLegCoords;
          if (trav && trav.length >= 2) {
            travelledFeatures.push({
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: trav },
            });
          }
          const rem =
            activeSession.progress.remainingLegCoords &&
            activeSession.progress.remainingLegCoords.length >= 2
              ? activeSession.progress.remainingLegCoords
              : leg.geometry.coordinates;

          if (rem.length >= 2) {
            const geom: GeoJSON.LineString = { type: 'LineString', coordinates: rem };
            if (leg.mode === 'walking') {
              activeWalkFeatures.push({ type: 'Feature', properties: {}, geometry: geom });
            } else {
              transitFeatures.push({
                type: 'Feature',
                properties: { colour: legColour },
                geometry: geom,
              });
            }

            // Floating active distance / stops callout pill right on the route
            const mid = rem[Math.floor(rem.length / 2)];
            const badgeText =
              leg.mode === 'walking'
                ? formatDistanceMetres(
                    activeSession.progress.liveRemainingMetres ??
                      leg.distanceMetres ??
                      leg.estimatedDurationMinutes * 75
                  )
                : `${leg.serviceName} · ${
                    activeSession.progress.liveRemainingStops ??
                    leg.intermediateStops.length + 1
                  } stops`;
            const el = document.createElement('div');
            el.className = 'wl-map-pill';
            el.textContent = badgeText;
            const bg = leg.mode === 'walking' ? '#facc15' : legColour;
            el.style.background = bg;
            el.style.color = leg.mode === 'walking' ? '#111318' : contrastingInk(bg);
            el.style.border = `1.5px solid ${isDark ? '#14171d' : '#ffffff'}`;
            calloutMarkersRef.current.push(
              new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -8] })
                .setLngLat(mid)
                .addTo(map)
            );
          }
        } else {
          if (leg.geometry.coordinates.length >= 2) {
            if (leg.mode === 'walking') {
              if (activeIdx === null && idx === 0) {
                activeWalkFeatures.push({ type: 'Feature', properties: {}, geometry: leg.geometry });
              } else {
                walkFeatures.push({ type: 'Feature', properties: {}, geometry: leg.geometry });
              }
            } else {
              transitFeatures.push({
                type: 'Feature',
                properties: { colour: legColour },
                geometry: leg.geometry,
              });
            }

            // Preview distance / service pill badges (skip tiny <150m walks near destination pin to avoid overlap)
            if (activeIdx === null && idx < 4) {
              const mid = leg.geometry.coordinates[Math.floor(leg.geometry.coordinates.length / 2)];
              const dist = leg.distanceMetres ?? leg.estimatedDurationMinutes * 75;
              const label =
                leg.mode === 'walking'
                  ? dist >= 150
                    ? formatDistanceMetres(dist)
                    : null
                  : `${leg.serviceName} · ${leg.estimatedDurationMinutes} min`;
              if (label && mid) {
                const el = document.createElement('div');
                el.className = 'wl-map-pill';
                el.textContent = label;
                const bg = leg.mode === 'walking' ? '#facc15' : legColour;
                el.style.background = bg;
                el.style.color = leg.mode === 'walking' ? '#111318' : contrastingInk(bg);
                el.style.border = `1.5px solid ${isDark ? '#14171d' : '#ffffff'}`;
                calloutMarkersRef.current.push(
                  new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -8] })
                    .setLngLat(mid)
                    .addTo(map)
                );
              }
            }
          }
        }

        // Boarding / closed-stop / verified replacement stop pins
        if (!isDone) {
          const startPt = leg.geometry.coordinates[0];
          if (startPt) {
            const isClosed = leg.boardingStopStatus?.category === 'reported_closure';
            stopFeatures.push({
              type: 'Feature',
              properties: {
                radius: isClosed ? 7.5 : 5.5,
                fill: isClosed ? '#dc2626' : '#ffffff',
                stroke: isClosed ? '#ffffff' : '#111318',
                stopId: leg.boardingStopId || leg.boardingStop?.id || '',
                stopName: leg.startLocation.name,
              },
              geometry: { type: 'Point', coordinates: startPt },
            });

            const repCoords = leg.boardingStopStatus?.replacementStop?.coordinates;
            if (repCoords) {
              activeWalkFeatures.push({
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: [startPt, [repCoords.lon, repCoords.lat]],
                },
              });
              stopFeatures.push({
                type: 'Feature',
                properties: {
                  radius: 6.8,
                  fill: '#16a34a',
                  stroke: '#ffffff',
                  stopId: leg.boardingStopStatus?.replacementStop?.stopId || '',
                  stopName: leg.boardingStopStatus?.replacementStop?.name || '',
                },
                geometry: { type: 'Point', coordinates: [repCoords.lon, repCoords.lat] },
              });
            }
          }
        }
      });

      // Elevated green Destination Pin Callout
      const destCoord = journey.geometry.coordinates[journey.geometry.coordinates.length - 1];
      if (destCoord) {
        const cleanedDest = journey.destination.name
          .split(',')[0]
          .replace(/\s+(Underground Station|Rail Station|DLR Station|Overground Station|Station)$/i, '')
          .trim();
        const shortDest =
          cleanedDest.length > 22 ? `${cleanedDest.slice(0, 21).trim()}…` : cleanedDest;
        const wrap = document.createElement('div');
        wrap.className = 'wl-dest-pin-wrap';
        const pill = document.createElement('div');
        pill.className = 'wl-dest-pin-pill';
        pill.textContent = shortDest || 'Destination';
        const stem = document.createElement('div');
        stem.className = 'wl-dest-pin-stem';
        const dot = document.createElement('div');
        dot.className = 'wl-dest-pin-dot';
        wrap.append(pill, stem, dot);
        calloutMarkersRef.current.push(
          new maplibregl.Marker({ element: wrap, anchor: 'bottom' })
            .setLngLat(destCoord)
            .addTo(map)
        );
      }
    }

    const setData = (id: string, features: GeoJSON.Feature[]) => {
      const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features });
    };
    setData('wayline-muted', mutedFeatures);
    setData('wayline-travelled', travelledFeatures);
    setData('wayline-walk', walkFeatures);
    setData('wayline-active-walk', activeWalkFeatures);
    setData('wayline-transit', transitFeatures);
    setData('wayline-stops', stopFeatures);

    // Interactive nearby London stations & bus stops
    const nearbyFeatures: GeoJSON.Feature[] = nearbyStops
      .filter((s) => isValidCoordinates(s.coordinates))
      .map((s) => {
        const isRail = s.modes.some((m) => m !== 'public-bus');
        return {
          type: 'Feature',
          properties: {
            stopId: s.id,
            stopName: s.name,
            radius: isRail ? 6.4 : 5.2,
            fill: isRail ? '#0ea5e9' : '#e1251b',
          },
          geometry: { type: 'Point', coordinates: [s.coordinates.lon, s.coordinates.lat] },
        };
      });
    setData('wayline-nearby-stops', nearbyFeatures);

    // Live "You" directional beacon (hidden only while riding inside a 3D Bus or 3D Tube/Rail vehicle!)
    const activeTransitLeg = activeSession?.isActive
      ? activeSession.journey.legs[activeSession.progress.currentLegIndex]
      : null;
    const hideFlatYouFor3DVehicle = Boolean(
      is3D &&
        activeSession?.isActive &&
        activeSession.progress.phase === 'in_transit' &&
        activeTransitLeg &&
        activeTransitLeg.mode !== 'walking'
    );

    if (liveGps && isValidCoordinates(liveGps) && !hideFlatYouFor3DVehicle) {
      if (!youMarkerRef.current) {
        const wrap = document.createElement('div');
        wrap.className = 'wl-you-wrap';
        const stage = document.createElement('div');
        stage.className = 'wl-you-beacon-stage';
        const cone = document.createElement('div');
        cone.className = 'wl-you-cone';
        youConeRef.current = cone;
        const dot = document.createElement('div');
        dot.className = 'wl-you-dot';
        stage.append(cone, dot);
        const pill = document.createElement('div');
        pill.className = 'wl-you-pill';
        pill.textContent = 'You';
        wrap.append(stage, pill);
        youMarkerRef.current = new maplibregl.Marker({
          element: wrap,
          anchor: 'top',
          offset: [0, -9],
        })
          .setLngLat([liveGps.lon, liveGps.lat])
          .addTo(map);
      } else {
        youMarkerRef.current.setLngLat([liveGps.lon, liveGps.lat]);
      }

      if (youConeRef.current) {
        const heading = liveHeadingRef.current;
        if (typeof heading === 'number' && Number.isFinite(heading)) {
          const relDeg = heading - map.getBearing();
          youConeRef.current.dataset.active = 'true';
          youConeRef.current.style.transform = `rotate(${relDeg}deg)`;
        } else {
          youConeRef.current.dataset.active = 'false';
        }
      }
    } else if (youMarkerRef.current) {
      youMarkerRef.current.remove();
      youMarkerRef.current = null;
      youConeRef.current = null;
    }
    // Depend on structural leg/phase/GPS changes rather than 1 Hz underground progress ticks
    // so DOM Markers aren't destroyed and recreated every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    journey?.id,
    activeSession?.isActive,
    activeSession?.journey.id,
    activeSession?.progress.currentLegIndex,
    activeSession?.progress.phase,
    activeSession?.progress.travelledLegCoords,
    activeSession?.progress.remainingLegCoords,
    mutedPreviousJourney?.id,
    nearbyStops,
    liveGps,
    styleReady,
    isDark,
    is3D,
  ]);

  // 4c. Mode-Aware 3D Vehicles, X-Ray Glass Layer Ordering & Rear-Top Chase Camera
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;

    const clear3DScene = () => {
      const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
      (map.getSource('wayline-3d-vehicles') as maplibregl.GeoJSONSource | undefined)?.setData(emptyFc);
      (map.getSource('wayline-3d-shadows') as maplibregl.GeoJSONSource | undefined)?.setData(emptyFc);
      (map.getSource('wayline-3d-stations') as maplibregl.GeoJSONSource | undefined)?.setData(emptyFc);
    };

    const applyXRayMode = (isXRay: boolean) => {
      if (appliedXRayRef.current === isXRay) return;
      appliedXRayRef.current = isXRay;

      if (map.getLayer('wayline-3d-buildings')) {
        try {
          if (isXRay && map.getLayer('wayline-stops-layer')) {
            // Move translucent glass buildings ABOVE 3D train & station pillars so MapLibre's depth buffer never erases them!
            map.moveLayer('wayline-3d-buildings', 'wayline-stops-layer');
          } else if (!isXRay && map.getLayer('wayline-muted-line')) {
            // Keep routes & 3D bus cleanly visible above architectural towers in Walk/Bus/Overview modes
            map.moveLayer('wayline-3d-buildings', 'wayline-muted-line');
          }
        } catch {
          // Layer may not exist on fallback basemaps
        }
        map.setPaintProperty(
          'wayline-3d-buildings',
          'fill-extrusion-color',
          isXRay
            ? isDark
              ? '#24324a'
              : '#cbd5e1'
            : isDark
              ? '#1e232d'
              : '#dadfe7'
        );
        map.setPaintProperty(
          'wayline-3d-buildings',
          'fill-extrusion-opacity',
          !is3D
            ? 0
            : isXRay
              ? 0.38
              : ['interpolate', ['linear'], ['zoom'], 13.3, 0, 14.1, 0.85]
        );
      }
      if (map.getLayer('wayline-tunnel-casing-layer')) {
        map.setPaintProperty('wayline-tunnel-casing-layer', 'line-opacity', isXRay ? 0.78 : 0);
      }
      if (map.getLayer('wayline-transit-glow')) {
        map.setPaintProperty('wayline-transit-glow', 'line-width', isXRay ? 22 : 16);
        map.setPaintProperty('wayline-transit-glow', 'line-opacity', isXRay ? 0.48 : 0.34);
      }
    };

    if (!activeSession?.isActive || !is3D) {
      clear3DScene();
      applyXRayMode(false);
      prevPoseRef.current = null;
      chaseBearingRef.current = null;
      lastCameraTargetRef.current = null;
      return;
    }

    const activeLeg = activeSession.journey.legs[activeSession.progress.currentLegIndex];
    if (!activeLeg || activeLeg.geometry.coordinates.length < 2) {
      clear3DScene();
      applyXRayMode(false);
      return;
    }

    const lastGps = activeSession.progress.lastKnownGps;
    const renderPose = (pose: ActiveVehiclePose, allowCamera: boolean) => {
      const xRay = shouldUseXRayMode({
        is3D,
        phase: activeSession.progress.phase,
        mode: activeLeg.mode,
        source: pose.source,
      });
      applyXRayMode(xRay);

      const scene = buildExtrusionScene({
        leg: activeLeg,
        pose,
        phase: activeSession.progress.phase,
        is3D,
        isDark,
      });
      (map.getSource('wayline-3d-vehicles') as maplibregl.GeoJSONSource | undefined)?.setData(scene.vehicles);
      (map.getSource('wayline-3d-shadows') as maplibregl.GeoJSONSource | undefined)?.setData(scene.shadows);
      (map.getSource('wayline-3d-stations') as maplibregl.GeoJSONSource | undefined)?.setData(scene.stations);

      if (allowCamera && followUser) {
        const modeKey = `${activeSession.journey.id}:${activeSession.progress.currentLegIndex}:${activeSession.progress.phase}:${recenterTick}`;
        const prevCam = lastCameraTargetRef.current;
        const snapNow = !prevCam || prevCam.key !== modeKey;

        const cam = computeChaseCamera({
          pose,
          mode: activeLeg.mode,
          phase: activeSession.progress.phase,
          is3D,
          compassHeadingDeg: liveHeadingRef.current,
          previousBearingDeg: snapNow ? null : chaseBearingRef.current,
          isStationary: (lastGps?.speedMps ?? 0) < 0.4,
        });
        chaseBearingRef.current = cam.bearing;

        const distShift = prevCam ? haversineMetres(prevCam.center, cam.center) : 999;
        const bearingShift = prevCam
          ? Math.abs(shortestAngleDeltaDeg(prevCam.bearing, cam.bearing))
          : 999;

        if (snapNow || distShift > 4 || bearingShift > 4) {
          lastCameraTargetRef.current = {
            center: cam.center,
            bearing: cam.bearing,
            key: modeKey,
          };
          map.easeTo({
            center: [cam.center.lon, cam.center.lat],
            zoom: cam.zoom,
            pitch: cam.pitch,
            bearing: cam.bearing,
            padding: {
              top: Math.max(72, topPaddingPx),
              bottom: Math.max(190, bottomPaddingPx),
              left: 36,
              right: 48,
            },
            duration: reducedMotion ? 0 : 600,
          });
        }
      }
    };

    const initialPose = resolveActiveVehiclePose({
      leg: activeLeg,
      progress: activeSession.progress,
      liveGps: liveGps ?? (lastGps ? { lat: lastGps.lat, lon: lastGps.lon } : null),
      liveGpsAccuracyM: lastGps?.accuracy ?? null,
      liveGpsTimestampMs: lastGps?.timestamp ?? null,
      nowMs: Date.now(),
    });
    if (!initialPose) {
      clear3DScene();
      return;
    }

    let rafId: number | null = null;
    let intervalId: number | null = null;

    if (initialPose.source === 'estimated_underground' && !reducedMotion) {
      // Smooth 4 Hz underground train glide along the TfL curve (0% CPU when tab is hidden)
      renderPose(initialPose, true);
      prevPoseRef.current = initialPose;
      intervalId = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        const freshPose = resolveActiveVehiclePose({
          leg: activeLeg,
          progress: activeSession.progress,
          liveGps: liveGps ?? (lastGps ? { lat: lastGps.lat, lon: lastGps.lon } : null),
          liveGpsAccuracyM: lastGps?.accuracy ?? null,
          liveGpsTimestampMs: lastGps?.timestamp ?? null,
          nowMs: Date.now(),
        });
        if (freshPose) {
          prevPoseRef.current = freshPose;
          renderPose(freshPose, true);
        }
      }, 250);
    } else if (
      !reducedMotion &&
      prevPoseRef.current &&
      haversineMetres(prevPoseRef.current.point, initialPose.point) > 1 &&
      haversineMetres(prevPoseRef.current.point, initialPose.point) < 600
    ) {
      // Event-driven 650ms surface glide between GPS fixes, then 0% idle CPU!
      const startPose = prevPoseRef.current;
      const startFrac = startPose.fraction;
      const endFrac = initialPose.fraction;
      const t0 = performance.now();
      const durationMs = 650;
      let cameraUpdated = false;

      const stepFrame = (now: number) => {
        const u = Math.min(1, (now - t0) / durationMs);
        const eased = 1 - Math.pow(1 - u, 3);
        const interpFrac = startFrac + (endFrac - startFrac) * eased;
        const sampled = samplePolylineByFraction(activeLeg.geometry.coordinates, interpFrac);
        const framePose: ActiveVehiclePose = sampled
          ? { ...initialPose, ...sampled }
          : initialPose;
        renderPose(framePose, !cameraUpdated);
        cameraUpdated = true;
        if (u < 1) {
          rafId = window.requestAnimationFrame(stepFrame);
        } else {
          prevPoseRef.current = initialPose;
        }
      };
      rafId = window.requestAnimationFrame(stepFrame);
    } else {
      renderPose(initialPose, true);
      prevPoseRef.current = initialPose;
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [
    activeSession,
    liveGps,
    followUser,
    is3D,
    isDark,
    reducedMotion,
    recenterTick,
    topPaddingPx,
    bottomPaddingPx,
    styleReady,
  ]);

  // 4b. Keep compass heading cone smoothly aligned with device heading & map rotation
  useEffect(() => {
    const map = mapRef.current;
    const syncCone = () => {
      const cone = youConeRef.current;
      if (!cone || !map) return;
      if (typeof liveHeadingDeg === 'number' && Number.isFinite(liveHeadingDeg)) {
        const relDeg = liveHeadingDeg - map.getBearing();
        cone.dataset.active = 'true';
        cone.style.transform = `rotate(${relDeg}deg)`;
      } else {
        cone.dataset.active = 'false';
      }
    };
    syncCone();
    if (!map) return;
    map.on('rotate', syncCone);
    return () => {
      map.off('rotate', syncCone);
    };
  }, [liveHeadingDeg, styleReady]);

  // 5. Skippable Route Preview Glider Animation
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const src = map.getSource('wayline-glider') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    if (!journey || activeSession?.isActive || reducedMotion || journey.geometry.coordinates.length < 2) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const pts = journey.geometry.coordinates;
    const transitLeg = journey.legs.find((l) => l.mode !== 'walking');
    const colour = transitLeg?.lineColour || (transitLeg ? MODE_COLOURS[transitLeg.mode] : '#0ea5e9');
    let step = 0;
    const totalSteps = 34;

    const timer = window.setInterval(() => {
      if (step > totalSteps) {
        src.setData({ type: 'FeatureCollection', features: [] });
        window.clearInterval(timer);
        return;
      }
      const exact = (step / totalSteps) * (pts.length - 1);
      const idxA = Math.min(pts.length - 1, Math.floor(exact));
      const idxB = Math.min(pts.length - 1, idxA + 1);
      const frac = exact - idxA;
      const lon = pts[idxA][0] + (pts[idxB][0] - pts[idxA][0]) * frac;
      const lat = pts[idxA][1] + (pts[idxB][1] - pts[idxA][1]) * frac;
      src.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { colour },
            geometry: { type: 'Point', coordinates: [lon, lat] },
          },
        ],
      });
      step++;
    }, 52);

    return () => {
      window.clearInterval(timer);
      src.setData({ type: 'FeatureCollection', features: [] });
    };
  }, [journey, activeSession?.isActive, replayTick, reducedMotion, styleReady]);

  // 6. Pitch-safe framing inside exact measured viewport window (yields to 3D chase camera when active in 3D!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    if (activeSession?.isActive && is3D && followUser) return;

    const coords: [number, number][] = [];
    if (activeSession?.isActive) {
      const rem = activeSession.progress.remainingLegCoords;
      const legCoords =
        rem && rem.length >= 2
          ? rem
          : activeSession.journey.legs[activeSession.progress.currentLegIndex]?.geometry
              .coordinates ?? activeSession.journey.geometry.coordinates;
      if (liveGps && isValidCoordinates(liveGps) && legCoords.length > 0) {
        const legStart = legCoords[0];
        const dLat = (liveGps.lat - legStart[1]) * 111_320;
        const dLon = (liveGps.lon - legStart[0]) * 69_000;
        if (Math.hypot(dLat, dLon) <= 2_500) {
          coords.push([liveGps.lon, liveGps.lat]);
        }
      }
      coords.push(...legCoords);
    } else if (journey && journey.geometry.coordinates.length > 0) {
      coords.push(...journey.geometry.coordinates);
    } else if (liveGps && isValidCoordinates(liveGps)) {
      coords.push([liveGps.lon, liveGps.lat]);
    }

    if (coords.length === 0) return;

    if (coords.length === 1) {
      const z = is3D ? 15.2 : 14.8;
      map.easeTo({
        center: coords[0],
        zoom: z,
        pitch: computeAdaptivePitch(z, is3D),
        bearing: is3D ? -10 : 0,
        padding: { top: topPaddingPx, bottom: bottomPaddingPx, left: 40, right: 40 },
        duration: reducedMotion ? 0 : 420,
      });
      return;
    }

    const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
    for (const pt of coords) bounds.extend(pt);

    // Estimate zoom to pick fast adaptive 3D pitch without horizon tile thrashing
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    const spanDeg = Math.max(Math.abs(ne.lat - sw.lat), Math.abs(ne.lng - sw.lng) * 0.65, 0.002);
    const estZoom = Math.max(10.2, Math.min(16.0, Math.log2(0.42 / spanDeg) + 10));

    map.fitBounds(bounds, {
      padding: {
        top: Math.max(72, topPaddingPx),
        bottom: Math.max(180, bottomPaddingPx),
        left: 52,
        right: 68,
      },
      maxZoom: 16.0,
      pitch: computeAdaptivePitch(estZoom, is3D),
      bearing: is3D && estZoom >= 13.0 ? -10 : 0,
      duration: reducedMotion ? 0 : 440,
    });
  }, [
    journey?.id,
    activeSession?.progress.currentLegIndex,
    activeSession?.progress.phase,
    recenterTick,
    replayTick,
    topPaddingPx,
    bottomPaddingPx,
    styleReady,
    is3D,
    reducedMotion,
  ]);

  // 7. Smoothly follow live 5–10s GPS updates when followUser is active
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !liveGps || !isValidCoordinates(liveGps)) return;

    if (!initialGpsCenteredRef.current && !journey) {
      initialGpsCenteredRef.current = true;
      const z = is3D ? 15.0 : 14.6;
      map.easeTo({
        center: [liveGps.lon, liveGps.lat],
        zoom: z,
        pitch: computeAdaptivePitch(z, is3D),
        bearing: is3D ? -10 : 0,
        padding: { top: topPaddingPx, bottom: bottomPaddingPx, left: 32, right: 32 },
        duration: reducedMotion ? 0 : 420,
      });
      return;
    }

    if (!followUser) return;

    if (activeSession?.isActive) {
      if (is3D) return; // Handled smoothly by Effect 4c rear-top 3D chase camera!
      const rem = activeSession.progress.remainingLegCoords?.slice(0, 6) ?? [];
      const firstRem = rem[0];
      const nearActiveRoute =
        !firstRem ||
        Math.hypot(
          (liveGps.lat - firstRem[1]) * 111_320,
          (liveGps.lon - firstRem[0]) * 69_000
        ) <= 2_500;
      if (!nearActiveRoute) return;
      const bounds = new maplibregl.LngLatBounds([liveGps.lon, liveGps.lat], [liveGps.lon, liveGps.lat]);
      for (const pt of rem) bounds.extend(pt);
      map.fitBounds(bounds, {
        padding: {
          top: Math.max(76, topPaddingPx),
          bottom: Math.max(200, bottomPaddingPx),
          left: 52,
          right: 68,
        },
        maxZoom: 16.0,
        pitch: computeAdaptivePitch(15.2, is3D),
        duration: reducedMotion ? 0 : 420,
      });
    } else if (!journey) {
      const z = Math.max(map.getZoom(), is3D ? 14.5 : 13.8);
      map.easeTo({
        center: [liveGps.lon, liveGps.lat],
        zoom: z,
        pitch: computeAdaptivePitch(z, is3D),
        padding: { top: topPaddingPx, bottom: bottomPaddingPx, left: 32, right: 32 },
        duration: reducedMotion ? 0 : 420,
      });
    }
  }, [liveGps, followUser, activeSession, journey, styleReady, is3D, topPaddingPx, bottomPaddingPx, reducedMotion]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--wl-bg)]">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Interactive 3D London transport map"
      />
      {tileWarning && (
        <div
          role="status"
          className="pointer-events-none absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full border border-amber-500 bg-[var(--wl-warn-surface)] px-3.5 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300 shadow-lg"
        >
          Map background tiles offline — route geometry still shown
        </div>
      )}
    </div>
  );
}
