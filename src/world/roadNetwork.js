import * as THREE from 'three';

export const ROAD_WIDTH = 24;
export const HALF_ROAD = ROAD_WIDTH * 0.5;
export const SEA_SURFACE_Y = -2.6;
export const BAY_HALF_WIDTH = 28;

/**
 * Sweeping Asphalt Nitro-inspired sunlit Mediterranean Coastal Highway circuit:
 * Fast seaside straights, wide sweeping canyon bends, steel bay bridges, and high-speed hairpins.
 */
const CIRCUIT_CONTROL_POINTS = [
  new THREE.Vector3(-135, 0, 175),
  new THREE.Vector3(-10, 0, 182),
  new THREE.Vector3(120, 0, 160),
  new THREE.Vector3(215, 0, 92),
  new THREE.Vector3(248, 0, -18),
  new THREE.Vector3(215, 0, -135),
  new THREE.Vector3(128, 0, -218),
  new THREE.Vector3(8, 0, -238),
  new THREE.Vector3(-125, 0, -206),
  new THREE.Vector3(-218, 0, -118),
  new THREE.Vector3(-242, 0, 8),
  new THREE.Vector3(-212, 0, 118),
];

export const roadCurve = new THREE.CatmullRomCurve3(CIRCUIT_CONTROL_POINTS, true, 'catmullrom', 0.5);
export const ROAD_LENGTH = roadCurve.getLength();

export const ROAD_SAMPLES = 320;
export const roadSamples = [];
for (let i = 0; i < ROAD_SAMPLES; i++) {
  const t = i / ROAD_SAMPLES;
  const p = roadCurve.getPointAt(t);
  const tan = roadCurve.getTangentAt(t).normalize();
  const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
  roadSamples.push({ t, point: p, tangent: tan, right });
}

/**
 * Sunlit turquoise Mediterranean coastal channel/inlet winding past the bridges.
 */
export function channelCenterX(z) {
  return 54 * Math.sin(z * 0.0075) + 16 * Math.cos(z * 0.0038) + 28;
}

export function channelHalfWidthAt(z) {
  if (z < -280) {
    return BAY_HALF_WIDTH + Math.min(1, (-280 - z) / 85) * 90;
  }
  if (z > 240) {
    return BAY_HALF_WIDTH + Math.min(1, (z - 240) / 85) * 140;
  }
  return BAY_HALF_WIDTH + 5 * Math.sin(z * 0.018);
}

export function distToWater(x, z) {
  return Math.abs(x - channelCenterX(z)) - channelHalfWidthAt(z);
}

