import * as THREE from 'three';

export const ROAD_WIDTH = 22;
export const HALF_ROAD = ROAD_WIDTH * 0.5;
export const ROAD_SAMPLES = 480;
export const WORLD_HALF_SIZE = 640; // ~1.0 km playable basin + mountain amphitheater rim!

export const PRISON_CONFIG = {
  center: new THREE.Vector3(0, 0, -28), // Reachable from every corner in <15s!
  halfW: 23,
  halfD: 21,
  gateWidth: 14,
  gatePos: new THREE.Vector3(0, 0, -7), // +Z face of compound
  escapeZonePos: new THREE.Vector3(0, 0, 14), // 16m Liberation Ring clearly outside gate!
  escapeRadius: 16,
  jailSpawn: new THREE.Vector3(0, 0, -32),
  releasePos: new THREE.Vector3(0, 0, 18),
  releaseYaw: 0, // faces +Z toward Old Harbor Town
};

export const TRACK_CONFIGS = {
  riviera: {
    id: 'riviera',
    name: 'RIVIERA BASIN',
    subtitle: '2.7 KM CIRCUIT • SECTOR-4 PRISON • HEAT ESCALATION',
    seaY: -6.5,
    isAlpine: false,
    defaultWeather: 0,
    objectives: [
      { id: 'air', label: 'AIR TIME', target: 3.0, unit: 's' },
      { id: 'drift', label: 'DRIFT', target: 180, unit: 'm' },
      { id: 'smash', label: 'DESTROY OBSTACLES', target: 5, unit: '' },
    ],
    // Compact ~2.7 km Mediterranean circuit looping around Old Harbor, Coastal Bridge,
    // Twin-Fan Railway Tunnel, Quarry Bowl, & Pine Stealth Reserve!
    controlPoints: [
      new THREE.Vector3(-202, 0.5, 302),   // Old Harbor Town Straight
      new THREE.Vector3(0, 0.5, 324),
      new THREE.Vector3(209, 2.2, 295),
      new THREE.Vector3(374, 6.5, 209),    // Red Rock Quarry Sweep
      new THREE.Vector3(464, 11.0, 68),
      new THREE.Vector3(475, 14.0, -104),  // Twin-Fan Tunnel Portal
      new THREE.Vector3(389, 11.0, -266),
      new THREE.Vector3(227, 6.5, -371),   // Upper Ridge Overlook
      new THREE.Vector3(22, 3.0, -403),    // Coastal Bay Bridge
      new THREE.Vector3(-209, 5.0, -356),
      new THREE.Vector3(-385, 9.5, -245),  // Pine Stealth Reserve
      new THREE.Vector3(-464, 12.0, -79),
      new THREE.Vector3(-443, 8.0, 104),
      new THREE.Vector3(-356, 3.2, 234),
    ],
    tunnelT: 0.36,
    splitRange: [0.30, 0.44],
    // Cross-basin gravel/dirt shortcuts linking Prison gate apron, Town, Quarry, Tunnel & Reserve!
    dirtRoads: [
      [new THREE.Vector3(-202, 0.5, 302), new THREE.Vector3(-86, 0.5, 151), new THREE.Vector3(0, 0.5, 42), new THREE.Vector3(0, 0.5, 16)],
      [new THREE.Vector3(28, 0.5, -8), new THREE.Vector3(135, 2.8, -72), new THREE.Vector3(295, 6.5, -101), new THREE.Vector3(475, 14.0, -104)],
      [new THREE.Vector3(-28, 0.5, -8), new THREE.Vector3(-151, 3.0, -61), new THREE.Vector3(-317, 6.5, -79), new THREE.Vector3(-464, 12.0, -79)],
      [new THREE.Vector3(0, 0.5, 324), new THREE.Vector3(140, 2.0, 187), new THREE.Vector3(299, 4.5, 119), new THREE.Vector3(374, 6.5, 209)],
      [new THREE.Vector3(0, 0.5, -56), new THREE.Vector3(9, 1.5, -202), new THREE.Vector3(22, 3.0, -403)],
    ],
    serviceBays: [
      new THREE.Vector3(126, 0.5, 133),
      new THREE.Vector3(-169, 0.5, -133),
    ],
  },
  alpine: {
    id: 'alpine',
    name: 'ALPINE BASIN PASS',
    subtitle: '2.5 KM PASS • SNOW GORGE • VIADUCT JUMPS',
    seaY: -36.0,
    isAlpine: true,
    defaultWeather: 2,
    objectives: [
      { id: 'shock', label: 'NITRO SHOCKWAVE', target: 1, unit: '' },
      { id: 'drift', label: 'DRIFT', target: 200, unit: 'm' },
      { id: 'air', label: 'AIR TIME', target: 3.0, unit: 's' },
    ],
    controlPoints: [
      new THREE.Vector3(-187, 4.0, 284),
      new THREE.Vector3(0, 6.5, 310),
      new THREE.Vector3(194, 14.0, 281),
      new THREE.Vector3(360, 24.0, 173),
      new THREE.Vector3(432, 29.0, 14),
      new THREE.Vector3(407, 22.0, -151),
      new THREE.Vector3(295, 13.0, -302),
      new THREE.Vector3(108, 9.5, -378),
      new THREE.Vector3(-101, 12.0, -367),
      new THREE.Vector3(-302, 18.0, -284),
      new THREE.Vector3(-425, 24.0, -140),
      new THREE.Vector3(-436, 19.0, 40),
      new THREE.Vector3(-356, 12.0, 198),
    ],
    tunnelT: 0.48,
    splitRange: [0.42, 0.56],
    dirtRoads: [
      [new THREE.Vector3(0, 6.5, 310), new THREE.Vector3(0, 4.0, 148), new THREE.Vector3(0, 2.0, 16)],
      [new THREE.Vector3(28, 2.0, -8), new THREE.Vector3(173, 10.0, -72), new THREE.Vector3(407, 22.0, -151)],
      [new THREE.Vector3(-28, 2.0, -8), new THREE.Vector3(-173, 8.0, -65), new THREE.Vector3(-425, 24.0, -140)],
      [new THREE.Vector3(0, 2.0, -56), new THREE.Vector3(32, 5.0, -202), new THREE.Vector3(108, 9.5, -378)],
    ],
    serviceBays: [
      new THREE.Vector3(119, 5.0, 126),
      new THREE.Vector3(-158, 6.0, -122),
    ],
  },
};

