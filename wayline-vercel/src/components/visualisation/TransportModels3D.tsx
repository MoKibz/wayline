'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { TransportMode } from '@/domain/types';

/**
 * Low-poly stylised London Double-Decker Bus (Section 23).
 */
export function DoubleDeckerBusModel({
  position,
  rotationY = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Lower & upper crimson chassis */}
      <mesh position={[0, 0.36, 0]} castShadow>
        <boxGeometry args={[0.42, 0.56, 0.96]} />
        <meshStandardMaterial color="#e11d48" roughness={0.35} metalness={0.12} />
      </mesh>
      {/* Rounded roof cap */}
      <mesh position={[0, 0.66, 0]}>
        <boxGeometry args={[0.38, 0.06, 0.92]} />
        <meshStandardMaterial color="#f43f5e" roughness={0.3} />
      </mesh>
      {/* Upper deck glass ribbon */}
      <mesh position={[0, 0.5, 0]}>
        <boxGeometry args={[0.435, 0.13, 0.84]} />
        <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.5} />
      </mesh>
      {/* Lower deck glass ribbon */}
      <mesh position={[0, 0.25, 0.03]}>
        <boxGeometry args={[0.435, 0.13, 0.78]} />
        <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.5} />
      </mesh>
      {/* Destination blind (amber LED glow) */}
      <mesh position={[0, 0.44, 0.485]}>
        <boxGeometry args={[0.24, 0.055, 0.015]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={0.85}
        />
      </mesh>
      {/* Headlights */}
      <mesh position={[-0.13, 0.16, 0.485]}>
        <sphereGeometry args={[0.028, 8, 8]} />
        <meshStandardMaterial color="#ffffff" emissive="#e0f2fe" emissiveIntensity={1} />
      </mesh>
      <mesh position={[0.13, 0.16, 0.485]}>
        <sphereGeometry args={[0.028, 8, 8]} />
        <meshStandardMaterial color="#ffffff" emissive="#e0f2fe" emissiveIntensity={1} />
      </mesh>
      {/* 4 Wheels */}
      {(
        [
          [-0.2, 0.09, 0.28],
          [0.2, 0.09, 0.28],
          [-0.2, 0.09, -0.28],
          [0.2, 0.09, -0.28],
        ] as [number, number, number][]
      ).map((wPos, i) => (
        <mesh key={i} position={wPos} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.085, 0.085, 0.06, 12]} />
          <meshStandardMaterial color="#111827" roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Low-poly stylised Rail / Tube / Elizabeth line / Overground Train (Section 23).
 */
export function RailTrainModel({
  position,
  rotationY = 0,
  mode,
  accentColour = '#38bdf8',
}: {
  position: [number, number, number];
  rotationY?: number;
  mode: TransportMode;
  accentColour?: string;
}) {
  const isElizabeth = mode === 'elizabeth-line';
  const isOverground = mode === 'overground';
  const bodyColour = isElizabeth ? '#e2e8f0' : isOverground ? '#f8fafc' : '#cbd5e1';
  const cabColour = isElizabeth
    ? '#6950A1'
    : isOverground
      ? '#FA7B05'
      : accentColour || '#2563eb';

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Main carriage body */}
      <mesh position={[0, 0.22, 0]} castShadow>
        <boxGeometry args={[0.38, 0.32, 1.24]} />
        <meshStandardMaterial color={bodyColour} roughness={0.28} metalness={0.35} />
      </mesh>
      {/* Curved Tube/Rail roof crown */}
      <mesh position={[0, 0.39, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.185, 0.185, 1.22, 12, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color={cabColour} roughness={0.32} metalness={0.2} />
      </mesh>
      {/* Line livery stripe */}
      <mesh position={[0, 0.16, 0]}>
        <boxGeometry args={[0.395, 0.06, 1.25]} />
        <meshStandardMaterial
          color={cabColour}
          emissive={cabColour}
          emissiveIntensity={0.25}
        />
      </mesh>
      {/* Carriage window band */}
      <mesh position={[0, 0.26, 0]}>
        <boxGeometry args={[0.392, 0.11, 1.06]} />
        <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.6} />
      </mesh>
      {/* Front windscreen & headlights */}
      <mesh position={[0, 0.25, 0.625]}>
        <boxGeometry args={[0.28, 0.13, 0.02]} />
        <meshStandardMaterial color="#020617" />
      </mesh>
      <mesh position={[-0.11, 0.14, 0.628]}>
        <sphereGeometry args={[0.024, 8, 8]} />
        <meshStandardMaterial color="#ffffff" emissive="#38bdf8" emissiveIntensity={1} />
      </mesh>
      <mesh position={[0.11, 0.14, 0.628]}>
        <sphereGeometry args={[0.024, 8, 8]} />
        <meshStandardMaterial color="#ffffff" emissive="#38bdf8" emissiveIntensity={1} />
      </mesh>
    </group>
  );
}

/**
 * Low-poly Pedestrian Traveller capsule for walking segments (Section 23).
 */
export function PedestrianModel({
  position,
}: {
  position: [number, number, number];
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.1, 0.28, 12]} />
        <meshStandardMaterial
          color="#00d8ff"
          emissive="#0284c7"
          emissiveIntensity={0.45}
        />
      </mesh>
      <mesh position={[0, 0.42, 0]}>
        <sphereGeometry args={[0.085, 12, 12]} />
        <meshStandardMaterial color="#e0f2fe" emissive="#38bdf8" emissiveIntensity={0.4} />
      </mesh>
    </group>
  );
}