export function queryRoad(x, z) {
  let bestDistSq = Infinity;
  let bestIdx = 0;
  for (let i = 0; i < ROAD_SAMPLES; i++) {
    const s = roadSamples[i];
    const dx = x - s.point.x;
    const dz = z - s.point.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  const s = roadSamples[bestIdx];
  const dx = x - s.point.x;
  const dz = z - s.point.z;
  const signedOffset = dx * s.right.x + dz * s.right.z;
  return {
    dist: Math.sqrt(bestDistSq),
    t: s.t,
    sample: s,
    signedOffset,
    idx: bestIdx,
  };
}

export function isPlacementClear(x, z, roadPad = 14, waterPad = 10) {
  if (queryRoad(x, z).dist < HALF_ROAD + roadPad) return false;
  if (distToWater(x, z) < waterPad) return false;
  return true;
}

/**
 * Builds the ultra-realistic normal-mapped coastal highway, gravel shoulders,
 * galvanized Armco steel guardrails, suspension bridges, jump ramps & boost pads.
 */
export function buildRoadMesh(asphaltTextures, boostPadTexture) {
  const group = new THREE.Group();
  const segs = 360;

  const positions = [];
  const uvs = [];
  const indices = [];

  const shoulderPos = [];
  const shoulderIdx = [];

  const railLPos = [];
  const railRPos = [];
  const railIdx = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = roadCurve.getPointAt(t);
    const tan = roadCurve.getTangentAt(t).normalize();
    const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();

    const pl = p.clone().addScaledVector(right, -HALF_ROAD);
    const pr = p.clone().addScaledVector(right, HALF_ROAD);
    positions.push(pl.x, 0.14, pl.z, pr.x, 0.14, pr.z);
    const vCoord = t * (ROAD_LENGTH / 26);
    uvs.push(0, vCoord, 1, vCoord);

    // Sunlit gravel/concrete road shoulders
    const slOut = p.clone().addScaledVector(right, -(HALF_ROAD + 4.4));
    const slIn = p.clone().addScaledVector(right, -HALF_ROAD);
    const srIn = p.clone().addScaledVector(right, HALF_ROAD);
    const srOut = p.clone().addScaledVector(right, HALF_ROAD + 4.4);
    shoulderPos.push(
      slOut.x, 0.08, slOut.z,
      slIn.x, 0.13, slIn.z,
      srIn.x, 0.13, srIn.z,
      srOut.x, 0.08, srOut.z
    );

    // Galvanized Armco steel highway guardrail beam
    const rl = p.clone().addScaledVector(right, -(HALF_ROAD + 0.9));
    const rr = p.clone().addScaledVector(right, HALF_ROAD + 0.9);
    railLPos.push(rl.x, 0.42, rl.z, rl.x, 0.96, rl.z);
    railRPos.push(rr.x, 0.42, rr.z, rr.x, 0.96, rr.z);

    if (i < segs) {
      const bi = i * 2;
      // Clean upward-facing (+Y) CCW winding
      indices.push(bi, bi + 1, bi + 2, bi + 1, bi + 3, bi + 2);

      const ci = i * 4;
      shoulderIdx.push(ci, ci + 1, ci + 4, ci + 1, ci + 5, ci + 4);
      shoulderIdx.push(ci + 2, ci + 3, ci + 6, ci + 3, ci + 7, ci + 6);

      railIdx.push(bi, bi + 2, bi + 1, bi + 1, bi + 2, bi + 3);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTextures.map,
    roughnessMap: asphaltTextures.roughnessMap,
    normalMap: asphaltTextures.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.72,
    metalness: 0.06,
    envMapIntensity: 1.0,
    side: THREE.DoubleSide,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Realistic concrete/limestone shoulder aprons
  const shoulderGeo = new THREE.BufferGeometry();
  shoulderGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderPos, 3));
  shoulderGeo.setIndex(shoulderIdx);
  shoulderGeo.computeVertexNormals();
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0xa49b89,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;
  group.add(shoulderMesh);

  // Galvanized steel Armco guardrails
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xc2c6cc,
    roughness: 0.36,
    metalness: 0.82,
    side: THREE.DoubleSide,
  });
  for (const rpos of [railLPos, railRPos]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    g.setIndex(railIdx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, railMat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // Steel guardrail posts (instanced for top FPS!)
  const postGeo = new THREE.BoxGeometry(0.16, 1.0, 0.16);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6c7078, metalness: 0.75, roughness: 0.45 });
  const postCount = Math.floor(ROAD_SAMPLES / 2) * 2;
  const postsIM = new THREE.InstancedMesh(postGeo, postMat, postCount);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let i = 0; i < ROAD_SAMPLES; i += 2) {
    const s = roadSamples[i];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    for (const sx of [-1, 1]) {
      const px = s.point.x + s.right.x * sx * (HALF_ROAD + 1.05);
      const pz = s.point.z + s.right.z * sx * (HALF_ROAD + 1.05);
      dummy.position.set(px, 0.48, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      postsIM.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  postsIM.count = pIdx;
  group.add(postsIM);

  // Realistic concrete & white-painted steel coastal arch bridges over water
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xc2beb5, roughness: 0.85, metalness: 0.04 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xebedf0, roughness: 0.34, metalness: 0.65 });
  for (let i = 0; i < ROAD_SAMPLES; i += 6) {
    const s = roadSamples[i];
    if (distToWater(s.point.x, s.point.z) < 6) {
      const bg = new THREE.Group();
      bg.position.copy(s.point);
      bg.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
      for (const sx of [-1, 1]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.0, 9.0, 2.8), concreteMat);
        pier.position.set(sx * (HALF_ROAD - 0.8), -4.2, 0);
        pier.castShadow = true;
        bg.add(pier);

        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.95, 16, 1.3), steelMat);
        pylon.position.set(sx * (HALF_ROAD + 1.4), 7.8, 0);
        pylon.castShadow = true;
        bg.add(pylon);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 4, 1.0, 1.1), steelMat);
      cross.position.set(0, 15.2, 0);
      cross.castShadow = true;
      bg.add(cross);
      group.add(bg);
    }
  }

  // --- Asphalt Nitro Highway Jump Ramps (3 thrilling launch ramps!) ---
  const rampIndices = [62, 168, 256];
  const rampMat = new THREE.MeshStandardMaterial({ color: 0x525760, roughness: 0.72, metalness: 0.15 });
  const rampStripeMat = new THREE.MeshStandardMaterial({ color: 0xe1251b, roughness: 0.45 });
  const ramps = [];
  rampIndices.forEach((idx) => {
    const s = roadSamples[idx];
    const laneOffset = -3.8;
    const pos = s.point.clone().addScaledVector(s.right, laneOffset);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);

    const rg = new THREE.Group();
    rg.position.set(pos.x, 0.14, pos.z);
    rg.rotation.y = yaw;

    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-6.2, 0);
    wedgeShape.lineTo(6.2, 0);
    wedgeShape.lineTo(6.2, 2.2);
    wedgeShape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, { depth: 5.2, bevelEnabled: false });
    wedgeGeo.translate(0, 0, -2.6);
    wedgeGeo.rotateY(-Math.PI / 2);

    const wedge = new THREE.Mesh(wedgeGeo, rampMat);
    wedge.castShadow = true;
    wedge.receiveShadow = true;
    rg.add(wedge);

    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.25, 12.2), rampStripeMat);
    sideL.position.set(-2.6, 1.15, 0);
    sideL.rotation.x = -Math.atan2(2.2, 12.4);
    rg.add(sideL);

    const sideR = sideL.clone();
    sideR.position.x = 2.6;
    rg.add(sideR);

    group.add(rg);
    ramps.push({ pos, yaw, radius: 3.4, length: 6.4, tan: s.tangent.clone(), right: s.right.clone() });
  });

  // --- Asphalt Nitro Speed Boost Pads (5 amber/white chevron strips) ---
  const padIndices = [34, 108, 198, 232, 290];
  const padMat = new THREE.MeshBasicMaterial({
    map: boostPadTexture,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const boostPads = [];
  padIndices.forEach((idx, bi) => {
    const s = roadSamples[idx];
    const laneOffset = bi % 2 === 0 ? 4.2 : -4.2;
    const pos = s.point.clone().addScaledVector(s.right, laneOffset);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 9.5), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = Math.atan2(s.tangent.x, s.tangent.z);
    pad.position.set(pos.x, 0.17, pos.z);
    group.add(pad);
    boostPads.push({ pos, radius: 4.5, cooldown: 0 });
  });

  return { group, roadMat, ramps, boostPads };
}

