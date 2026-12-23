'use client';

import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { DEFAULT_LONDON_CENTER, MODE_COLOURS } from '@/domain/constants';
import { formatDistanceMetres, isValidCoordinates } from '@/domain/geo';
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

  const [styleReady, setStyleReady] = useState(false);
  const [tileWarning, setTileWarning] = useState(false);

  is3DRef.current = is3D;
  reducedMotionRef.current = reducedMotion;
  onUserDragRef.current = onUserDrag;
  onSelectStopRef.current = onSelectStop;
  liveHeadingRef.current = liveHeadingDeg;

  // 1. Initialize MapLibre GL JS with real 3D extruded London buildings + fast zoomed-out loading
  useEffect(() => {
    if (!containerRef.current) return;
    let usedFallback = false;
    maplibregl.setWorkerUrl('/maplibre-gl-worker.js');

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: isDark ? STYLE_DARK : STYLE_LIGHT,
      center: [DEFAULT_LONDON_CENTER.lon, DEFAULT_LONDON_CENTER.lat],
      zoom: 14.2,
      pitch: computeAdaptivePitch(14.2, is3DRef.current),
      bearing: is3DRef.current ? -10 : 0,
      attributionControl: false,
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
      if (!usedFallback) {
        usedFallback = true;
        map.setStyle(isDark ? FALLBACK_DARK : FALLBACK_LIGHT);
      } else {
        setTileWarning(true);
      }
    });

    mapRef.current = map;
    return () => {
      calloutMarkersRef.current.forEach((m) => m.remove());
      calloutMarkersRef.current = [];
      youMarkerRef.current?.remove();
      youMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setStyleReady(false);
    };
  }, [isDark]);

  // 2. Toggle 3D buildings & pitch cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    if (map.getLayer('wayline-3d-buildings')) {
      map.setPaintProperty(
        'wayline-3d-buildings',
        'fill-extrusion-opacity',
        is3D ? ['interpolate', ['linear'], ['zoom'], 13.3, 0, 14.1, 0.9] : 0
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
  }, [is3D, styleReady, journey, reducedMotion]);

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

    // Live "You" directional beacon (dot + compass cone + non-overlapping "You" pill cleanly below!)
    if (liveGps && isValidCoordinates(liveGps)) {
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
  }, [journey, activeSession, mutedPreviousJourney, nearbyStops, liveGps, styleReady, isDark]);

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

  // 6. Pitch-safe framing inside exact measured viewport window (topPaddingPx .. bottomPaddingPx)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;

    const coords: [number, number][] = [];
    if (activeSession?.isActive) {
      const rem = activeSession.progress.remainingLegCoords;
      const legCoords =
        rem && rem.length >= 2
          ? rem
          : activeSession.journey.legs[activeSession.progress.currentLegIndex]?.geometry
              .coordinates ?? activeSession.journey.geometry.coordinates;
      if (liveGps && isValidCoordinates(liveGps)) {
        coords.push([liveGps.lon, liveGps.lat]);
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
      const rem = activeSession.progress.remainingLegCoords?.slice(0, 6) ?? [];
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