// Lightweight 100m spatial hash grid for O(1) mobile collision & stealth queries
function createSpatialGrid(cellSize = 100) {
  const cells = new Map();
  const key = (cx, cz) => `${cx},${cz}`;

  function insertCircle(x, z, r, data) {
    const x0 = Math.floor((x - r) / cellSize);
    const x1 = Math.floor((x + r) / cellSize);
    const z0 = Math.floor((z - r) / cellSize);
    const z1 = Math.floor((z + r) / cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        let arr = cells.get(k);
        if (!arr) { arr = []; cells.set(k, arr); }
        arr.push({ x, z, r, ...data });
      }
    }
  }

  function insertAABB(minX, maxX, minZ, maxZ, data) {
    const x0 = Math.floor(minX / cellSize);
    const x1 = Math.floor(maxX / cellSize);
    const z0 = Math.floor(minZ / cellSize);
    const z1 = Math.floor(maxZ / cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        let arr = cells.get(k);
        if (!arr) { arr = []; cells.set(k, arr); }
        arr.push({ aabb: true, minX, maxX, minZ, maxZ, ...data });
      }
    }
  }

  function queryPoint(x, z) {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    return cells.get(key(cx, cz)) || [];
  }

  function queryArea(x, z, r) {
    const x0 = Math.floor((x - r) / cellSize);
    const x1 = Math.floor((x + r) / cellSize);
    const z0 = Math.floor((z - r) / cellSize);
    const z1 = Math.floor((z + r) / cellSize);
    if (x0 === x1 && z0 === z1) return cells.get(key(x0, z0)) || [];
    const out = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = cells.get(key(cx, cz));
        if (arr) out.push(...arr);
      }
    }
    return out;
  }

  return { insertCircle, insertAABB, queryPoint, queryArea };
}

