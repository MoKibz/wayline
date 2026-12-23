'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { MODE_COLOURS } from '@/domain/constants';
import { computeRouteBounds, projectGeoToScene, type GeoBounds } from '@/domain/geo';
import { isTransitLeg } from '@/domain/scoring';
import type { Journey, JourneyLeg } from '@/domain/types';
import {
  BusShelterModel,
  DoubleDeckerBusModel,
  PedestrianModel,
  RailTrainModel,
  RouteEndpointBeacon,
  StationPortalModel,
} from './TransportModels3D';
import { isLowPowerDevice } from './webgl-detect';

export type CameraPreset = 'overview' | 'active-segment' | 'top-down';

interface ProjectedLeg {
  leg: JourneyLeg;
  points: [number, number, number][];
  colour: string;
  startRatio: number;
  endRatio: number;
}

interface BuildingBlock {
  position: [number, number, number];
  size: [number, number, number];
  tint: number;
}

interface TreeItem {
  position: [number, number, number];
  scale: number;
}

/**
 * Generates a deterministic stylised miniature London cityscape around — never blocking —
 * the projected route corridor so the journey path remains crisp and readable (Section 21).
 */
function generateCityEnvironment(
  routePoints: [number, number, number][],
  lowPower: boolean
): { buildings: BuildingBlock[]; trees: TreeItem[] } {
  const buildings: BuildingBlock[] = [];
  const trees: TreeItem[] = [];
  const step = lowPower ? 2.6 : 1.95;
  const extent = 16;

  // Deterministic hash function
  const hash = (gx: number, gz: number) => {
    const n = Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };

  const tooCloseToRoute = (x: number, z: number, minDist: number) => {
    for (let i = 0; i < routePoints.length; i += 2) {
      const dx = routePoints[i][0] - x;
      const dz = routePoints[i][2] - z;
      if (dx * dx + dz * dz < minDist * minDist) return true;
    }
    return false;
  };

  for (let gx = -extent; gx <= extent; gx += step) {
    for (let gz = -extent; gz <= extent; gz += step) {
      const r1 = hash(gx, gz);
      const r2 = hash(gz + 19, gx - 7);
      const x = gx + (r1 - 0.5) * 0.7;
      const z = gz + (r2 - 0.5) * 0.7;

      if (x * x + z * z > extent * extent * 1.15) continue;
      if (tooCloseToRoute(x, z, 1.35)) continue;

      if (r1 > 0.78) {
        trees.push({
          position: [x, 0, z],
          scale: 0.75 + r2 * 0.5,
        });
      } else if (r1 > 0.22) {
        const w = 0.65 + r1 * 0.75;
        const d = 0.65 + r2 * 0.75;
        const distFromCenter = Math.sqrt(x * x + z * z);
        const h =
          distFromCenter < 7 && r2 > 0.72
            ? 1.6 + r1 * 1.9 // London financial cluster towers
            : 0.42 + r2 * 1.05;
        buildings.push({
          position: [x, h / 2, z],
          size: [w, h, d],
          tint: Math.floor(r1 * 3),
        });
      }
    }
  }

  return { buildings, trees };
}