/**
 * Miniature London Bus Shelter + Stop Flag Post (Section 23).
 */
export function BusShelterModel({
  position,
  isClosed = false,
}: {
  position: [number, number, number];
  isClosed?: boolean;
}) {
  const beaconColour = isClosed ? '#ef4444' : '#f43f5e';
  return (
    <group position={position}>
      {/* Shelter roof */}
      <mesh position={[0, 0.36, 0]}>
        <boxGeometry args={[0.34, 0.035, 0.2]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      {/* Translucent glass back panel */}
      <mesh position={[0, 0.18, -0.08]}>
        <boxGeometry args={[0.32, 0.34, 0.02]} />
        <meshStandardMaterial color="#94a3b8" transparent opacity={0.45} />
      </mesh>
      {/* Bus stop flag post */}
      <mesh position={[0.24, 0.24, 0.06]}>
        <cylinderGeometry args={[0.015, 0.015, 0.48, 8]} />
        <meshStandardMaterial color="#cbd5e1" />
      </mesh>
      <mesh position={[0.24, 0.48, 0.06]}>
        <boxGeometry args={[0.1, 0.1, 0.03]} />
        <meshStandardMaterial
          color={beaconColour}
          emissive={beaconColour}
          emissiveIntensity={0.6}
        />
      </mesh>
    </group>
  );
}

/**
 * Miniature Station Entrance Portal for Underground / Rail hubs (Section 23).
 */
export function StationPortalModel({
  position,
  accentColour = '#38bdf8',
  isClosed = false,
}: {
  position: [number, number, number];
  accentColour?: string;
  isClosed?: boolean;
}) {
  const glow = isClosed ? '#ef4444' : accentColour;
  return (
    <group position={position}>
      <mesh position={[0, 0.18, 0]}>
        <boxGeometry args={[0.48, 0.36, 0.38]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} />
      </mesh>
      {/* Illuminated entrance portal arch */}
      <mesh position={[0, 0.38, 0]}>
        <boxGeometry args={[0.54, 0.05, 0.44]} />
        <meshStandardMaterial color={glow} emissive={glow} emissiveIntensity={0.65} />
      </mesh>
      {/* Station beacon ring */}
      <mesh position={[0, 0.54, 0]}>
        <torusGeometry args={[0.1, 0.026, 10, 20]} />
        <meshStandardMaterial color={glow} emissive={glow} emissiveIntensity={0.75} />
      </mesh>
    </group>
  );
}

/**
 * Origin & Destination vertical beacon markers + Disruption Warning diamond (Sections 22 & 25).
 */
export function RouteEndpointBeacon({
  position,
  kind,
  reducedMotion,
}: {
  position: [number, number, number];
  kind: 'origin' | 'destination' | 'warning';
  reducedMotion: boolean;
}) {
  const floatRef = useRef<THREE.Mesh>(null);
  const colour =
    kind === 'origin' ? '#00d8ff' : kind === 'destination' ? '#10b981' : '#f59e0b';

  useFrame(({ clock }) => {
    if (reducedMotion || !floatRef.current) return;
    floatRef.current.position.y = 0.85 + Math.sin(clock.getElapsedTime() * 2.4) * 0.08;
    if (kind === 'warning') {
      floatRef.current.rotation.y = clock.getElapsedTime() * 1.4;
    }
  });

  return (
    <group position={position}>
      {/* Ground halo ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.22, 0.34, 24]} />
        <meshBasicMaterial color={colour} transparent opacity={0.75} />
      </mesh>
      {/* Vertical stem */}
      <mesh position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.8, 8]} />
        <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={0.6} />
      </mesh>
      {/* Floating head */}
      <mesh ref={floatRef} position={[0, 0.85, 0]}>
        {kind === 'warning' ? (
          <octahedronGeometry args={[0.2, 0]} />
        ) : kind === 'destination' ? (
          <coneGeometry args={[0.18, 0.34, 16]} />
        ) : (
          <sphereGeometry args={[0.16, 16, 16]} />
        )}
        <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={0.85} />
      </mesh>
    </group>
  );
}