/**
 * Generates crisp motorsport checkpoints along the circuit using custom Blender race_gantry.glb.
 */
export function buildCheckpoints(blenderGantry, gantryBannerTex, count = 10) {
  const checkpoints = [];
  const group = new THREE.Group();

  const bannerMat = new THREE.MeshStandardMaterial({
    map: gantryBannerTex,
    roughness: 0.45,
    metalness: 0.1,
  });
  const markerMat = new THREE.MeshBasicMaterial({
    color: 0xff9f0a,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  for (let i = 0; i < count; i++) {
    const t = i / count;
    const pos = roadCurve.getPointAt(t);
    const tan = roadCurve.getTangentAt(t).normalize();
    const angle = Math.atan2(tan.x, tan.z);
    const isStart = i === 0;

    const gate = new THREE.Group();
    gate.position.copy(pos);
    gate.rotation.y = angle;

    if (isStart || i === 5) {
      if (blenderGantry) {
        const gMesh = blenderGantry.clone(true);
        gMesh.scale.set(1.04, 1.0, 1.0);
        gate.add(gMesh);
      }
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(16.2, 1.88), bannerMat);
      sign.position.set(0, 10.35, -0.7);
      sign.rotation.y = Math.PI;
      gate.add(sign);
      const signBack = sign.clone();
      signBack.position.z = 0.7;
      signBack.rotation.y = 0;
      gate.add(signBack);
    }

    // Subtle sunlit amber checkpoint arch ribbon shown only for the active race gate
    const archRibbon = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 1.0), markerMat.clone());
    archRibbon.position.set(0, 0.22, 0);
    archRibbon.rotation.x = -Math.PI / 2;
    gate.add(archRibbon);

    gate.visible = isStart || i === 5;
    archRibbon.visible = false;

    group.add(gate);
    checkpoints.push({ t, pos, tan, angle, gate, archRibbon, isStart });
  }

  return { group, checkpoints };
}
