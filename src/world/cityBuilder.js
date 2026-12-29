import * as THREE from 'three';
import {
  HALF_ROAD,
  SEA_SURFACE_Y,
  channelCenterX,
  channelHalfWidthAt,
  distToWater,
  isPlacementClear,
  roadSamples,
  ROAD_SAMPLES,
} from './roadNetwork.js';
import { createTerrainTextures, createWaterNormalTexture } from '../core/textures.js';

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds the sunlit Mediterranean / Alpine coastal world for "Back To The Race":
 * - Carved coastal hills & limestone cliffs with normal-mapped grass/rock terrain
 * - Sparkling turquoise sea/inlet with animated normal-mapped ripples
 * - Custom Blender sunlit stucco & terracotta coastal villas
 * - Lush Italian cypresses & multi-crown Mediterranean stone pines
 * - Natural limestone boulders, sleek steel highway light poles & grandstand canopy
 */
export function buildWorld(blenderModels) {
  const rand = seededRand(884210);
  const group = new THREE.Group();
  const animated = {
    waterNormal: null,
  };

  // --- 1. Terrain with Limestone Coastal Hills & Carved Water Channel ---
  const tTex = createTerrainTextures();
  const tGeo = new THREE.PlaneGeometry(1500, 1500, 128, 128);
  tGeo.rotateX(-Math.PI / 2);
  const pos = tGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let y = -0.15;

    const wDist = distToWater(x, z);
    if (wDist < 14) {
      const k = Math.max(0, Math.min(1, (14 - wDist) / 24));
      y = THREE.MathUtils.lerp(y, -6.5, k * k);
    }

    const rad = Math.hypot(x, z);
    if (rad > 295) {
      const m = (rad - 295) / 250;
      const ridge =
        Math.sin(x * 0.013) * Math.cos(z * 0.012) * 34 +
        Math.sin(x * 0.028 + z * 0.019) * 18 +
        Math.cos(x * 0.009 - z * 0.017) * 26;
      y = Math.max(y, Math.pow(m, 1.48) * 108 + Math.max(0, ridge) * m);
    }

    // Scenic low rolling hill inside the center of the loop
    if (rad < 120 && wDist > 26) {
      const h = (1 - rad / 120) * 18 + Math.sin(x * 0.03) * Math.cos(z * 0.03) * 4;
      y = Math.max(y, h);
    }

    pos.setY(i, y);
  }
  tGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: tTex.map,
    normalMap: tTex.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(tGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // --- 2. Sunlit Turquoise Mediterranean Sea / Inlet ---
  const waterNormal = createWaterNormalTexture();
  animated.waterNormal = waterNormal;

  const wSegsZ = 100;
  const wPos = [];
  const wUV = [];
  const wIdx = [];
  for (let i = 0; i <= wSegsZ; i++) {
    const t = i / wSegsZ;
    const z = THREE.MathUtils.lerp(-480, 560, t);
    const cx = channelCenterX(z);
    const hw = channelHalfWidthAt(z) + 18;
    wPos.push(cx - hw, SEA_SURFACE_Y, z, cx + hw, SEA_SURFACE_Y, z);
    wUV.push(0, t * 22, 1, t * 22);
    if (i < wSegsZ) {
      const b = i * 2;
      wIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUV, 2));
  waterGeo.setIndex(wIdx);
  waterGeo.computeVertexNormals();

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e6e8a,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.14,
    metalness: 0.28,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.90,
    side: THREE.DoubleSide,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // --- 3. Custom Blender Mediterranean Coastal Villas ---
  const placedProps = [];
  if (blenderModels.coastalVilla) {
    for (let i = 0; i < 65; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = i < 20 ? 35 + rand() * 115 : 262 + rand() * 115;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      if (!isPlacementClear(x, z, 22, 18)) continue;
      if (placedProps.some((p) => Math.hypot(x - p.x, z - p.z) < 28)) continue;
      placedProps.push({ x, z, r: 16 });

      const v = blenderModels.coastalVilla.clone(true);
      const sc = 1.0 + rand() * 0.45;
      v.scale.setScalar(sc);
      v.position.set(x, rad < 120 ? 8.0 : 0.2, z);
      v.rotation.y = rand() * Math.PI * 2;
      group.add(v);
    }
  }

  // --- 4. Start/Finish Motorsport Grandstand ---
  const startS = roadSamples[0];
  const standGroup = new THREE.Group();
  const standPos = startS.point.clone().addScaledVector(startS.right, HALF_ROAD + 16);
  standGroup.position.copy(standPos);
  standGroup.rotation.y = Math.atan2(startS.tangent.x, startS.tangent.z) + Math.PI * 0.5;

  const concMat = new THREE.MeshStandardMaterial({ color: 0xd0ccc2, roughness: 0.86 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd4221a, roughness: 0.45 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.55 });

  for (let tier = 0; tier < 4; tier++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(36, 1.3, 2.2), tier % 2 === 0 ? concMat : redMat);
    step.position.set(0, 0.7 + tier * 1.15, -tier * 2.1);
    step.castShadow = true;
    step.receiveShadow = true;
    standGroup.add(step);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(38, 0.45, 11), canopyMat);
  roof.position.set(0, 8.6, -2.5);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  standGroup.add(roof);
  group.add(standGroup);

  // --- 5. Natural Limestone Boulders along Hills & Coastline ---
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x9b9282, roughness: 0.92, metalness: 0.03 });
  const rockCount = 120;
  const rocksIM = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  let rCount = 0;
  for (let i = 0; i < 360 && rCount < rockCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 20 + rand() * 340;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isPlacementClear(x, z, 10, 6)) continue;
    const sx = 2.0 + rand() * 4.5;
    const sy = 1.2 + rand() * 2.8;
    const sz = 2.0 + rand() * 4.0;
    dummy.position.set(x, sy * 0.4 - 0.3, z);
    dummy.rotation.set(rand(), rand() * Math.PI * 2, rand());
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocksIM.setMatrixAt(rCount++, dummy.matrix);
  }
  rocksIM.count = rCount;
  rocksIM.castShadow = true;
  rocksIM.receiveShadow = true;
  group.add(rocksIM);

  // --- 6. Lush Mediterranean Stone Pines & Italian Cypresses (Instanced) ---
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x385e2c, roughness: 0.86 });
  const cypressMat = new THREE.MeshStandardMaterial({ color: 0x264820, roughness: 0.88 });

  const maxTrees = 520;
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 6.2, 6);
  const pineGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const cypressGeo = new THREE.ConeGeometry(1.35, 11.5, 7);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const pines = new THREE.InstancedMesh(pineGeo, pineLeafMat, maxTrees * 2);
  const cypresses = new THREE.InstancedMesh(cypressGeo, cypressMat, maxTrees);

  let tCount = 0;
  let pCount = 0;
  let cCount = 0;
  for (let i = 0; i < 1200 && tCount < maxTrees; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 18 + rand() * 350;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isPlacementClear(x, z, 11, 7)) continue;
    if (placedProps.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) continue;

    const sc = 0.72 + rand() * 0.78;
    const baseY = rad < 115 && distToWater(x, z) > 26 ? 6.0 : 0.0;
    if (rand() < 0.48) {
      // Tall slender Mediterranean Italian Cypress
      dummy.position.set(x, baseY + 5.4 * sc, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc * 0.9, sc * 1.12, sc * 0.9);
      dummy.updateMatrix();
      cypresses.setMatrixAt(cCount++, dummy.matrix);
    } else {
      // Broad umbrella-crown Mediterranean Stone Pine (2 layered puffs)
      dummy.position.set(x, baseY + 3.0 * sc, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(tCount++, dummy.matrix);

      dummy.position.set(x, baseY + 6.9 * sc, z);
      dummy.scale.set(sc * 1.45, sc * 0.52, sc * 1.45);
      dummy.updateMatrix();
      pines.setMatrixAt(pCount++, dummy.matrix);

      dummy.position.set(x + 1.1 * sc, baseY + 6.2 * sc, z - 0.8 * sc);
      dummy.scale.set(sc * 0.95, sc * 0.42, sc * 0.95);
      dummy.updateMatrix();
      pines.setMatrixAt(pCount++, dummy.matrix);
    }
  }
  trunks.count = tCount;
  pines.count = pCount;
  cypresses.count = cCount;
  pines.castShadow = true;
  cypresses.castShadow = true;
  group.add(trunks, pines, cypresses);

  // --- 7. Clean European Brushed-Steel Highway Streetlights (instanced) ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8e949c, metalness: 0.78, roughness: 0.34 });
  const lampLensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff5e0,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const lCountMax = Math.floor(ROAD_SAMPLES / 6) * 2;
  const polesIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 8.6, 0.22), poleMat, lCountMax);
  const armsIM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.16, 0.18), poleMat, lCountMax);
  const headsIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.14, 0.38), lampLensMat, lCountMax);
  let lIdx = 0;
  for (let i = 0; i < ROAD_SAMPLES; i += 6) {
    const s = roadSamples[i];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    for (const sx of [-1, 1]) {
      const lp = s.point.clone().addScaledVector(s.right, sx * (HALF_ROAD + 2.8));
      dummy.position.set(lp.x, 4.3, lp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      polesIM.setMatrixAt(lIdx, dummy.matrix);

      dummy.position.set(lp.x - s.right.x * sx * 1.1, 8.5, lp.z - s.right.z * sx * 1.1);
      dummy.updateMatrix();
      armsIM.setMatrixAt(lIdx, dummy.matrix);

      dummy.position.set(lp.x - s.right.x * sx * 1.8, 8.38, lp.z - s.right.z * sx * 1.8);
      dummy.updateMatrix();
      headsIM.setMatrixAt(lIdx, dummy.matrix);
      lIdx++;
    }
  }
  polesIM.count = lIdx;
  armsIM.count = lIdx;
  headsIM.count = lIdx;
  group.add(polesIM, armsIM, headsIM);

  return { group, animated };
}
