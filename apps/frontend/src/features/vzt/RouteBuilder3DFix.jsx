import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';

// Výpočet napojovacího bodu a rotace trasy
export const calculateNextConnection = (currentPos, currentDir, length, turnAngle = 0, turnAxis = 'y') => {
  const dirVector = new THREE.Vector3().copy(currentDir).normalize();
  const nextPos = new THREE.Vector3().copy(currentPos).add(dirVector.clone().multiplyScalar(length));
  
  const nextDir = dirVector.clone();
  if (turnAngle !== 0) {
    const axis = new THREE.Vector3(
      turnAxis === 'x' ? 1 : 0,
      turnAxis === 'y' ? 1 : 0,
      turnAxis === 'z' ? 1 : 0
    );
    nextDir.applyAxisAngle(axis, (turnAngle * Math.PI) / 180);
  }
  return { nextPos, nextDir };
};

// 1. Rovné potrubí
export const DuctStraight = ({ position, direction, width, height, length }) => {
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1), 
    new THREE.Vector3().copy(direction).normalize()
  );

  return (
    <mesh position={position} quaternion={quaternion}>
      <boxGeometry args={[width, height, length]} />
      <meshStandardMaterial color="#88929e" metalness={0.6} roughness={0.4} />
    </mesh>
  );
};

// 2. Koleno (90° nebo 45°, orientace určuje znaménko úhlu)
export const DuctElbow = ({ position, direction, width, height, angle = 90, isLeft = false }) => {
  const actualAngle = isLeft ? angle : -angle;
  const rad = (actualAngle * Math.PI) / 180;
  
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3().copy(direction).normalize()
  );

  return (
    <mesh position={position} quaternion={quaternion}>
      <cylinderGeometry args={[width, width, height, 16, 1, false, 0, Math.abs(rad)]} />
      <meshStandardMaterial color="#6a7582" metalness={0.5} roughness={0.5} />
    </mesh>
  );
};

// 3. Hranatý T-kus
export const DuctTeeRectangular = ({ position, direction, widthMain, height, widthBranch, branchSide = 'right' }) => {
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3().copy(direction).normalize()
  );

  const length = Math.max(widthMain, widthBranch) * 1.5;
  const branchOffset = branchSide === 'right' ? (widthMain/2 + widthBranch/2) : -(widthMain/2 + widthBranch/2);

  return (
    <group position={position} quaternion={quaternion}>
      {/* Hlavní větev */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[widthMain, height, length]} />
        <meshStandardMaterial color="#7a8592" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Odbočka */}
      <mesh position={[branchOffset, 0, 0]}>
        <boxGeometry args={[length/2, height, widthBranch]} />
        <meshStandardMaterial color="#7a8592" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
};

// Ukázková scéna pro testování trasy
export const TestRouteScene = () => {
  const startPos = new THREE.Vector3(0, 0, 0);
  const startDir = new THREE.Vector3(0, 0, 1);

  const { nextPos: p1, nextDir: d1 } = calculateNextConnection(startPos, startDir, 2, 0);
  const { nextPos: p2, nextDir: d2 } = calculateNextConnection(p1, d1, 1, -90, 'y');
  const { nextPos: p3, nextDir: d3 } = calculateNextConnection(p2, d2, 3, 0);

  return (
    <Canvas camera={{ position: [5, 5, 10] }}>
      <ambientLight intensity={0.5} />
      <directionalLight position={[10, 10, 5]} intensity={1} />
      
      <DuctStraight position={startPos} direction={startDir} width={1} height={0.5} length={2} />
      <DuctElbow position={p1} direction={d1} width={1} height={0.5} angle={90} isLeft={false} />
      <DuctStraight position={p2} direction={d2} width={1} height={0.5} length={3} />
      <DuctTeeRectangular position={p3} direction={d3} widthMain={1} height={0.5} widthBranch={0.8} branchSide="left" />

      <OrbitControls />
    </Canvas>
  );
};
