import * as THREE from 'three';
import { HALF_ROAD, ROAD_WIDTH, ROAD_SAMPLES } from './trackData.js';
import {
  createTerrainBiomeMaterial,
  createOceanWaterMaterial,
  createGrassWindMaterial,
} from '../effects/tslMaterials.js';

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds the massive 1.84km x 1.84km Riviera / Alpine Free-Roam Basin:
 * - Elevated ~6.8 km Grand Circuit highway with crisp 3D painted lane stripes
 * - Cross-cutting dirt/gravel shortcuts linking Town, Quarry, Tunnel, Reserve, & Prison
 * - Sector-4 Detention Prison Compound with animated sliding PrisonGate & 22m Escape Ring!
 * - 2 Open Drive-Through Pit / Repair / Coin-Shop Service Bays
 * - ~46 Lush Sculpted Stealth Bush Hideout pockets
 * - Physical collision registration into track's O(1) spatial hash grid
 * - Mobile-tuned instanced trees/rocks/lamps kept smoothly under 95 draw calls!
 */
export function buildTrackWorld(track, assets) {
  const {
    cfg,
    curve,
    length,
    samples,
    dirtCurves,
    prison,
    stealthBushes,
    serviceBays,
    worldHalfSize,
    getTerrainHeight,
    isPlacementClear,
    registerCircleObstacle,
    registerAABBObstacle,
  } = track;
  const { models, textures } = assets;
  const rand = seededRand(cfg.isAlpine ? 9921 : 4412);
  const group = new THREE.Group();

  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);

  const animated = {
    tunnelFans: [],
    nitroBottles: [],
    waterNormal: null,
    waterMesh: null,
    prisonGate: null,
    prisonGateHomeX: 0,
    escapeRingMat: null,
    escapeBeacon: null,
    bayRings: [],
    bushMeshes: [],
    // Lightweight animated world life
    turbines: [],
    birds: [],
    boats: [],
    radarDish: null,
    beacons: [],
    flags: [],
    heli: null,
  };

  // Helper: flatten a loaded GLB into 1 InstancedMesh per child mesh primitive (100% WebGPU-safe)
  const addInstancedGLB = (srcModel, matrices, { castShadow = false, receiveShadow = false, colors = null } = {}) => {
    if (!srcModel || matrices.length === 0) return [];
    srcModel.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(srcModel.matrixWorld).invert();
    const relMat = new THREE.Matrix4();
    const created = [];
    srcModel.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const geo = child.geometry.clone();
      relMat.multiplyMatrices(rootInv, child.matrixWorld);
      geo.applyMatrix4(relMat);
      const im = new THREE.InstancedMesh(geo, child.material, matrices.length);
      im.castShadow = castShadow;
      im.receiveShadow = receiveShadow;
      for (let i = 0; i < matrices.length; i++) {
        im.setMatrixAt(i, matrices[i]);
        if (colors && colors[i]) im.setColorAt(i, colors[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      group.add(im);
      created.push(im);
    });
    return created;
  };

  // --- 1. Elevated ~6.8 km Grand Circuit Asphalt Ribbon (NO invisible rail walls!) ---
  const segs = ROAD_SAMPLES;
  const rPos = [], rUV = [], rIdx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t % 1);
    const tan = curve.getTangentAt(t % 1).normalize();
    const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();

    const pl = p.clone().addScaledVector(right, -HALF_ROAD);
    const pr = p.clone().addScaledVector(right, HALF_ROAD);
    rPos.push(pl.x, pl.y + 0.08, pl.z, pr.x, pr.y + 0.08, pr.z);
    const vCoord = t * (length / 26);
    rUV.push(0, vCoord, 1, vCoord);
    if (i < segs) {
      const bi = i * 2;
      rIdx.push(bi, bi + 1, bi + 2, bi + 1, bi + 3, bi + 2);
    }
  }

  const roadTex = cfg.isAlpine ? textures.asphaltAlpine : textures.asphaltDry;
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUV, 2));
  roadGeo.setIndex(rIdx);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex.map,
    normalMap: roadTex.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: roadTex.roughnessMap,
    roughness: cfg.isAlpine ? 0.72 : 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Flush 3D painted lane markings
  const makeContinuousStrip = (offsetX, width, mat) => {
    const pos = [], idx = [];
    const hw = width * 0.5;
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) % 1;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      const pl = p.clone().addScaledVector(right, offsetX - hw);
      const pr = p.clone().addScaledVector(right, offsetX + hw);
      pos.push(pl.x, pl.y + 0.098, pl.z, pr.x, pr.y + 0.098, pr.z);
      if (i < segs) {
        const bi = i * 2;
        idx.push(bi, bi + 1, bi + 2, bi + 1, bi + 3, bi + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  };

  const makeDashedStrip = (offsetX, width, mat, every = 4, duty = 2) => {
    const pos = [], idx = [];
    const hw = width * 0.5;
    let vi = 0;
    for (let i = 0; i < segs; i++) {
      if (i % every >= duty) continue;
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const p0 = curve.getPointAt(t0 % 1);
      const p1 = curve.getPointAt(t1 % 1);
      const tan0 = curve.getTangentAt(t0 % 1).normalize();
      const tan1 = curve.getTangentAt(t1 % 1).normalize();
      const r0 = new THREE.Vector3(-tan0.z, 0, tan0.x).normalize();
      const r1 = new THREE.Vector3(-tan1.z, 0, tan1.x).normalize();
      const a = p0.clone().addScaledVector(r0, offsetX - hw);
      const b = p0.clone().addScaledVector(r0, offsetX + hw);
      const c = p1.clone().addScaledVector(r1, offsetX - hw);
      const d = p1.clone().addScaledVector(r1, offsetX + hw);
      pos.push(a.x, a.y + 0.10, a.z, b.x, b.y + 0.10, b.z, c.x, c.y + 0.10, c.z, d.x, d.y + 0.10, d.z);
      idx.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
      vi += 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  };

  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: cfg.isAlpine ? 0xf0f4f8 : 0xebeae4,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    side: THREE.DoubleSide,
  });
  const redOrangeLineMat = new THREE.MeshStandardMaterial({
    color: 0xde4418,
    roughness: 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    side: THREE.DoubleSide,
  });

  makeContinuousStrip(-(HALF_ROAD - 0.9), 0.28, whiteLineMat);
  makeContinuousStrip(HALF_ROAD - 0.9, 0.28, whiteLineMat);
  makeDashedStrip(-HALF_ROAD * 0.5, 0.18, whiteLineMat, 4, 2);
  makeDashedStrip(HALF_ROAD * 0.5, 0.18, whiteLineMat, 4, 2);
  if (cfg.isAlpine) {
    makeDashedStrip(0, 0.24, whiteLineMat, 3, 2);
  } else {
    makeContinuousStrip(-0.24, 0.22, redOrangeLineMat);
    makeContinuousStrip(0.24, 0.22, redOrangeLineMat);
  }

  // Grounded gravel/dirt shoulder strips (+2.2m beyond each road edge)
  const shoulderTex = textures.gravel || textures.dirt;
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: cfg.isAlpine ? 0xa3aebc : 0xc4a474,
    map: shoulderTex?.map || null,
    normalMap: shoulderTex?.normalMap || null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: shoulderTex?.roughnessMap || null,
    roughness: 0.94,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const sPos = [], sUV = [], sIdx = [];
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) % 1;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      const inner = p.clone().addScaledVector(right, side * (HALF_ROAD - 0.12));
      const outer = p.clone().addScaledVector(right, side * (HALF_ROAD + 2.2));
      const innerY = inner.y + 0.055;
      const terrY = getTerrainHeight(outer.x, outer.z);
      const outerY = Math.min(outer.y + 0.02, Math.max(terrY + 0.02, outer.y - 1.1));
      if (side < 0) {
        sPos.push(outer.x, outerY, outer.z, inner.x, innerY, inner.z);
      } else {
        sPos.push(inner.x, innerY, inner.z, outer.x, outerY, outer.z);
      }
      const vCoord = t * (length / 18);
      sUV.push(0, vCoord, 1, vCoord);
      if (i < segs) {
        const bi = i * 2;
        sIdx.push(bi, bi + 1, bi + 2, bi + 1, bi + 3, bi + 2);
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(sUV, 2));
    sg.setIndex(sIdx);
    sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, shoulderMat);
    sm.receiveShadow = true;
    group.add(sm);
  }

  // Alternating red/white apex rumble curbs along higher-curvature sections (2 draw calls total)
  const curbRedPos = [], curbRedIdx = [];
  const curbWhtPos = [], curbWhtIdx = [];
  let crVi = 0, cwVi = 0;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const tPrev = (i - 2 + segs) % segs / segs;
    const tNext = (i + 3) % segs / segs;
    const tanPrev = curve.getTangentAt(tPrev).normalize();
    const tanNext = curve.getTangentAt(tNext).normalize();
    const turn = 1 - tanPrev.dot(tanNext);
    if (turn <= 0.008) continue;
    const p0 = curve.getPointAt(t0 % 1);
    const p1 = curve.getPointAt(t1 % 1);
    const tan0 = curve.getTangentAt(t0 % 1).normalize();
    const tan1 = curve.getTangentAt(t1 % 1).normalize();
    const r0 = new THREE.Vector3(-tan0.z, 0, tan0.x).normalize();
    const r1 = new THREE.Vector3(-tan1.z, 0, tan1.x).normalize();
    const isRed = Math.floor(i / 2) % 2 === 0;
    const targetPos = isRed ? curbRedPos : curbWhtPos;
    const targetIdx = isRed ? curbRedIdx : curbWhtIdx;
    for (const side of [-1, 1]) {
      const vi = isRed ? crVi : cwVi;
      const inOff = side * (HALF_ROAD - 0.16);
      const outOff = side * (HALF_ROAD + 0.72);
      const a = p0.clone().addScaledVector(r0, inOff);
      const b = p0.clone().addScaledVector(r0, outOff);
      const c = p1.clone().addScaledVector(r1, inOff);
      const d = p1.clone().addScaledVector(r1, outOff);
      targetPos.push(
        a.x, a.y + 0.105, a.z,
        b.x, b.y + 0.095, b.z,
        c.x, c.y + 0.105, c.z,
        d.x, d.y + 0.095, d.z
      );
      targetIdx.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
      if (isRed) crVi += 4;
      else cwVi += 4;
    }
  }
  if (curbRedPos.length > 0) {
    const cgR = new THREE.BufferGeometry();
    cgR.setAttribute('position', new THREE.Float32BufferAttribute(curbRedPos, 3));
    cgR.setIndex(curbRedIdx);
    cgR.computeVertexNormals();
    const cmR = new THREE.Mesh(cgR, new THREE.MeshStandardMaterial({
      color: 0xd92b1e,
      roughness: 0.62,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
    }));
    cmR.receiveShadow = true;
    group.add(cmR);
  }
  if (curbWhtPos.length > 0) {
    const cgW = new THREE.BufferGeometry();
    cgW.setAttribute('position', new THREE.Float32BufferAttribute(curbWhtPos, 3));
    cgW.setIndex(curbWhtIdx);
    cgW.computeVertexNormals();
    const cmW = new THREE.Mesh(cgW, new THREE.MeshStandardMaterial({
      color: 0xf4f4f0,
      roughness: 0.64,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
    }));
    cmW.receiveShadow = true;
    group.add(cmW);
  }

  // --- 2. Cross-Basin Gravel / Dirt Shortcut Ribbons ---
  const mudTex = textures.offroadMud || textures.dirt;
  const dirtMat = new THREE.MeshStandardMaterial({
    map: mudTex.map,
    normalMap: mudTex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.94,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    side: THREE.DoubleSide,
  });
  dirtCurves.forEach((dc) => {
    const dSegs = 40;
    const dPos = [], dUV = [], dIdx = [];
    const dLen = dc.getLength();
    for (let i = 0; i <= dSegs; i++) {
      const t = i / dSegs;
      const p = dc.getPointAt(t);
      const tan = dc.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      const pl = p.clone().addScaledVector(right, -8.5);
      const pr = p.clone().addScaledVector(right, 8.5);
      dPos.push(pl.x, getTerrainHeight(pl.x, pl.z) + 0.08, pl.z, pr.x, getTerrainHeight(pr.x, pr.z) + 0.08, pr.z);
      dUV.push(0, t * (dLen / 18), 1, t * (dLen / 18));
      if (i < dSegs) {
        const bi = i * 2;
        dIdx.push(bi, bi + 1, bi + 2, bi + 1, bi + 3, bi + 2);
      }
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
    dg.setAttribute('uv', new THREE.Float32BufferAttribute(dUV, 2));
    dg.setIndex(dIdx);
    dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, dirtMat);
    dm.receiveShadow = true;
    group.add(dm);
  });

  // --- 3. Sector-4 Detention Prison Compound + Animated Gate + 22m Escape Ring ---
  const prisonPad = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 86),
    new THREE.MeshStandardMaterial({
      map: (textures.prisonConcrete || textures.concreteTunnel).map,
      roughness: 0.90,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  prisonPad.rotation.x = -Math.PI / 2;
  prisonPad.position.set(prison.center.x, prison.center.y - 0.06, prison.center.z + 10);
  prisonPad.receiveShadow = true;
  group.add(prisonPad);

  if (models.prison_compound) {
    const pm = models.prison_compound.clone(true);
    pm.position.copy(prison.center);
    pm.traverse((c) => {
      if (c.name === 'PrisonGate') {
        animated.prisonGate = c;
        animated.prisonGateHomeX = c.position.x;
      }
      if (c.isMesh) {
        c.castShadow = !isMobile;
        c.receiveShadow = true;
      }
    });
    group.add(pm);
  } else {
    // High-contrast structural fallback if GLB hasn't loaded yet
    const wallMatP = new THREE.MeshStandardMaterial({
      map: (textures.prisonConcrete || textures.masonry).map,
      roughness: 0.88,
    });
    const hw = prison.halfW, hd = prison.halfD, h = 6.2;
    const mkWall = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMatP);
      m.position.set(x, prison.center.y + h * 0.5, z);
      m.castShadow = !isMobile;
      m.receiveShadow = true;
      group.add(m);
    };
    mkWall(hw * 2, 1.8, prison.center.x, prison.center.z - hd);
    mkWall(1.8, hd * 2, prison.center.x - hw, prison.center.z);
    mkWall(1.8, hd * 2, prison.center.x + hw, prison.center.z);
    mkWall(hw - 7, 1.8, prison.center.x - (hw + 7) * 0.5, prison.center.z + hd);
    mkWall(hw - 7, 1.8, prison.center.x + (hw + 7) * 0.5, prison.center.z + hd);

    // Steel bars gate pivot
    const gateGroup = new THREE.Group();
    gateGroup.position.set(prison.center.x, prison.center.y, prison.center.z + hd);
    const barMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, metalness: 0.88, roughness: 0.3 });
    for (let bx = -6.5; bx <= 6.5; bx += 1.3) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.4, 0.24), barMat);
      bar.position.set(bx, 2.7, 0);
      gateGroup.add(bar);
    }
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(14, 0.45, 0.45), barMat);
    topRail.position.set(0, 5.3, 0);
    gateGroup.add(topRail);
    animated.prisonGate = gateGroup;
    animated.prisonGateHomeX = 0;
    group.add(gateGroup);
  }

  // glowing 22m Liberation Escape Ring right outside the main gate!
  const escRingMat = new THREE.MeshBasicMaterial({
    color: 0xffa012,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const escRing = new THREE.Mesh(
    new THREE.RingGeometry(prison.escapeRadius - 1.15, prison.escapeRadius, 48),
    escRingMat
  );
  escRing.rotation.x = -Math.PI / 2;
  escRing.position.set(prison.escapeZonePos.x, prison.center.y + 0.14, prison.escapeZonePos.z);
  group.add(escRing);
  animated.escapeRingMat = escRingMat;

  // High-visibility vertical amber beacon above Sector-4 so players locate Prison from across the basin!
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xff8c1a,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 5.5, 95, 16, 1, true), beaconMat);
  beacon.position.set(prison.center.x, prison.center.y + 48, prison.center.z);
  group.add(beacon);
  animated.escapeBeacon = beacon;

  // Prison shortcut jump ramp right outside to vault past a camping cop!
  const pRampPos = new THREE.Vector3(prison.escapeZonePos.x - 16, prison.center.y + 0.08, prison.escapeZonePos.z + 28);
  const ramps = [];
  if (models.ramp_flat) {
    const rm = models.ramp_flat.clone(true);
    rm.position.copy(pRampPos);
    rm.rotation.y = Math.PI - 0.35;
    group.add(rm);
  }
  ramps.push({ pos: pRampPos, yaw: Math.PI - 0.35, halfWidth: 2.85, halfLength: 4.8, height: 2.35, radius: 3.9, isBarrel: false });

  // --- 4. Pit / Repair / Coin-Shop Service Bays (2 on map!) ---
  serviceBays.forEach((bay) => {
    const by = getTerrainHeight(bay.x, bay.z);
    bay.y = by;
    if (models.service_bay) {
      const sb = models.service_bay.clone(true);
      sb.position.set(bay.x, by, bay.z);
      sb.rotation.y = Math.atan2(-bay.x, -bay.z);
      group.add(sb);
    } else {
      const archMat = new THREE.MeshStandardMaterial({ color: 0x262c36, metalness: 0.8, roughness: 0.35 });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.8 }));
      pad.position.set(bay.x, by + 0.08, bay.z);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.7, 9), archMat);
      roof.position.set(bay.x, by + 6.2, bay.z);
      group.add(pad, roof);
    }
    const rMat = new THREE.MeshBasicMaterial({
      color: 0x00d8ff,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.5, 9.6, 32), rMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(bay.x, by + 0.14, bay.z);
    group.add(ring);
    animated.bayRings.push(ring);
  });

  // --- 5. Start/Finish Steel Gantry & Turn Chevron Boards ---
  const startS = samples[0];
  const gantryGroup = new THREE.Group();
  gantryGroup.position.copy(startS.point);
  gantryGroup.rotation.y = Math.atan2(startS.tangent.x, startS.tangent.z);
  const gPillarMat = new THREE.MeshStandardMaterial({ color: 0x262a30, metalness: 0.85, roughness: 0.35 });
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.95, 11.2, 1.15), gPillarMat);
    p.position.set(sx * (HALF_ROAD + 1.1), 5.6, 0);
    gantryGroup.add(p);
  }
  const gBanner = new THREE.Mesh(
    new THREE.BoxGeometry(ROAD_WIDTH + 3.2, 2.25, 0.55),
    new THREE.MeshStandardMaterial({ map: textures.gantryBanner, roughness: 0.4 })
  );
  gBanner.position.set(0, 10.6, 0);
  gantryGroup.add(gBanner);
  group.add(gantryGroup);

  // Vivid Turn-Guide Chevrons on major curves
  const chevMat = new THREE.MeshBasicMaterial({ map: textures.chevron, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.8, roughness: 0.35 });
  for (let i = 0; i < ROAD_SAMPLES; i += 8) {
    const s = samples[i];
    const next = samples[(i + 10) % ROAD_SAMPLES];
    const turn = 1 - s.tangent.dot(next.tangent);
    if (turn > 0.025) {
      const crossY = s.tangent.x * next.tangent.z - s.tangent.z * next.tangent.x;
      const outSide = crossY > 0 ? -1 : 1;
      const cp = s.point.clone().addScaledVector(s.right, outSide * (HALF_ROAD + 2.8));
      const cg = new THREE.Group();
      cg.position.set(cp.x, cp.y, cp.z);
      cg.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z) + (crossY > 0 ? 0.3 : -0.3);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.8, 0.18), poleMat);
      post.position.y = 1.4;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), chevMat);
      board.position.y = 2.6;
      cg.add(post, board);
      group.add(cg);
    }
  }

  // --- 6. Twin-Fan Railway Tunnel Portal ---
  const tunnelIdx = Math.floor(cfg.tunnelT * ROAD_SAMPLES);
  const tS = samples[tunnelIdx];
  const tunnelWorldPos = tS.point.clone();
  if (models.tunnel_portal) {
    const tp = models.tunnel_portal.clone(true);
    tp.position.copy(tS.point);
    tp.rotation.y = Math.atan2(tS.tangent.x, tS.tangent.z);
    tp.traverse((child) => {
      if (child.name.startsWith('TunnelFan_')) animated.tunnelFans.push(child);
    });
    group.add(tp);
  }

  // --- 7. Circuit Jump Ramps (with REAL oriented solid ramp dimensions!) ---
  [72, 224, 376].forEach((idx, ri) => {
    const s = samples[idx % ROAD_SAMPLES];
    const laneOff = ri % 2 === 0 ? -4.2 : 4.2;
    const pos = s.point.clone().addScaledVector(s.right, laneOff);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    if (models.ramp_flat) {
      const rm = models.ramp_flat.clone(true);
      rm.position.set(pos.x, pos.y + 0.08, pos.z);
      rm.rotation.y = yaw;
      group.add(rm);
    }
    ramps.push({ pos, yaw, halfWidth: 2.85, halfLength: 4.8, height: 2.35, radius: 3.8, isBarrel: ri === 1 });
  });

  // --- 8. Sculpted Blender HD Roadside Props (ZERO low-poly primitive cones/bricks!) ---
  const destructibles = [];
  const coneFallbackGeo = new THREE.ConeGeometry(0.32, 0.85, 16);
  const coneFallbackMat = new THREE.MeshStandardMaterial({ color: 0xf25c16, roughness: 0.45 });
  const barrelFallbackGeo = new THREE.CylinderGeometry(0.38, 0.38, 1.05, 20);
  const barrelFallbackMat = new THREE.MeshStandardMaterial({ color: 0x3b6088, metalness: 0.65, roughness: 0.42 });

  let dGroupIdx = 0;
  for (let i = 18; i < ROAD_SAMPLES; i += 28) {
    const s = samples[i];
    const side = dGroupIdx % 2 === 0 ? 1 : -1;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    for (let c = 0; c < 3; c++) {
      const dp = s.point.clone().addScaledVector(s.right, side * (HALF_ROAD - 2.6 - c * 1.25));
      const isBarrel = c === 1 && dGroupIdx % 3 === 0;
      const isBarricade = c === 2 && dGroupIdx % 4 === 1;
      let mesh;
      if (isBarricade && models.prop_barricade) {
        mesh = models.prop_barricade.clone(true);
        mesh.position.set(dp.x, dp.y + 0.08, dp.z);
        mesh.rotation.y = yaw;
      } else if (isBarrel && models.prop_oil_drum) {
        mesh = models.prop_oil_drum.clone(true);
        mesh.position.set(dp.x, dp.y + 0.08, dp.z);
      } else if (!isBarrel && models.prop_traffic_cone) {
        mesh = models.prop_traffic_cone.clone(true);
        mesh.position.set(dp.x, dp.y + 0.08, dp.z);
      } else {
        mesh = new THREE.Mesh(isBarrel ? barrelFallbackGeo : coneFallbackGeo, isBarrel ? barrelFallbackMat : coneFallbackMat);
        mesh.position.set(dp.x, dp.y + (isBarrel ? 0.52 : 0.44), dp.z);
      }
      mesh.traverse((ch) => { if (ch.isMesh) ch.castShadow = !isMobile; });
      group.add(mesh);
      destructibles.push({
        mesh,
        isBarrel,
        alive: true,
        homePos: mesh.position.clone(),
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        timer: 0,
      });
    }
    dGroupIdx++;
  }

  // --- 9. Sculpted Blender HD Nitro Canisters (Sparse & High-Risk!) ---
  const bottleFallbackGeo = new THREE.CylinderGeometry(0.36, 0.42, 1.45, 16);
  const blueBottleMat = new THREE.MeshPhysicalMaterial({
    color: 0x00a8ff, emissive: 0x0078dd, emissiveIntensity: 1.4,
    metalness: 0.25, roughness: 0.12, clearcoat: 1.0,
  });
  const goldBottleMat = new THREE.MeshPhysicalMaterial({
    color: 0xffc414, emissive: 0xe69500, emissiveIntensity: 1.6,
    metalness: 0.72, roughness: 0.14, clearcoat: 1.0,
  });
  let nbIdx = 0;
  for (let i = 45; i < ROAD_SAMPLES; i += 68) {
    const s = samples[i];
    const isGold = nbIdx % 2 === 1;
    const lane = (nbIdx % 2 === 0 ? 1 : -1) * 5.8;
    const bp = s.point.clone().addScaledVector(s.right, lane);
    let bm;
    if (models.prop_nitro_bottle) {
      bm = models.prop_nitro_bottle.clone(true);
      bm.scale.setScalar(1.35);
      bm.traverse((ch) => {
        if (ch.isMesh) {
          const mn = (ch.material?.name || '').toLowerCase();
          if (mn.includes('bottle') || mn.includes('body') || mn.includes('cylinder')) {
            ch.material = isGold ? goldBottleMat : blueBottleMat;
          }
        }
      });
    } else {
      bm = new THREE.Mesh(bottleFallbackGeo, isGold ? goldBottleMat : blueBottleMat);
    }
    bm.position.set(bp.x, bp.y + 1.25, bp.z);
    group.add(bm);
    animated.nitroBottles.push({
      mesh: bm,
      baseY: bp.y + 1.25,
      value: isGold ? 0.48 : 0.24,
      active: true,
      respawn: 0,
      phase: nbIdx * 0.9,
    });
    nbIdx++;
  }

  // --- 10. Sculpted Blender 4.0.2 Basin Terrain (CC0 Poly Haven Photoscanned PBR!) ---
  const terrainGLB = cfg.isAlpine ? models.terrain_alpine : models.terrain_riviera;
  const terrainTexPack = cfg.isAlpine ? textures.snow : textures.grass;
  if (terrainGLB) {
    const tm = terrainGLB.clone(true);
    tm.traverse((ch) => {
      if (ch.isMesh && ch.geometry) {
        ch.receiveShadow = true;
        ch.castShadow = false;
        // Normal safety: if average normal.y < 0, flip winding + recompute normals
        const nrm = ch.geometry.attributes?.normal;
        if (nrm && nrm.count > 0) {
          let sumNy = 0;
          for (let i = 0; i < nrm.count; i++) sumNy += nrm.getY(i);
          if (sumNy / nrm.count < 0) {
            const idxAttr = ch.geometry.index;
            if (idxAttr) {
              const arr = idxAttr.array;
              for (let i = 0; i < arr.length; i += 3) {
                const tmp = arr[i + 1];
                arr[i + 1] = arr[i + 2];
                arr[i + 2] = tmp;
              }
              idxAttr.needsUpdate = true;
            }
            ch.geometry.computeVertexNormals();
          }
        }
        const canSplat = textures.grass?.map && textures.dirt?.map && textures.cliff?.map && textures.snow?.map;
        ch.material = canSplat
          ? createTerrainBiomeMaterial({
              grassTex: textures.grass,
              gravelTex: textures.dirt,
              rockTex: textures.cliff,
              snowTex: textures.snow,
              isAlpine: Boolean(cfg.isAlpine),
              seaY: cfg.seaY,
            })
          : new THREE.MeshStandardMaterial({
              color: cfg.isAlpine ? 0xeef3f8 : 0xebe6db,
              vertexColors: Boolean(ch.geometry.attributes?.color),
              map: terrainTexPack.map,
              normalMap: terrainTexPack.normalMap,
              normalScale: new THREE.Vector2(1.15, 1.15),
              roughnessMap: terrainTexPack.roughnessMap,
              roughness: 0.90,
              metalness: 0.02,
              side: THREE.DoubleSide,
            });
      }
    });
    group.add(tm);
  } else {
    const tSegs = isMobile ? 116 : 168;
    const tGeo = new THREE.PlaneGeometry(worldHalfSize * 2.2, worldHalfSize * 2.2, tSegs, tSegs);
    tGeo.rotateX(-Math.PI / 2);
    const posAttr = tGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setY(i, getTerrainHeight(posAttr.getX(i), posAttr.getZ(i)));
    }
    tGeo.computeVertexNormals();
    const nrmAttr = tGeo.attributes.normal;
    const colArr = new Float32Array(posAttr.count * 3);
    const cGrass = new THREE.Color(cfg.isAlpine ? 0x626b5c : 0x566a3e);
    const cDry = new THREE.Color(cfg.isAlpine ? 0x868c94 : 0x9c8660);
    const cRock = new THREE.Color(cfg.isAlpine ? 0x6e737b : 0x7c7060);
    const cSnow = new THREE.Color(0xe6ecf4);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const ny = nrmAttr.getY(i);
      const cliffBlend = THREE.MathUtils.clamp((0.88 - ny) / 0.26, 0, 1);
      tmpCol.copy(y < 1.5 ? cDry : cGrass).lerp(cRock, cliffBlend);
      if (cfg.isAlpine) {
        const snowBlend = THREE.MathUtils.clamp((y - 18) / 38, 0, 1) * THREE.MathUtils.clamp((ny - 0.5) / 0.35, 0, 1);
        tmpCol.lerp(cSnow, snowBlend);
      }
      colArr[i * 3] = tmpCol.r; colArr[i * 3 + 1] = tmpCol.g; colArr[i * 3 + 2] = tmpCol.b;
    }
    tGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    const terrainMat = new THREE.MeshStandardMaterial({
      color: cfg.isAlpine ? 0xeef3f8 : 0xebe6db,
      vertexColors: true,
      map: terrainTexPack.map,
      normalMap: terrainTexPack.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: terrainTexPack.roughnessMap,
      roughness: 0.90,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const terrainMesh = new THREE.Mesh(tGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);
  }

  // --- 11. Animated Coastal Bay Ocean Surface (North Horizon on Riviera, bayZ = -435!) ---
  if (!cfg.isAlpine) {
    const wGeo = new THREE.PlaneGeometry(1600, 420, 48, 24);
    wGeo.rotateX(-Math.PI / 2);
    const waterMat = createOceanWaterMaterial({
      waterNormalTex: textures.waterNormal,
    });
    const waterMesh = new THREE.Mesh(wGeo, waterMat);
    waterMesh.position.set(0, cfg.seaY, -625);
    animated.waterNormal = textures.waterNormal;
    animated.waterMesh = waterMesh;
    group.add(waterMesh);
  }

  // --- 12. Town Buildings (Riviera ~22 harbor buildings, Alpine mountain village chalets!) ---
  if (models.town_building) {
    const townIdx = cfg.isAlpine
      ? [14, 30, 210, 226, 446]
      : [4, 12, 20, 28, 36, 44, 424, 434, 444, 454, 464, 472];
    const placedBuildings = [];
    const targetBuildings = cfg.isAlpine ? 9 : 22;
    for (const idx of townIdx) {
      if (placedBuildings.length >= targetBuildings) break;
      const s = samples[idx % ROAD_SAMPLES];
      for (const sx of [-1, 1]) {
        if (placedBuildings.length >= targetBuildings) break;
        const bp = s.point.clone().addScaledVector(s.right, sx * (HALF_ROAD + 14.5));
        if (Math.hypot(bp.x - prison.center.x, bp.z - prison.center.z) < 58) continue;
        if (placedBuildings.some((p) => Math.hypot(bp.x - p.x, bp.z - p.z) < 16)) continue;
        const bldg = models.town_building.clone(true);
        const by = getTerrainHeight(bp.x, bp.z);
        if (!cfg.isAlpine && by < cfg.seaY + 0.5) continue;
        bldg.position.set(bp.x, by - 0.5, bp.z);
        bldg.rotation.y = Math.atan2(s.tangent.x, s.tangent.z) + (sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        const sc = cfg.isAlpine ? (0.85 + rand() * 0.22) : (0.92 + rand() * 0.26);
        bldg.scale.set(sc, sc * (0.95 + rand() * 0.25), sc);
        bldg.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = false;
            c.receiveShadow = true;
          }
        });
        group.add(bldg);
        placedBuildings.push({ x: bp.x, z: bp.z });
        registerCircleObstacle(bp.x, bp.z, 5.6 * sc, 'building');
      }
    }
  }

  // --- 13. ~46 Lush Sculpted Stealth Bush Hideout Clusters ---
  const fallbackBushMat = new THREE.MeshStandardMaterial({
    color: 0x3b5c2b,
    roughness: 0.88,
    flatShading: false,
  });
  const bushFallbackGeo = new THREE.DodecahedronGeometry(3.2, 1);

  stealthBushes.forEach((b) => {
    let bushObj;
    if (models.bush_stealth_cluster) {
      bushObj = models.bush_stealth_cluster.clone(true);
      bushObj.position.set(b.x, b.y - 0.2, b.z);
      bushObj.rotation.y = rand() * Math.PI * 2;
      bushObj.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = false;
          c.receiveShadow = false;
        }
      });
    } else {
      // Multi-lobe olive shrub fallback (never a single flat circle!)
      bushObj = new THREE.Group();
      bushObj.position.set(b.x, b.y, b.z);
      const offsets = [[0, 1.3, 0, 1.25], [-2.1, 1.0, 1.2, 0.95], [2.2, 0.95, -1.0, 0.9], [0.8, 1.0, 2.1, 0.88], [-1.2, 0.9, -2.0, 0.85]];
      for (const [ox, oy, oz, os] of offsets) {
        const lobe = new THREE.Mesh(bushFallbackGeo, fallbackBushMat);
        lobe.position.set(ox, oy, oz);
        lobe.scale.set(os * 1.15, os * 0.72, os * 1.05);
        bushObj.add(lobe);
      }
    }
    group.add(bushObj);
    animated.bushMeshes.push({ obj: bushObj, data: b, baseY: b.y });
  });

  const dummy = new THREE.Object3D();

  // --- 14. Sculpted Angular Cliff Boulders (Instanced + Tightened Colliders!) ---
  const placedRocks = [];
  if (models.rock_cliff_a) {
    const rockTarget = isMobile ? 32 : 64;
    const rockMatrices = [];
    for (let i = 0; i < rockTarget * 4 && rockMatrices.length < rockTarget; i++) {
      const isRim = i >= rockTarget * 3;
      const ang = rand() * Math.PI * 2;
      const rad = isRim ? (480 + rand() * 80) : (70 + rand() * 450);
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      if (!isRim && !isPlacementClear(x, z, 12, 22)) continue;
      if (stealthBushes.some((b) => Math.hypot(x - b.x, z - b.z) < 10)) continue;
      const ry = getTerrainHeight(x, z);
      if (!cfg.isAlpine && ry < cfg.seaY + 0.4) continue;
      const sc = isRim ? (1.6 + rand() * 2.4) : (0.8 + rand() * 1.85);
      dummy.position.set(x, ry - 0.7, z);
      dummy.rotation.set(rand() * 0.25, rand() * Math.PI * 2, rand() * 0.25);
      dummy.scale.set(sc * (0.9 + rand() * 0.4), sc * (0.7 + rand() * 0.5), sc);
      dummy.updateMatrix();
      rockMatrices.push(dummy.matrix.clone());
      placedRocks.push({ x, z, y: ry, sc });
      registerCircleObstacle(x, z, 1.95 * sc, 'rock');
    }
    addInstancedGLB(models.rock_cliff_a, rockMatrices, { castShadow: false, receiveShadow: false });
  }

  // --- 15. Dense Instanced Forest (Compact rad = 68..490m, ~10x denser per m^2!) ---
  const placedTrees = [];
  const pineModel = cfg.isAlpine ? models.tree_alpine_pine : models.tree_stone_pine;
  const altModel = cfg.isAlpine ? models.tree_alpine_pine : models.tree_cypress;
  const treeTarget = isMobile ? 54 : 110;
  const pineMatrices = [];
  const altMatrices = [];

  for (let i = 0; i < 2800 && placedTrees.length < treeTarget; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 68 + rand() * 422;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isPlacementClear(x, z, 10, 20)) continue;
    if (stealthBushes.some((b) => Math.hypot(x - b.x, z - b.z) < 8.5)) continue;
    if (placedTrees.some((p) => Math.hypot(x - p.x, z - p.z) < 10.5)) continue;
    const y = getTerrainHeight(x, z);
    if (!cfg.isAlpine && y < cfg.seaY + 1.5) continue;

    const usePine = rand() < 0.65;
    const src = usePine ? pineModel : altModel;
    if (!src) continue;
    const sc = 0.85 + rand() * 0.82;
    dummy.position.set(x, y - 0.35, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    if (usePine) pineMatrices.push(dummy.matrix.clone());
    else altMatrices.push(dummy.matrix.clone());
    placedTrees.push({ x, z, y });
  }
  addInstancedGLB(pineModel, pineMatrices, { castShadow: false, receiveShadow: false });
  if (altModel !== pineModel) {
    addInstancedGLB(altModel, altMatrices, { castShadow: false, receiveShadow: false });
  }

  // --- 16. Brushed-Steel Highway Light Poles (Instanced) ---
  const lampCount = Math.floor(ROAD_SAMPLES / 12) * 2;
  const polesIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 8.2, 0.22), poleMat, lampCount);
  const armsIM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.16, 0.18), poleMat, lampCount);
  const headsIM = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.1, 0.14, 0.36),
    new THREE.MeshBasicMaterial({ color: 0xfff3d8 }),
    lampCount
  );
  let lIdx = 0;
  for (let i = 0; i < ROAD_SAMPLES; i += 12) {
    const s = samples[i];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    for (const sx of [-1, 1]) {
      const lp = s.point.clone().addScaledVector(s.right, sx * (HALF_ROAD + 2.2));
      dummy.position.set(lp.x, lp.y + 4.1, lp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      polesIM.setMatrixAt(lIdx, dummy.matrix);

      dummy.position.set(lp.x - s.right.x * sx * 1.1, lp.y + 8.1, lp.z - s.right.z * sx * 1.1);
      dummy.updateMatrix();
      armsIM.setMatrixAt(lIdx, dummy.matrix);

      dummy.position.set(lp.x - s.right.x * sx * 1.8, lp.y + 7.98, lp.z - s.right.z * sx * 1.8);
      dummy.updateMatrix();
      headsIM.setMatrixAt(lIdx, dummy.matrix);
      lIdx++;
    }
  }
  polesIM.count = lIdx;
  armsIM.count = lIdx;
  headsIM.count = lIdx;
  group.add(polesIM, armsIM, headsIM);

  // --- 17. Jersey Barriers (Instanced along tight outer curves & Sector-4 Prison corners!) ---
  const barrierMatrices = [];
  if (models.barrier_jersey) {
    // Outer edges of tight curves
    for (let i = 0; i < ROAD_SAMPLES; i += 4) {
      const s = samples[i];
      const next = samples[(i + 8) % ROAD_SAMPLES];
      const turn = 1 - s.tangent.dot(next.tangent);
      if (turn > 0.028) {
        const crossY = s.tangent.x * next.tangent.z - s.tangent.z * next.tangent.x;
        const outSide = crossY > 0 ? -1 : 1;
        const bp = s.point.clone().addScaledVector(s.right, outSide * (HALF_ROAD + 1.55));
        dummy.position.set(bp.x, bp.y + 0.02, bp.z);
        dummy.rotation.set(0, Math.atan2(s.tangent.x, s.tangent.z), 0);
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        barrierMatrices.push(dummy.matrix.clone());
      }
    }
    // Sector-4 Prison outer corner protection (leave main south gate apron clear)
    const phw = prison.halfW + 3.2;
    const phd = prison.halfD + 3.2;
    const pCornerOffsets = [
      [-phw, -phd, 0], [-phw + 4.5, -phd, 0], [-phw, -phd + 4.5, Math.PI * 0.5],
      [phw, -phd, 0], [phw - 4.5, -phd, 0], [phw, -phd + 4.5, Math.PI * 0.5],
      [-phw, phd, 0], [-phw, phd - 4.5, Math.PI * 0.5],
      [phw, phd, 0], [phw, phd - 4.5, Math.PI * 0.5],
    ];
    for (const [ox, oz, rotY] of pCornerOffsets) {
      const bx = prison.center.x + ox;
      const bz = prison.center.z + oz;
      dummy.position.set(bx, getTerrainHeight(bx, bz), bz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(1.05);
      dummy.updateMatrix();
      barrierMatrices.push(dummy.matrix.clone());
    }
    addInstancedGLB(models.barrier_jersey, barrierMatrices, { castShadow: false, receiveShadow: true });
  }

  // --- 18. Alpha-Cutout Crossed Grass Tuft Billboards (1 InstancedMesh draw call!) ---
  let grassTuftCount = 0;
  if (textures.grassTuft) {
    // Merge 2 intersecting vertical quads at 0° and 90° into 1 BufferGeometry
    const gPos = new Float32Array([
      // Quad 1 (X-axis)
      -0.5, 0, 0,  0.5, 0, 0,  0.5, 1, 0,  -0.5, 1, 0,
      // Quad 2 (Z-axis)
      0, 0, -0.5,  0, 0, 0.5,  0, 1, 0.5,   0, 1, -0.5,
    ]);
    const gUV = new Float32Array([
      0, 0,  1, 0,  1, 1,  0, 1,
      0, 0,  1, 0,  1, 1,  0, 1,
    ]);
    const gIdx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
    const tuftGeo = new THREE.BufferGeometry();
    tuftGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    tuftGeo.setAttribute('uv', new THREE.BufferAttribute(gUV, 2));
    tuftGeo.setIndex(gIdx);
    tuftGeo.computeVertexNormals();

    const tuftMat = createGrassWindMaterial(textures.grassTuft);

    const tuftMatrices = [];
    const tuftColors = [];
    const palette = cfg.isAlpine
      ? [new THREE.Color(0x98ab94), new THREE.Color(0x7e947d), new THREE.Color(0xb4c0b8)]
      : [new THREE.Color(0x6d8c3e), new THREE.Color(0x88a14a), new THREE.Color(0xa6a354)];

    const pushTuft = (x, y, z, scaleXZ, scaleY) => {
      dummy.position.set(x, y - 0.05, z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();
      tuftMatrices.push(dummy.matrix.clone());
      tuftColors.push(palette[Math.floor(rand() * palette.length)]);
    };

    // Along road shoulders
    const roadStep = isMobile ? 10 : 5;
    for (let i = 0; i < ROAD_SAMPLES; i += roadStep) {
      const s = samples[i];
      for (const side of [-1, 1]) {
        if (rand() < 0.35) continue;
        const off = side * (HALF_ROAD + 2.1 + rand() * 3.8);
        const tp = s.point.clone().addScaledVector(s.right, off);
        const ty = getTerrainHeight(tp.x, tp.z);
        if (!cfg.isAlpine && ty < cfg.seaY + 0.3) continue;
        pushTuft(tp.x, ty, tp.z, 1.0 + rand() * 1.1, 0.8 + rand() * 0.9);
      }
    }
    // Around stealth bushes
    const perBush = isMobile ? 3 : 5;
    for (const b of stealthBushes) {
      for (let k = 0; k < perBush; k++) {
        const a = rand() * Math.PI * 2;
        const r = 3.2 + rand() * 3.8;
        const tx = b.x + Math.cos(a) * r;
        const tz = b.z + Math.sin(a) * r;
        pushTuft(tx, getTerrainHeight(tx, tz), tz, 1.1 + rand() * 1.1, 0.9 + rand() * 0.8);
      }
    }
    // Around rocks
    const rockStep = isMobile ? 2 : 1;
    for (let i = 0; i < placedRocks.length; i += rockStep) {
      const rk = placedRocks[i];
      const a = rand() * Math.PI * 2;
      const r = 1.6 * rk.sc + rand() * 2.2;
      const tx = rk.x + Math.cos(a) * r;
      const tz = rk.z + Math.sin(a) * r;
      pushTuft(tx, getTerrainHeight(tx, tz), tz, 1.2 + rand() * 1.0, 0.9 + rand() * 0.85);
    }
    // Around base of trees
    const treeStep = isMobile ? 2 : 1;
    for (let i = 0; i < placedTrees.length; i += treeStep) {
      const tr = placedTrees[i];
      const a = rand() * Math.PI * 2;
      const r = 1.2 + rand() * 2.8;
      const tx = tr.x + Math.cos(a) * r;
      const tz = tr.z + Math.sin(a) * r;
      pushTuft(tx, getTerrainHeight(tx, tz), tz, 1.05 + rand() * 1.05, 0.85 + rand() * 0.75);
    }

    grassTuftCount = tuftMatrices.length;
    if (grassTuftCount > 0) {
      const grassIM = new THREE.InstancedMesh(tuftGeo, tuftMat, grassTuftCount);
      grassIM.castShadow = false;
      grassIM.receiveShadow = false;
      for (let i = 0; i < grassTuftCount; i++) {
        grassIM.setMatrixAt(i, tuftMatrices[i]);
        grassIM.setColorAt(i, tuftColors[i]);
      }
      grassIM.instanceMatrix.needsUpdate = true;
      if (grassIM.instanceColor) grassIM.instanceColor.needsUpdate = true;
      group.add(grassIM);
    }
  }

  // --- 19. Lightweight Animated World Life ---
  // 19a. 6 Sleek White Wind Turbines along ridges (rad = 360..480m)
  const turbMat = new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.35, metalness: 0.15 });
  const mastGeo = new THREE.CylinderGeometry(0.45, 1.15, 42, 10);
  const nacelleGeo = new THREE.BoxGeometry(1.8, 1.6, 4.4);
  const hubGeo = new THREE.ConeGeometry(0.75, 1.8, 10);
  const bladeGeo = new THREE.BoxGeometry(0.62, 17.5, 0.18);
  const placedTurbines = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.35 + (rand() - 0.5) * 0.25;
    const rad = 365 + rand() * 110;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    if (!cfg.isAlpine && tz < -390) continue; // Keep clear of open bay water
    const ty = getTerrainHeight(tx, tz);
    const tg = new THREE.Group();
    tg.position.set(tx, ty - 0.5, tz);
    tg.rotation.y = Math.atan2(-tx, -tz) + (rand() - 0.5) * 0.4;

    const mast = new THREE.Mesh(mastGeo, turbMat);
    mast.position.y = 21;
    tg.add(mast);

    const nacelle = new THREE.Mesh(nacelleGeo, turbMat);
    nacelle.position.set(0, 42, 0.2);
    tg.add(nacelle);

    const rotor = new THREE.Group();
    rotor.position.set(0, 42, 2.55);
    const hub = new THREE.Mesh(hubGeo, turbMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);

    for (let b = 0; b < 3; b++) {
      const bPivot = new THREE.Group();
      bPivot.rotation.z = (b * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(bladeGeo, turbMat);
      blade.position.y = 8.9;
      blade.rotation.y = 0.16;
      bPivot.add(blade);
      rotor.add(bPivot);
    }
    rotor.rotation.z = rand() * Math.PI * 2;
    tg.add(rotor);
    group.add(tg);
    animated.turbines.push({ rotor, speed: 0.75 + rand() * 0.55 });
    placedTurbines.push({ tx, tz });
  }

  // 19b. 14 Circling V-Wing Birds / Gliders Overhead
  const birdMat = new THREE.MeshBasicMaterial({
    color: cfg.isAlpine ? 0x262c36 : 0xf4f4f0,
    side: THREE.DoubleSide,
  });
  const birdWingGeo = new THREE.PlaneGeometry(1.55, 0.42);
  for (let i = 0; i < 14; i++) {
    const bg = new THREE.Group();
    const wl = new THREE.Mesh(birdWingGeo, birdMat);
    wl.position.set(-0.68, 0.08, 0);
    wl.rotation.set(-Math.PI / 2, -0.18, 0.24);
    const wr = new THREE.Mesh(birdWingGeo, birdMat);
    wr.position.set(0.68, 0.08, 0);
    wr.rotation.set(-Math.PI / 2, 0.18, -0.24);
    bg.add(wl, wr);
    const cx = (rand() - 0.5) * 420;
    const cz = (rand() - 0.5) * 420;
    const cy = 52 + rand() * 58;
    const radius = 26 + rand() * 48;
    const speed = (rand() < 0.5 ? 1 : -1) * (0.28 + rand() * 0.34);
    const phase = rand() * Math.PI * 2;
    bg.position.set(cx + Math.cos(phase) * radius, cy, cz + Math.sin(phase) * radius);
    group.add(bg);
    animated.birds.push({ mesh: bg, cx, cz, cy, radius, speed, phase });
  }

  // 19c. 4 Distant Low-Poly Boats / Yachts gliding across the Riviera bay
  if (!cfg.isAlpine) {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35, metalness: 0.1 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x203248, roughness: 0.25, metalness: 0.4 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfff8ec, roughness: 0.7, side: THREE.DoubleSide });
    const boatConfigs = [
      { z: -495, xMin: -460, xMax: 460, speed: 6.5, dir: 1 },
      { z: -555, xMin: -520, xMax: 520, speed: 4.8, dir: -1 },
      { z: -615, xMin: -580, xMax: 580, speed: 5.4, dir: 1 },
      { z: -675, xMin: -600, xMax: 600, speed: 7.2, dir: -1 },
    ];
    boatConfigs.forEach((bc, bi) => {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.5, 3.6), hullMat);
      hull.position.y = 0.75;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(1.9, 3.4, 4), hullMat);
      bow.rotation.set(0, Math.PI * 0.25, -Math.PI * 0.5);
      bow.position.set(6.4, 0.75, 0);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 2.5), cabinMat);
      cabin.position.set(-1.2, 2.2, 0);
      boat.add(hull, bow, cabin);
      if (bi % 2 === 0) {
        const sail = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8.5, 3), sailMat);
        sail.scale.set(0.25, 1, 1);
        sail.position.set(0.5, 6.2, 0);
        boat.add(sail);
      }
      const startX = bc.xMin + rand() * (bc.xMax - bc.xMin);
      boat.position.set(startX, cfg.seaY + 0.05, bc.z);
      boat.rotation.y = bc.dir > 0 ? 0 : Math.PI;
      group.add(boat);
      animated.boats.push({ mesh: boat, z: bc.z, xMin: bc.xMin, xMax: bc.xMax, speed: bc.speed, dir: bc.dir });
    });
  }

  // 19d. Rotating Radar Dish atop Sector-4 Prison compound
  const radarPivot = new THREE.Group();
  radarPivot.position.set(prison.center.x + prison.halfW - 4.5, prison.center.y + 11.2, prison.center.z - prison.halfD + 4.5);
  const radarPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 1.0, 2.6, 8),
    new THREE.MeshStandardMaterial({ color: 0x3b424d, metalness: 0.75, roughness: 0.4 })
  );
  radarPedestal.position.y = -1.3;
  const radarDish = new THREE.Group();
  const dishArm = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.42, 0.36),
    new THREE.MeshStandardMaterial({ color: 0xd8dee6, metalness: 0.6, roughness: 0.35 })
  );
  const dishBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 0.45, 0.55, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xedf2f7, side: THREE.DoubleSide, roughness: 0.35 })
  );
  dishBowl.rotation.x = Math.PI * 0.42;
  dishBowl.position.set(0, 0.35, 0.25);
  radarDish.add(dishArm, dishBowl);
  radarPivot.add(radarPedestal, radarDish);
  group.add(radarPivot);
  animated.radarDish = radarDish;

  // 19e. Blinking Amber / Red Hazard Beacons (Prison corners, tunnel portal, start gantry)
  const addBeacon = (x, y, z, colorHex, phase) => {
    const bMat = new THREE.MeshBasicMaterial({ color: colorHex });
    const bMesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), bMat);
    bMesh.position.set(x, y, z);
    group.add(bMesh);
    animated.beacons.push({ mat: bMat, phase, baseColor: new THREE.Color(colorHex) });
  };
  addBeacon(prison.center.x - prison.halfW, prison.center.y + 8.6, prison.center.z - prison.halfD, 0xff2b2b, 0.0);
  addBeacon(prison.center.x + prison.halfW, prison.center.y + 8.6, prison.center.z - prison.halfD, 0xff2b2b, 1.5);
  addBeacon(prison.center.x - prison.halfW, prison.center.y + 8.6, prison.center.z + prison.halfD, 0xff9d1a, 0.8);
  addBeacon(prison.center.x + prison.halfW, prison.center.y + 8.6, prison.center.z + prison.halfD, 0xff9d1a, 2.3);
  addBeacon(tS.point.x - tS.right.x * 11, tS.point.y + 9.2, tS.point.z - tS.right.z * 11, 0xff9d1a, 0.4);
  addBeacon(tS.point.x + tS.right.x * 11, tS.point.y + 9.2, tS.point.z + tS.right.z * 11, 0xff9d1a, 1.9);
  addBeacon(startS.point.x - startS.right.x * (HALF_ROAD + 1.1), startS.point.y + 11.6, startS.point.z - startS.right.z * (HALF_ROAD + 1.1), 0xff2b2b, 0.2);
  addBeacon(startS.point.x + startS.right.x * (HALF_ROAD + 1.1), startS.point.y + 11.6, startS.point.z + startS.right.z * (HALF_ROAD + 1.1), 0xff2b2b, 1.7);

  // 19f. Waving Colored Flags / Pennants (Start Gantry, Service Bays, Prison)
  const addFlag = (x, y, z, colorHex, phase) => {
    const fPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 6.2, 6),
      poleMat
    );
    fPole.position.set(x, y + 3.1, z);
    group.add(fPole);

    const fGeo = new THREE.PlaneGeometry(3.2, 1.4, 8, 2);
    fGeo.translate(1.6, 0, 0);
    const fMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const fMesh = new THREE.Mesh(fGeo, fMat);
    fMesh.position.set(x, y + 5.3, z);
    group.add(fMesh);
    const basePos = new Float32Array(fGeo.attributes.position.array);
    animated.flags.push({ mesh: fMesh, basePos, phase });
  };
  addFlag(startS.point.x - startS.right.x * (HALF_ROAD + 3.2), startS.point.y, startS.point.z - startS.right.z * (HALF_ROAD + 3.2), 0xff5a1f, 0.0);
  addFlag(startS.point.x + startS.right.x * (HALF_ROAD + 3.2), startS.point.y, startS.point.z + startS.right.z * (HALF_ROAD + 3.2), 0x00c8ff, 1.2);
  serviceBays.forEach((bay, bi) => {
    addFlag(bay.x + 8.2, bay.y, bay.z, 0x00e5ff, 2.1 + bi * 1.1);
  });
  addFlag(prison.center.x, prison.center.y + 6.0, prison.center.z + prison.halfD - 1.5, 0xffaa00, 3.4);

  // 19g. Lightweight Pursuit Helicopter (hidden until match.heliActive!)
  const heliGroup = new THREE.Group();
  heliGroup.visible = false;
  const heliBodyMat = new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.65, roughness: 0.35 });
  const heliAccentMat = new THREE.MeshStandardMaterial({ color: 0x1c7ed6, emissive: 0x0b4a91, emissiveIntensity: 0.35, roughness: 0.3 });
  const heliGlassMat = new THREE.MeshStandardMaterial({ color: 0x1b3650, metalness: 0.9, roughness: 0.12 });

  const hFuselage = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.0, 5.8), heliBodyMat);
  const hCockpit = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 8), heliGlassMat);
  hCockpit.scale.set(0.95, 0.72, 1.25);
  hCockpit.position.set(0, -0.1, 2.4);
  const hTailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.75, 5.6), heliBodyMat);
  hTailBoom.position.set(0, 0.35, -5.2);
  const hTailFin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.1, 1.3), heliAccentMat);
  hTailFin.position.set(0, 0.95, -7.6);
  const hSkidMat = new THREE.MeshStandardMaterial({ color: 0x2d333d, metalness: 0.8, roughness: 0.4 });
  for (const sx of [-1.2, 1.2]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 5.4), hSkidMat);
    skid.position.set(sx, -1.45, 0.2);
    heliGroup.add(skid);
  }
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.45, 0);
  const rBladeMat = new THREE.MeshBasicMaterial({ color: 0x101318 });
  const mr1 = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.08, 0.48), rBladeMat);
  const mr2 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 11.8), rBladeMat);
  mainRotor.add(mr1, mr2);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.42, 1.15, -7.7);
  const tr1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 0.24), rBladeMat);
  const tr2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 2.1), rBladeMat);
  tailRotor.add(tr1, tr2);

  // Downward volumetric additive spotlight cone
  const coneHeight = 46;
  const coneGeo = new THREE.ConeGeometry(11.5, coneHeight, 20, 1, true);
  coneGeo.translate(0, -coneHeight * 0.5, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xdff2ff,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.set(0, -1.1, 1.8);

  const heliSpot = new THREE.SpotLight(0xeef7ff, 2.4, 90, Math.PI / 5.5, 0.5, 1.2);
  heliSpot.position.set(0, -1.1, 1.8);
  heliSpot.target.position.set(0, -40, 1.8);

  heliGroup.add(hFuselage, hCockpit, hTailBoom, hTailFin, mainRotor, tailRotor, cone, heliSpot, heliSpot.target);
  group.add(heliGroup);
  animated.heli = { group: heliGroup, mainRotor, tailRotor, spotLight: heliSpot, cone };

  return { group, roadMat, ramps, destructibles, animated, tunnelWorldPos };
}