function InstancedCityBlocks({
  buildings,
  trees,
  isDark,
}: {
  buildings: BuildingBlock[];
  trees: TreeItem[];
  isDark: boolean;
}) {
  const buildingMeshRef = useRef<THREE.InstancedMesh>(null);
  const treeCrownRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = buildingMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const palette = isDark
      ? ['#16243d', '#1d3050', '#23385e']
      : ['#cbd5e1', '#dbe4f0', '#bac8dc'];
    const color = new THREE.Color();

    buildings.forEach((b, i) => {
      dummy.position.set(b.position[0], b.position[1], b.position[2]);
      dummy.scale.set(b.size[0], b.size[1], b.size[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(palette[b.tint % palette.length]);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [buildings, isDark]);

  useEffect(() => {
    const mesh = treeCrownRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    trees.forEach((t, i) => {
      dummy.position.set(t.position[0], 0.28 * t.scale, t.position[2]);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [trees]);

  return (
    <group>
      {buildings.length > 0 && (
        <instancedMesh
          ref={buildingMeshRef}
          args={[undefined, undefined, buildings.length]}
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.65} metalness={0.12} />
        </instancedMesh>
      )}
      {trees.length > 0 && (
        <instancedMesh
          ref={treeCrownRef}
          args={[undefined, undefined, trees.length]}
        >
          <dodecahedronGeometry args={[0.24, 0]} />
          <meshStandardMaterial
            color={isDark ? '#14532d' : '#4ade80'}
            roughness={0.8}
          />
        </instancedMesh>
      )}
    </group>
  );
}

function CameraRig({
  preset,
  activeTarget,
  controlsRef,
  reducedMotion,
}: {
  preset: CameraPreset;
  activeTarget: [number, number, number];
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  reducedMotion: boolean;
}) {
  const { camera } = useThree();
  const desiredPos = useRef(new THREE.Vector3(0, 14, 18));
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));
  const animatingFrames = useRef(0);

  useEffect(() => {
    if (preset === 'top-down') {
      desiredPos.current.set(0, 25, 0.01);
      desiredTarget.current.set(0, 0, 0);
    } else if (preset === 'active-segment') {
      desiredPos.current.set(
        activeTarget[0] + 4.5,
        7.5,
        activeTarget[2] + 7.5
      );
      desiredTarget.current.set(activeTarget[0], 0.2, activeTarget[2]);
    } else {
      desiredPos.current.set(0, 13.5, 17.5);
      desiredTarget.current.set(0, 0, 0);
    }

    if (reducedMotion) {
      camera.position.copy(desiredPos.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(desiredTarget.current);
        controlsRef.current.update();
      }
      animatingFrames.current = 0;
    } else {
      animatingFrames.current = 55;
    }
  }, [preset, activeTarget, camera, controlsRef, reducedMotion]);

  useFrame(() => {
    if (animatingFrames.current <= 0) return;
    animatingFrames.current -= 1;
    camera.position.lerp(desiredPos.current, 0.1);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(desiredTarget.current, 0.12);
      controlsRef.current.update();
    }
  });

  return null;
}

function SceneContent({
  projectedLegs,
  mutedPoints,
  activeLegIndex,
  isPlaying,
  onPlaybackProgress,
  onPlaybackFinish,
  preset,
  isDark,
  reducedMotion,
  lowPower,
}: {
  projectedLegs: ProjectedLeg[];
  mutedPoints: [number, number, number][];
  activeLegIndex: number | null;
  isPlaying: boolean;
  onPlaybackProgress: (legLabel: string, ratio: number) => void;
  onPlaybackFinish: () => void;
  preset: CameraPreset;
  isDark: boolean;
  reducedMotion: boolean;
  lowPower: boolean;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const progressRef = useRef(reducedMotion ? 1 : 0);
  const [vehicleState, setVehicleState] = useState<{
    pos: [number, number, number];
    rotY: number;
    leg: JourneyLeg | null;
    colour: string;
    revealRatio: number;
  }>({
    pos: [0, 0, 0],
    rotY: 0,
    leg: projectedLegs[0]?.leg ?? null,
    colour: projectedLegs[0]?.colour ?? '#00d8ff',
    revealRatio: 1,
  });

  const allPoints = useMemo(
    () => projectedLegs.flatMap((pl) => pl.points),
    [projectedLegs]
  );

  const city = useMemo(
    () => generateCityEnvironment(allPoints, lowPower),
    [allPoints, lowPower]
  );

  useEffect(() => {
    if (isPlaying && !reducedMotion) {
      progressRef.current = 0;
    } else {
      progressRef.current = 1;
    }
  }, [isPlaying, projectedLegs, reducedMotion]);

  useFrame((_, delta) => {
    if (projectedLegs.length === 0) return;

    if (isPlaying && !reducedMotion && progressRef.current < 1) {
      const totalDurationSec = 5.2;
      progressRef.current = Math.min(1, progressRef.current + delta / totalDurationSec);
      if (progressRef.current >= 1) {
        onPlaybackFinish();
      }
    }

    const r =
      !isPlaying && activeLegIndex !== null && projectedLegs[activeLegIndex]
        ? (projectedLegs[activeLegIndex].startRatio +
            projectedLegs[activeLegIndex].endRatio) /
          2
        : Math.min(1, Math.max(0, progressRef.current));

    const currentLegItem =
      projectedLegs.find((pl) => r <= pl.endRatio) ||
      projectedLegs[projectedLegs.length - 1];

    if (!currentLegItem || currentLegItem.points.length === 0) return;

    const span = Math.max(0.0001, currentLegItem.endRatio - currentLegItem.startRatio);
    const localT = Math.min(1, Math.max(0, (r - currentLegItem.startRatio) / span));
    const exactIdx = localT * (currentLegItem.points.length - 1);
    const idxA = Math.floor(exactIdx);
    const idxB = Math.min(currentLegItem.points.length - 1, idxA + 1);
    const frac = exactIdx - idxA;

    const pA = currentLegItem.points[idxA];
    const pB = currentLegItem.points[idxB];
    const x = pA[0] + (pB[0] - pA[0]) * frac;
    const z = pA[2] + (pB[2] - pA[2]) * frac;
    const rotY = pB[0] !== pA[0] || pB[2] !== pA[2] ? Math.atan2(pB[0] - pA[0], pB[2] - pA[2]) : 0;

    onPlaybackProgress(currentLegItem.leg.serviceName, r);
    setVehicleState({
      pos: [x, 0.04, z],
      rotY,
      leg: currentLegItem.leg,
      colour: currentLegItem.colour,
      revealRatio: isPlaying && !reducedMotion ? progressRef.current : 1,
    });
  });

  const activeFocusTarget = useMemo<[number, number, number]>(() => {
    if (activeLegIndex !== null && projectedLegs[activeLegIndex]?.points[0]) {
      return projectedLegs[activeLegIndex].points[0];
    }
    return [0, 0, 0];
  }, [activeLegIndex, projectedLegs]);

  const originPoint = allPoints[0] || [-4, 0, 0];
  const destinationPoint = allPoints[allPoints.length - 1] || [4, 0, 0];

  return (
    <>
      <color attach="background" args={[isDark ? '#070d19' : '#e8eff9']} />
      <fog attach="fog" args={[isDark ? '#070d19' : '#e8eff9', 22, 44]} />

      <ambientLight intensity={isDark ? 0.65 : 1.05} />
      <directionalLight
        position={[12, 20, 10]}
        intensity={isDark ? 1.15 : 1.35}
        color={isDark ? '#bae6fd' : '#ffffff'}
      />
      <pointLight position={[0, 8, 0]} intensity={isDark ? 0.7 : 0.3} color="#00d8ff" />

      {/* Ground plate & subtle geographic coordinate grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[56, 56]} />
        <meshStandardMaterial
          color={isDark ? '#0b1324' : '#dde7f5'}
          roughness={0.92}
        />
      </mesh>
      <gridHelper
        args={[
          42,
          28,
          isDark ? '#1e3a5f' : '#94a3b8',
          isDark ? '#111f38' : '#cbd5e1',
        ]}
        position={[0, 0.005, 0]}
      />

      {/* Miniature London architectural blocks & parks */}
      <InstancedCityBlocks
        buildings={city.buildings}
        trees={city.trees}
        isDark={isDark}
      />

      {/* Muted previous disrupted route during reroute animation (Section 25) */}
      {mutedPoints.length >= 2 && (
        <Line
          points={mutedPoints.map(([x, , z]) => [x, 0.06, z])}
          color="#ef4444"
          lineWidth={2.4}
          dashed
          dashSize={0.35}
          gapSize={0.28}
          transparent
          opacity={0.55}
        />
      )}

      {/* Progressive geographically referenced route legs */}
      {projectedLegs.map((pl, idx) => {
        if (pl.points.length < 2) return null;
        const legCompleted = activeLegIndex !== null && idx < activeLegIndex;
        const legCurrent = activeLegIndex === idx;

        // Progressive line draw during preview sequence
        const legReveal =
          vehicleState.revealRatio >= pl.endRatio
            ? 1
            : vehicleState.revealRatio <= pl.startRatio
              ? 0
              : (vehicleState.revealRatio - pl.startRatio) /
                Math.max(0.01, pl.endRatio - pl.startRatio);

        const visibleCount = Math.max(
          2,
          Math.ceil(legReveal * pl.points.length)
        );
        const visiblePts =
          legReveal <= 0
            ? []
            : pl.points
                .slice(0, visibleCount)
                .map(([x, , z]): [number, number, number] => [x, 0.075, z]);

        const isDisrupted = pl.leg.disruptions.length > 0;
        const strokeColor = pl.leg.isBlocked
          ? '#ef4444'
          : isDisrupted
            ? '#f59e0b'
            : pl.colour;

        const firstPt = pl.points[0];

        return (
          <group key={`${pl.leg.id}-${idx}`}>
            {/* Road/track bed under transit corridor */}
            <Line
              points={pl.points.map(([x, , z]) => [x, 0.03, z])}
              color={isDark ? '#1e293b' : '#94a3b8'}
              lineWidth={pl.leg.mode === 'walking' ? 2 : 6}
              transparent
              opacity={0.55}
            />
            {visiblePts.length >= 2 && (
              <Line
                points={visiblePts}
                color={strokeColor}
                lineWidth={legCurrent ? 5.5 : pl.leg.mode === 'walking' ? 3 : 4.4}
                dashed={pl.leg.mode === 'walking'}
                dashSize={0.26}
                gapSize={0.2}
                transparent
                opacity={legCompleted ? 0.38 : 1}
              />
            )}

            {/* Boarding stop shelter / station entrance portal */}
            {isTransitLeg(pl.leg) &&
              firstPt &&
              (pl.leg.mode === 'public-bus' ? (
                <BusShelterModel
                  position={[firstPt[0], 0, firstPt[2]]}
                  isClosed={
                    pl.leg.boardingStopStatus?.category === 'reported_closure'
                  }
                />
              ) : (
                <StationPortalModel
                  position={[firstPt[0], 0, firstPt[2]]}
                  accentColour={strokeColor}
                  isClosed={
                    pl.leg.boardingStopStatus?.category === 'reported_closure'
                  }
                />
              ))}

            {/* Warning beacon above affected leg midpoint */}
            {isDisrupted && (
              <RouteEndpointBeacon
                position={
                  pl.points[Math.floor(pl.points.length / 2)] || firstPt
                }
                kind="warning"
                reducedMotion={reducedMotion}
              />
            )}
          </group>
        );
      })}

      {/* Origin & Destination Beacons */}
      <RouteEndpointBeacon
        position={originPoint}
        kind="origin"
        reducedMotion={reducedMotion}
      />
      <RouteEndpointBeacon
        position={destinationPoint}
        kind="destination"
        reducedMotion={reducedMotion}
      />

      {/* Active low-poly transport model representing journey progress (never claims live vehicle GPS!) */}
      {vehicleState.leg &&
        (vehicleState.leg.mode === 'public-bus' ? (
          <DoubleDeckerBusModel
            position={vehicleState.pos}
            rotationY={vehicleState.rotY}
          />
        ) : vehicleState.leg.mode === 'walking' ||
          vehicleState.leg.mode === 'cycle' ? (
          <PedestrianModel position={vehicleState.pos} />
        ) : (
          <RailTrainModel
            position={vehicleState.pos}
            rotationY={vehicleState.rotY}
            mode={vehicleState.leg.mode}
            accentColour={vehicleState.colour}
          />
        ))}

      <OrbitControls
        ref={controlsRef}
        enableDamping={!reducedMotion}
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2.12}
        minDistance={4}
        maxDistance={34}
      />
      <CameraRig
        preset={preset}
        activeTarget={activeFocusTarget}
        controlsRef={controlsRef}
        reducedMotion={reducedMotion}
      />
    </>
  );
}

export interface LondonScene3DProps {
  journey: Journey | null;
  mutedPreviousJourney?: Journey | null;
  activeLegIndex?: number | null;
  isDark: boolean;
  reducedMotion: boolean;
  onWebGLFailure?: () => void;
}

export default function LondonScene3D({
  journey,
  mutedPreviousJourney,
  activeLegIndex = null,
  isDark,
  reducedMotion,
  onWebGLFailure,
}: LondonScene3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const unmountingRef = useRef(false);
  const glCleanupRef = useRef<(() => void) | null>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [preset, setPreset] = useState<CameraPreset>(
    activeLegIndex !== null ? 'active-segment' : 'overview'
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStageLabel, setCurrentStageLabel] = useState<string>('');
  const lastJourneyIdRef = useRef<string | null>(null);
  const lowPower = useMemo(() => isLowPowerDevice(), []);

  useEffect(() => {
    unmountingRef.current = false;
    return () => {
      unmountingRef.current = true;
      glCleanupRef.current?.();
    };
  }, []);
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.05 }
    );
    observer.observe(el);

    const onVis = () => setIsVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Trigger skippable animated route preview when a new journey is selected
  useEffect(() => {
    if (!journey) return;
    if (journey.id !== lastJourneyIdRef.current) {
      lastJourneyIdRef.current = journey.id;
      setIsPlaying(!reducedMotion);
      setCurrentStageLabel(journey.legs[0]?.serviceName || 'Route overview');
    }
  }, [journey, reducedMotion]);

  useEffect(() => {
    if (activeLegIndex !== null) {
      setPreset('active-segment');
    }
  }, [activeLegIndex]);

  const { projectedLegs, mutedPoints } = useMemo(() => {
    if (!journey || journey.legs.length === 0) {
      return { projectedLegs: [] as ProjectedLeg[], mutedPoints: [] as [number, number, number][] };
    }
    const bounds: GeoBounds | null = computeRouteBounds(journey.legs);
    if (!bounds) {
      return { projectedLegs: [], mutedPoints: [] };
    }

    const totalMins = Math.max(
      1,
      journey.legs.reduce((sum, l) => sum + Math.max(2, l.estimatedDurationMinutes), 0)
    );
    let acc = 0;

    const legs: ProjectedLeg[] = journey.legs.map((leg) => {
      const startRatio = acc / totalMins;
      acc += Math.max(2, leg.estimatedDurationMinutes);
      const endRatio = acc / totalMins;

      const pts = leg.geometry.coordinates.map(([lon, lat]) =>
        projectGeoToScene(lon, lat, bounds)
      );

      return {
        leg,
        points: pts,
        colour: leg.lineColour || MODE_COLOURS[leg.mode] || '#00d8ff',
        startRatio,
        endRatio,
      };
    });

    const muted = (mutedPreviousJourney?.geometry.coordinates || []).map(([lon, lat]) =>
      projectGeoToScene(lon, lat, bounds)
    );

    return { projectedLegs: legs, mutedPoints: muted };
  }, [journey, mutedPreviousJourney]);

  return (
    <div ref={containerRef} className="relative h-full w-full select-none overflow-hidden">
      {isVisible && (
        <Canvas
          dpr={lowPower ? [1, 1.25] : [1, 1.8]}
          camera={{ position: [0, 13.5, 17.5], fov: 42, near: 0.1, far: 90 }}
          gl={{ antialias: !lowPower, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            const onLost = (e: Event) => {
              // Ignore intentional WebGL context release when React unmounts the 3D canvas
              if (unmountingRef.current) return;
              e.preventDefault();
              onWebGLFailure?.();
            };
            gl.domElement.addEventListener('webglcontextlost', onLost);
            glCleanupRef.current = () => {
              gl.domElement.removeEventListener('webglcontextlost', onLost);
            };
          }}
        >
          <SceneContent
            projectedLegs={projectedLegs}
            mutedPoints={mutedPoints}
            activeLegIndex={activeLegIndex}
            isPlaying={isPlaying}
            onPlaybackProgress={(label) => {
              if (label !== currentStageLabel) setCurrentStageLabel(label);
            }}
            onPlaybackFinish={() => setIsPlaying(false)}
            preset={preset}
            isDark={isDark}
            reducedMotion={reducedMotion}
            lowPower={lowPower}
          />
        </Canvas>
      )}

      {/* Overlay controls: Camera presets & skippable/replayable preview controls (Sections 22 & 26) */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md">
          <span
            className="inline-block h-2 w-2 rounded-full bg-cyan-400"
            aria-hidden="true"
          />
          <span>
            {journey
              ? isPlaying
                ? `Previewing: ${currentStageLabel}`
                : `Journey progress preview · ${currentStageLabel || 'Overview'}`
              : 'Greater London 3D Miniature'}
          </span>
        </div>

        {journey && (
          <div className="pointer-events-auto flex items-center gap-1.5">
            {isPlaying ? (
              <button
                type="button"
                onClick={() => setIsPlaying(false)}
                className="min-h-8 rounded-full border border-white/20 bg-slate-900/85 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-800"
              >
                Skip preview
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsPlaying(true)}
                className="min-h-8 rounded-full border border-white/20 bg-slate-900/85 px-3 py-1 text-xs font-semibold text-cyan-300 backdrop-blur-md transition-colors hover:bg-slate-800"
              >
                Replay route
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setPreset((p) => (p === 'top-down' ? 'overview' : 'top-down'))
              }
              aria-pressed={preset === 'top-down'}
              className="min-h-8 rounded-full border border-white/20 bg-slate-900/85 px-3 py-1 text-xs font-semibold text-slate-200 backdrop-blur-md transition-colors hover:bg-slate-800"
            >
              {preset === 'top-down' ? '3D Angle' : 'Top-down'}
            </button>

            <button
              type="button"
              onClick={() =>
                setPreset(activeLegIndex !== null ? 'active-segment' : 'overview')
              }
              className="min-h-8 rounded-full border border-white/20 bg-slate-900/85 px-3 py-1 text-xs font-semibold text-slate-200 backdrop-blur-md transition-colors hover:bg-slate-800"
            >
              Recentre
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