function distToSegmentSq(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createTrackRuntime(trackId = 'riviera') {
  const cfg = TRACK_CONFIGS[trackId] || TRACK_CONFIGS.riviera;
  const curve = new THREE.CatmullRomCurve3(cfg.controlPoints, true, 'catmullrom', 0.5);
  const length = curve.getLength();

  const samples = [];
  for (let i = 0; i < ROAD_SAMPLES; i++) {
    const t = i / ROAD_SAMPLES;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    samples.push({ t, point, tangent, right });
  }

  // Smooth dirt cross-cuts curves & segment lists for fast distance queries
  const dirtCurves = (cfg.dirtRoads || []).map((pts) => new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4));
  const dirtSegments = [];
  dirtCurves.forEach((dc) => {
    const div = 24;
    let prev = dc.getPointAt(0);
    for (let i = 1; i <= div; i++) {
      const next = dc.getPointAt(i / div);
      dirtSegments.push({ ax: prev.x, az: prev.z, bx: next.x, bz: next.z });
      prev = next;
    }
  });

  // Precompute Prison compound base height (flat carved pad for clean walls & gate!)
  const prisonBaseY = cfg.isAlpine ? 2.0 : 0.4;
  const prisonCenter = new THREE.Vector3(PRISON_CONFIG.center.x, prisonBaseY, PRISON_CONFIG.center.z);
  const prisonGatePos = new THREE.Vector3(PRISON_CONFIG.gatePos.x, prisonBaseY, PRISON_CONFIG.gatePos.z);
  const prisonEscapePos = new THREE.Vector3(PRISON_CONFIG.escapeZonePos.x, prisonBaseY, PRISON_CONFIG.escapeZonePos.z);

  const prison = {
    ...PRISON_CONFIG,
    center: prisonCenter,
    gatePos: prisonGatePos,
    escapeZonePos: prisonEscapePos,
    jailSpawn: new THREE.Vector3(PRISON_CONFIG.jailSpawn.x, prisonBaseY + 0.14, PRISON_CONFIG.jailSpawn.z),
    releasePos: new THREE.Vector3(PRISON_CONFIG.releasePos.x, prisonBaseY + 0.14, PRISON_CONFIG.releasePos.z),
    gateOpen: false, // toggled dynamically during 10s Jailbreak!
  };

  const colliderGrid = createSpatialGrid(100);
  const bushGrid = createSpatialGrid(90);

  // Register Sector-4 Prison outer perimeter walls (with openable +Z Gate!)
  const px = prison.center.x;
  const pz = prison.center.z;
  const hw = prison.halfW;
  const hd = prison.halfD;
  const gw = prison.gateWidth * 0.5;
  // Back wall (-Z), Left wall (-X), Right wall (+X)
  colliderGrid.insertAABB(px - hw, px + hw, pz - hd - 1.5, pz - hd + 1.5, { kind: 'prison_wall' });
  colliderGrid.insertAABB(px - hw - 1.5, px - hw + 1.5, pz - hd, pz + hd, { kind: 'prison_wall' });
  colliderGrid.insertAABB(px + hw - 1.5, px + hw + 1.5, pz - hd, pz + hd, { kind: 'prison_wall' });
  // Front wall cheeks flanking the steel gate
  colliderGrid.insertAABB(px - hw, px - gw, pz + hd - 1.5, pz + hd + 1.5, { kind: 'prison_wall' });
  colliderGrid.insertAABB(px + gw, px + hw, pz + hd - 1.5, pz + hd + 1.5, { kind: 'prison_wall' });
  // Dynamic gate blocker (ignored when prison.gateOpen === true or player is inside jail)
  colliderGrid.insertAABB(px - gw, px + gw, pz + hd - 1.2, pz + hd + 1.2, { kind: 'prison_gate' });

  // Fast coarse spline road query (searches every 3rd sample then refines neighbors!)
  function queryRoad(x, z) {
    let bestDistSq = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < ROAD_SAMPLES; i += 3) {
      const s = samples[i];
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) { bestDistSq = dSq; bestIdx = i; }
    }
    for (let off = -3; off <= 3; off++) {
      const idx = (bestIdx + off + ROAD_SAMPLES) % ROAD_SAMPLES;
      const s = samples[idx];
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) { bestDistSq = dSq; bestIdx = idx; }
    }
    const s = samples[bestIdx];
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

  function distToWater(x, z) {
    if (cfg.isAlpine) return 999;
    // Coastal bay lies strictly on the far North edge outside the bridge
    const bayZ = -435 + Math.sin(x * 0.011) * 24;
    return z - bayZ;
  }

  function isOnDirtRoad(x, z, halfW = 8.5) {
    const rSq = halfW * halfW;
    for (let i = 0; i < dirtSegments.length; i++) {
      const seg = dirtSegments[i];
      if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < rSq) return true;
    }
    return false;
  }

  /**
   * Exact shared heightfield used by terrain mesh, every prop, AND vehicle off-road physics!
   */
  function getTerrainHeight(x, z) {
    const rad = Math.hypot(x, z);
    let naturalY = 0;

    // Gentle navigable basin floor with dramatic outer mountain ring!
    naturalY =
      Math.sin(x * 0.0095) * Math.cos(z * 0.009) * 3.8 +
      Math.sin(x * 0.021 + z * 0.016) * 1.9;

    if (rad > 480) {
      const m = (rad - 480) / 180;
      const ridge =
        Math.sin(x * 0.014) * Math.cos(z * 0.013) * 38 +
        Math.sin(x * 0.028 + z * 0.023) * 22 +
        Math.cos(x * 0.009 - z * 0.018) * 26;
      naturalY += Math.pow(m, cfg.isAlpine ? 1.25 : 1.38) * (cfg.isAlpine ? 168 : 132) + Math.max(0, ridge) * m;

      // Exact same outer rim detail as build_terrain.py (zero visual/physics mismatch!)
      const rBlendRaw = THREE.MathUtils.clamp((rad - 505) / 80, 0, 1);
      const rimBlend = rBlendRaw * rBlendRaw * (3 - 2 * rBlendRaw);
      if (rimBlend > 0.001) {
        const n1 = 1.0 - Math.abs(Math.sin(x * 0.028 + z * 0.019) * Math.cos(z * 0.026 - x * 0.014));
        const n2 = 1.0 - Math.abs(Math.sin(x * 0.055 - z * 0.043 + 1.3));
        const detail = cfg.isAlpine
          ? (n1 * n1 * 14.0 + n2 * 5.0)
          : (Math.sin(x * 0.031) * Math.cos(z * 0.029) * 4.0 + n1 * 6.0);
        naturalY += detail * rimBlend;
      }
    } else if (cfg.isAlpine) {
      naturalY += 4.2 + Math.sin(x * 0.015 - z * 0.014) * 3.4;
    }

    // Carve northern coastal bay on Riviera track (bridge spans over it!)
    if (!cfg.isAlpine) {
      const wDist = distToWater(x, z);
      if (wDist < 34) {
        const k = THREE.MathUtils.clamp((34 - wDist) / 48, 0, 1);
        naturalY = THREE.MathUtils.lerp(naturalY, cfg.seaY - 6.0, k * k);
      }
    }

    // Smooth flat pad for Sector-4 Prison Compound & Liberation Ring!
    const dPrison = Math.hypot(x - prison.center.x, z - (prison.center.z + 12));
    if (dPrison < 78) {
      const k = THREE.MathUtils.clamp((dPrison - 42) / 36, 0, 1);
      const s = k * k * (3 - 2 * k);
      naturalY = THREE.MathUtils.lerp(prisonBaseY - 0.14, naturalY, s);
    }

    // Smooth flat pads for Service Bays
    for (const bay of cfg.serviceBays) {
      const db = Math.hypot(x - bay.x, z - bay.z);
      if (db < 36) {
        const k = THREE.MathUtils.clamp((db - 18) / 18, 0, 1);
        const s = k * k * (3 - 2 * k);
        naturalY = THREE.MathUtils.lerp(prisonBaseY - 0.12, naturalY, s);
      }
    }

    // Smooth embankment up/down to main Grand Circuit ribbon
    const q = queryRoad(x, z);
    if (q.dist < HALF_ROAD + 26) {
      const roadY = q.sample.point.y - 0.14;
      const blend = THREE.MathUtils.clamp((q.dist - (HALF_ROAD + 3.0)) / 23.0, 0, 1);
      const smooth = blend * blend * (3 - 2 * blend);
      return THREE.MathUtils.lerp(roadY, naturalY, smooth);
    }
    return naturalY;
  }

  /**
   * Unified drive surface query returning exact Y, heading-aligned slopePitch, and road info.
   */
  function getDriveSurface(x, z, yaw = 0) {
    const q = queryRoad(x, z);
    let y;
    let slopePitch = 0;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    if (q.dist <= HALF_ROAD + 8.0) {
      const s = q.sample;
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const along = dx * s.tangent.x + dz * s.tangent.z;
      const segLen = length / ROAD_SAMPLES;
      const frac = THREE.MathUtils.clamp(along / segLen, -1, 1);
      const sOther = samples[(q.idx + (frac >= 0 ? 1 : -1) + ROAD_SAMPLES) % ROAD_SAMPLES];
      const roadY = THREE.MathUtils.lerp(s.point.y, sOther.point.y, Math.abs(frac));
      const terrY = getTerrainHeight(x, z);
      const blend = THREE.MathUtils.clamp((q.dist - (HALF_ROAD - 0.5)) / 8.5, 0, 1);
      const smooth = blend * blend * (3 - 2 * blend);
      y = THREE.MathUtils.lerp(roadY, terrY, smooth);
      const dirSign = (s.tangent.x * fx + s.tangent.z * fz) >= 0 ? 1 : -1;
      const rPitch = Math.asin(THREE.MathUtils.clamp(s.tangent.y * dirSign, -0.45, 0.45));
      const yF = getTerrainHeight(x + fx * 2.0, z + fz * 2.0);
      const yB = getTerrainHeight(x - fx * 2.0, z - fz * 2.0);
      const tPitch = Math.atan2(yF - yB, 4.0) * 0.55;
      slopePitch = THREE.MathUtils.lerp(rPitch, tPitch, smooth);
    } else {
      y = getTerrainHeight(x, z);
      const yF = getTerrainHeight(x + fx * 2.0, z + fz * 2.0);
      const yB = getTerrainHeight(x - fx * 2.0, z - fz * 2.0);
      slopePitch = Math.atan2(yF - yB, 4.0) * 0.55;
    }
    return { y, slopePitch, q };
  }

  // Generate ~45 deterministic Stealth Bush Hideout pockets across the basin!
  const rand = seededRand(cfg.isAlpine ? 7711 : 3329);
  const stealthBushes = [];

  const seedSpots = [
    [-68, 32], [68, 38], [-92, -62], [95, -72], [0, -145],
    [-160, 120], [160, 105], [-210, 260], [210, 280],
    [-330, 160], [330, 195], [-340, -250], [310, -260],
    [-145, -340], [140, -355], [-430, 35], [440, 25],
    [-460, -210], [450, -220], [-210, 350], [240, 345],
    [-110, 275], [115, 290], [-515, -30], [510, -20],
    [-380, -385], [385, -370], [-50, 345], [60, 355],
  ];
  seedSpots.forEach(([sx, sz], i) => {
    const q = queryRoad(sx, sz);
    if (q.dist < HALF_ROAD + 8) return;
    if (!cfg.isAlpine && distToWater(sx, sz) < 28) return;
    const by = getTerrainHeight(sx, sz);
    const bush = { id: i, x: sx, y: by, z: sz, radius: 5.4, rustleCooldown: 0 };
    stealthBushes.push(bush);
    bushGrid.insertCircle(sx, sz, bush.radius, bush);
  });

  for (let i = 0; i < 240 && stealthBushes.length < 46; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 95 + rand() * 540;
    const sx = Math.cos(ang) * rad;
    const sz = Math.sin(ang) * rad;
    if (Math.hypot(sx - prison.center.x, sz - prison.center.z) < 56) continue;
    if (queryRoad(sx, sz).dist < HALF_ROAD + 10) continue;
    if (!cfg.isAlpine && distToWater(sx, sz) < 35) continue;
    if (stealthBushes.some((b) => Math.hypot(sx - b.x, sz - b.z) < 55)) continue;
    const by = getTerrainHeight(sx, sz);
    const bush = { id: stealthBushes.length, x: sx, y: by, z: sz, radius: 5.2, rustleCooldown: 0 };
    stealthBushes.push(bush);
    bushGrid.insertCircle(sx, sz, bush.radius, bush);
  }

  function findBushAt(x, z) {
    const near = bushGrid.queryPoint(x, z);
    for (let i = 0; i < near.length; i++) {
      const b = near[i];
      if ((x - b.x) * (x - b.x) + (z - b.z) * (z - b.z) <= b.r * b.r) {
        return b;
      }
    }
    return null;
  }

  function getSurfaceAt(x, z) {
    if (findBushAt(x, z)) return 'bush';
    const q = queryRoad(x, z);
    if (q.dist <= HALF_ROAD + 1.0) return cfg.isAlpine ? 'alpine' : 'asphalt';
    if (Math.abs(x - prison.center.x) < hw + 14 && Math.abs(z - (prison.center.z + 10)) < hd + 22) {
      return 'asphalt';
    }
    if (isOnDirtRoad(x, z, 9.0)) return 'gravel';
    return 'grass';
  }

  function registerCircleObstacle(x, z, r, kind = 'rock') {
    colliderGrid.insertCircle(x, z, r, { kind });
  }

  function registerAABBObstacle(minX, maxX, minZ, maxZ, kind = 'building') {
    colliderGrid.insertAABB(minX, maxX, minZ, maxZ, { kind });
  }

  function resolveCollisions(pos, radius = 1.9) {
    const near = colliderGrid.queryArea(pos.x, pos.z, radius + 2.0);
    let collided = false;
    let outNx = 0;
    let outNz = 0;

    for (let i = 0; i < near.length; i++) {
      const o = near[i];
      if (o.kind === 'prison_gate' && prison.gateOpen) continue;

      if (o.aabb) {
        const cx = THREE.MathUtils.clamp(pos.x, o.minX, o.maxX);
        const cz = THREE.MathUtils.clamp(pos.z, o.minZ, o.maxZ);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          let nx = 0, nz = 1;
          if (dist > 1e-4) {
            nx = dx / dist; nz = dz / dist;
            pos.x += nx * (radius - dist);
            pos.z += nz * (radius - dist);
          } else {
            const dl = pos.x - o.minX;
            const dr = o.maxX - pos.x;
            const db = pos.z - o.minZ;
            const dt = o.maxZ - pos.z;
            const m = Math.min(dl, dr, db, dt);
            if (m === dl) { nx = -1; nz = 0; pos.x = o.minX - radius; }
            else if (m === dr) { nx = 1; nz = 0; pos.x = o.maxX + radius; }
            else if (m === db) { nx = 0; nz = -1; pos.z = o.minZ - radius; }
            else { nx = 0; nz = 1; pos.z = o.maxZ + radius; }
          }
          collided = true; outNx = nx; outNz = nz;
        }
      } else {
        const dx = pos.x - o.x;
        const dz = pos.z - o.z;
        const minD = radius + o.r;
        const distSq = dx * dx + dz * dz;
        if (distSq < minD * minD) {
          const dist = Math.sqrt(distSq);
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          pos.x += nx * (minD - dist);
          pos.z += nz * (minD - dist);
          collided = true; outNx = nx; outNz = nz;
        }
      }
    }
    return { collided, nx: outNx, nz: outNz };
  }

  function hasObstacleAt(x, z, pad = 2.0) {
    const near = colliderGrid.queryArea(x, z, pad);
    for (let i = 0; i < near.length; i++) {
      const o = near[i];
      if (o.kind === 'prison_gate' && prison.gateOpen) continue;
      if (o.aabb) {
        if (x > o.minX - pad && x < o.maxX + pad && z > o.minZ - pad && z < o.maxZ + pad) return true;
      } else {
        if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < (o.r + pad) * (o.r + pad)) return true;
      }
    }
    return false;
  }

  /**
   * Real line-of-sight check sampling terrain crest & physical obstacles (2m step catches thin walls!)
   */
  function hasLineOfSight(ax, az, bx, bz) {
    const dist = Math.hypot(bx - ax, bz - az);
    if (dist > 140) return false;
    const steps = Math.max(4, Math.ceil(dist / 2.2));
    const ay = getTerrainHeight(ax, az) + 1.8;
    const by = getTerrainHeight(bx, bz) + 1.5;

    for (let s = 1; s < steps; s++) {
      const f = s / steps;
      const px2 = ax + (bx - ax) * f;
      const pz2 = az + (bz - az) * f;
      const rayY = ay + (by - ay) * f;
      if (getTerrainHeight(px2, pz2) > rayY + 1.4) return false;

      const near = colliderGrid.queryPoint(px2, pz2);
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (o.kind === 'prison_gate') continue;
        if (o.aabb) {
          if (px2 > o.minX && px2 < o.maxX && pz2 > o.minZ && pz2 < o.maxZ) return false;
        } else if (o.kind === 'building' || o.kind === 'rock') {
          if ((px2 - o.x) * (px2 - o.x) + (pz2 - o.z) * (pz2 - o.z) < o.r * o.r) return false;
        }
      }
    }
    return true;
  }

  function isPlacementClear(x, z, roadPad = 14, waterPad = 24) {
    if (queryRoad(x, z).dist < HALF_ROAD + roadPad) return false;
    if (!cfg.isAlpine && distToWater(x, z) < waterPad) return false;
    if (Math.hypot(x - prison.center.x, z - (prison.center.z + 10)) < 58) return false;
    for (const bay of cfg.serviceBays) {
      if (Math.hypot(x - bay.x, z - bay.z) < 28) return false;
    }
    if (isOnDirtRoad(x, z, 11.5)) return false;
    return true;
  }

  return {
    cfg,
    curve,
    length,
    samples,
    worldHalfSize: WORLD_HALF_SIZE,
    dirtCurves,
    prison,
    stealthBushes,
    serviceBays: cfg.serviceBays,
    distToWater,
    isOnDirtRoad,
    queryRoad,
    getTerrainHeight,
    getDriveSurface,
    getSurfaceAt,
    findBushAt,
    registerCircleObstacle,
    registerAABBObstacle,
    hasObstacleAt,
    resolveCollisions,
    hasLineOfSight,
    isPlacementClear,
  };
}
