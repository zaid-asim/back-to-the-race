import * as THREE from 'three';
import { buildPlayableCar } from './vehicleBuilder.js';
import { getHeatConfig, updateHeat } from '../core/matchState.js';

/**
 * Smart Non-Cheating Behavior-Tree Pursuit AI with Heat 1->5 Escalation & Proximity Director:
 * - Pre-spawns up to 5 AI Police slots (interceptor / enforcer / emp_specialist) with zero runtime GLB cloning!
 *   * Heat 1 (0:00-0:45): 2 interceptors placed 130-210m from start (<10s to first chase!)
 *   * Heat 2 (0:45-1:45): 3 units (+1 heavy Enforcer that cuts corner exits to T-bone/pin)
 *   * Heat 3 (1:45-3:00): 4 units (+ tactical roadblock request event hook)
 *   * Heat 4 (3:00-4:30): 5 units (+ EMP Specialist with 5.0s lock & 46m range, + heliActive flag)
 *   * Heat 5 (4:30-6:00 "BLACKOUT"): 5 coordinated pincer units & rapid thermal sweeps!
 * - Smart Repositioning Director: active cops >340m away & out of sight for 7s relocate ahead (150-230m).
 * - 20 Civilian Traffic Sedans for constant high-speed weaving & near-misses!
 */
export function buildPursuitAI(track, models, iceTextures, { playerRole = 'runner', gameMode = 'lockdown' } = {}) {
  const { curve, length, prison, stealthBushes, isPlacementClear } = track;
  const group = new THREE.Group();

  const PARK_POS = new THREE.Vector3(99999, -200, 99999);

  const rivalPalette = [
    { id: 'r1', name: 'R. MORETTI', key: 'car_hyper_v12', paint: 0xc91e17, t: 0.014, lane: -3.5 },
    { id: 'r2', name: 'L. VANCE',   key: 'car_gt_coupe',  paint: 0x0f47b8, t: 0.022, lane:  3.5 },
    { id: 'r3', name: 'K. REISS',   key: 'car_muscle_rs', paint: 0xd9a038, t: 0.030, lane: -1.8 },
    { id: 'r4', name: 'D. COSTA',   key: 'car_hyper_v12', paint: 0x1a202a, t: 0.038, lane:  2.4 },
    { id: 'r5', name: 'E. LAURENT', key: 'car_gt_coupe',  paint: 0xe6e8eb, t: 0.046, lane: -4.8 },
  ];

  // Police unit slot blueprints (pre-spawned up to 5 for Lockdown runner mode!)
  const policeBlueprints = [
    { id: 'cop_ai_0', name: 'UNIT-01',     unitType: 'interceptor',    caliper: 0x1888ff, empRange: 42, empBaseDuration: 5.8, startDist: 145, dir:  1 },
    { id: 'cop_ai_1', name: 'UNIT-02',     unitType: 'interceptor',    caliper: 0x1888ff, empRange: 42, empBaseDuration: 5.8, startDist: 195, dir: -1 },
    { id: 'cop_ai_2', name: 'ENFORCER-03', unitType: 'enforcer',       caliper: 0xff3b30, empRange: 40, empBaseDuration: 5.8, startDist: 215, dir:  1 },
    { id: 'cop_ai_3', name: 'UNIT-04',     unitType: 'interceptor',    caliper: 0x1888ff, empRange: 42, empBaseDuration: 5.8, startDist: 185, dir: -1 },
    { id: 'cop_ai_4', name: 'EMP-05',      unitType: 'emp_specialist', caliper: 0x00f0ff, empRange: 46, empBaseDuration: 5.0, startDist: 170, dir:  1 },
  ];

  function findSampleAtDistance(baseDistMeters) {
    const samples = track.samples;
    if (!samples || samples.length === 0) return { idx: 0, point: new THREE.Vector3(), tangent: new THREE.Vector3(0, 0, 1) };
    const totalLen = Math.max(100, length || 2800);
    const t = ((baseDistMeters / totalLen) % 1 + 1) % 1;
    const idx = Math.floor(t * samples.length) % samples.length;
    return { idx, point: samples[idx].point, tangent: samples[idx].tangent };
  }

  function findSplinePointAtOffset(baseT, offsetMeters) {
    const totalLen = Math.max(100, length || 2800);
    const t = ((baseT + offsetMeters / totalLen) % 1 + 1) % 1;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    return { t, pt, tan };
  }

  // How many slots to pre-spawn and how many start active at Heat 1
  const totalSlots = gameMode === 'race'
    ? 0
    : (playerRole === 'police' ? 1 : (gameMode === 'free_roam' ? 2 : 5));
  const initialActive = gameMode === 'race'
    ? 0
    : (playerRole === 'police' ? 1 : (gameMode === 'free_roam' ? 1 : 2));

  const policeUnits = [];
  for (let i = 0; i < totalSlots; i++) {
    const bp = policeBlueprints[i];
    const src = bp.unitType === 'enforcer'
      ? (models.car_police_interceptor || models.car_muscle_rs || models.car_gt_coupe)
      : (models.car_police_interceptor || models.car_muscle_rs || models.car_gt_coupe);
    const car = buildPlayableCar(src, { isPolice: true, caliperColor: bp.caliper, iceTextures });
    if (bp.unitType === 'enforcer') {
      // Subtle beefier stance for the heavy Enforcer rammer
      car.root.scale.set(1.06, 1.04, 1.05);
    }
    group.add(car.root);

    const active = i < initialActive;
    const sp = findSampleAtDistance(bp.startDist);
    const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);

    const unit = {
      id: bp.id,
      slotIndex: i,
      name: bp.name,
      unitType: bp.unitType, // 'interceptor' | 'enforcer' | 'emp_specialist'
      empRange: bp.empRange,
      empBaseDuration: bp.empBaseDuration,
      role: 'police',
      active,
      car,
      pos: active ? new THREE.Vector3(sp.point.x, sp.point.y + 0.12, sp.point.z) : PARK_POS.clone(),
      vx: 0,
      vz: 0,
      yaw,
      speed: 0,
      wheelAngle: 0,
      steerVisual: 0,
      aiState: 'PATROL', // PATROL | INVESTIGATE_LKP | CHASE | DEFEND_PRISON | FROZEN
      patrolT: sp.idx / Math.max(1, track.samples.length),
      patrolDir: bp.dir,
      targetId: null,
      lkp: null,         // Last Known Position { x, z, timer }
      searchSweep: 0,
      frozenTimer: 0,
      empCooldown: 3.5,
      radarCooldown: 16.0 + i * 5.0,
      alarmDelay: 0,
      stuckTimer: 0,
      reverseTimer: 0,
      outOfSightTimer: 0,
      repositionCooldown: 0,
      nitro: 0.75,
      nitroActive: false,
      braking: false,
    };

    car.root.visible = active;
    car.root.position.copy(unit.pos);
    car.root.rotation.y = yaw;
    policeUnits.push(unit);
  }

  /**
   * Repositions a police unit onto a road spline point ahead (150-230m away by default).
   */
  function repositionCopNear(cop, targetPos, targetYaw = 0, minDist = 150, maxDist = 230) {
    if (!cop) return false;
    const baseQ = track.queryRoad ? track.queryRoad(targetPos.x, targetPos.z) : { t: 0 };
    const dist = minDist + Math.random() * Math.max(10, maxDist - minDist);
    // Prefer placing ahead along target's travel direction
    const sign = (cop.slotIndex % 2 === 0) ? 1 : -1;
    const { t, pt, tan } = findSplinePointAtOffset(baseQ.t || 0, sign * dist);
    const rightX = -tan.z;
    const rightZ = tan.x;
    const laneOffset = (cop.slotIndex % 2 === 0 ? 1 : -1) * 4.0;
    cop.pos.set(pt.x + rightX * laneOffset, pt.y + 0.12, pt.z + rightZ * laneOffset);
    // Face toward the target along the road tangent
    const towardSign = Math.sign((targetPos.x - cop.pos.x) * tan.x + (targetPos.z - cop.pos.z) * tan.z) || 1;
    cop.yaw = Math.atan2(tan.x * towardSign, tan.z * towardSign);
    cop.speed = 24;
    cop.vx = Math.sin(cop.yaw) * cop.speed;
    cop.vz = Math.cos(cop.yaw) * cop.speed;
    cop.patrolT = t;
    cop.stuckTimer = 0;
    cop.reverseTimer = 0;
    cop.outOfSightTimer = 0;
    cop.repositionCooldown = 10.0;
    cop.aiState = 'PATROL';
    cop.car.root.position.copy(cop.pos);
    cop.car.root.rotation.y = cop.yaw;
    return true;
  }

  /**
   * Activates or parks a pre-spawned police unit slot cleanly without GLB cloning!
   */
  function setUnitActive(unit, isActive, spawnOpts = null) {
    if (!unit) return false;
    const next = Boolean(isActive);
    const wasActive = unit.active;
    unit.active = next;
    unit.car.root.visible = next;

    if (!next) {
      unit.pos.copy(PARK_POS);
      unit.vx = 0;
      unit.vz = 0;
      unit.speed = 0;
      unit.frozenTimer = 0;
      unit.lkp = null;
      unit.targetId = null;
      unit.outOfSightTimer = 0;
      unit.aiState = 'PATROL';
      unit.car.setSiren(false, 0);
      unit.car.setNitro(0, 0);
      unit.car.setFrozen(false);
      unit.car.root.position.copy(PARK_POS);
      return true;
    }

    if (!wasActive || spawnOpts?.forceReposition) {
      if (spawnOpts?.targetPos) {
        repositionCopNear(
          unit,
          spawnOpts.targetPos,
          spawnOpts.targetYaw || 0,
          spawnOpts.minDist ?? 150,
          spawnOpts.maxDist ?? 230
        );
      } else {
        const bp = policeBlueprints[unit.slotIndex] || policeBlueprints[0];
        const sp = findSampleAtDistance(bp.startDist);
        unit.pos.set(sp.point.x, sp.point.y + 0.12, sp.point.z);
        unit.yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
        unit.patrolT = sp.idx / Math.max(1, track.samples.length);
        unit.car.root.position.copy(unit.pos);
        unit.car.root.rotation.y = unit.yaw;
      }
      unit.frozenTimer = 0;
      unit.empCooldown = 3.0;
      unit.outOfSightTimer = 0;
      unit.stuckTimer = 0;
      unit.reverseTimer = 0;
    }
    return true;
  }

  // AI Runners (5 runners when player is Police; 4 allied runners when player is Runner!)
  const runnerCount = gameMode === 'lockdown' && playerRole === 'runner' ? 4 : 5;
  const aiRunners = rivalPalette.slice(0, runnerCount).map((sp, idx) => {
    const car = buildPlayableCar(models[sp.key] || models.car_gt_coupe, {
      paintColor: sp.paint,
      caliperColor: 0xff6a00,
      iceTextures,
    });
    group.add(car.root);
    const p = curve.getPointAt(sp.t);
    return {
      ...sp,
      role: 'runner',
      car,
      pos: new THREE.Vector3(p.x, p.y + 0.12, p.z),
      vx: 0,
      vz: 0,
      yaw: 0,
      speed: 0,
      wheelAngle: 0,
      steerVisual: 0,
      t: sp.t,
      prevT: sp.t,
      lap: 1,
      progress: sp.t,
      aiState: 'CIRCUIT_RUN', // CIRCUIT_RUN | EVADE_POLICE | BUSH_STEALTH | JAILBREAK_RESCUE | JAILED_ASSIST
      targetBush: null,
      bushHoldTimer: 0,
      inBush: false,
      jailed: false,
      lightsOn: true,
      ghostTimer: 0,
      smokeDecoyTimer: 0,
      spikeTimer: 0,
      nitro: 0.5,
      nitroActive: false,
      cryoCharges: 2,
      cryoCooldown: 0,
      empStutter: 0,
      braking: false,
      spotted: false,
      stuckTimer: 0,
      reverseTimer: 0,
      assistTimer: 12 + idx * 4,
      knockCooldown: 0,
    };
  });

  // 12 Batched Civilian Traffic Sedans cruising the compact ~2.7 km circuit (~1 every 225m!)
  const TRAFFIC_COUNT = 12;
  const traffic = [];
  const sedanColors = [0xd4d7dc, 0x262c34, 0x6b727a, 0x1e3f5c, 0x662426, 0x2a4536, 0xbab4a8];
  for (let i = 0; i < TRAFFIC_COUNT; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const laneOffset = dir * (i % 4 < 2 ? 7.8 : 4.2);
    const cg = models.traffic_sedan
      ? models.traffic_sedan.clone(true)
      : new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 4.2), new THREE.MeshStandardMaterial({ color: 0x888888 }));
    if (models.traffic_sedan) {
      cg.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = false;
          c.receiveShadow = false;
          if ((c.material.name || '').toLowerCase().includes('carbody')) {
            c.material = new THREE.MeshStandardMaterial({
              color: sedanColors[i % sedanColors.length],
              metalness: 0.55,
              roughness: 0.28,
            });
          }
        }
      });
    }
    group.add(cg);
    traffic.push({
      mesh: cg,
      t: ((i + 0.5) / TRAFFIC_COUNT) % 1,
      dir,
      laneOffset,
      speed: (14 + (i % 4) * 2.5) / Math.max(100, length),
      worldPos: new THREE.Vector3(),
      nearMissCooldown: 0,
    });
  }

  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /**
   * 5-ray obstacle feeler steering toward a world (tx, tz) point with smooth reverse recovery!
   */
  function driveUnitToward(u, tx, tz, desiredSpeed, dt, allowReverse = true) {
    if (u.reverseTimer > 0) {
      u.reverseTimer -= dt;
      u.yaw += 1.8 * dt;
      u.speed = THREE.MathUtils.lerp(u.speed, -11, dt * 4);
      u.braking = false;
    } else {
      const dx = tx - u.pos.x;
      const dz = tz - u.pos.z;
      const dist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(dx, dz);
      let yawErr = normAngle(targetYaw - u.yaw);

      // Whisker avoidance against Prison walls / boulders / buildings (uses true RIGHT vector!)
      let avoid = 0;
      const fwdX = Math.sin(u.yaw);
      const fwdZ = Math.cos(u.yaw);
      const rightX = -Math.cos(u.yaw);
      const rightZ = Math.sin(u.yaw);
      if (track.hasObstacleAt) {
        const lx = u.pos.x + (fwdX * 0.8 - rightX * 0.52) * 14;
        const lz = u.pos.z + (fwdZ * 0.8 - rightZ * 0.52) * 14;
        const rx = u.pos.x + (fwdX * 0.8 + rightX * 0.52) * 14;
        const rz = u.pos.z + (fwdZ * 0.8 + rightZ * 0.52) * 14;
        if (track.hasObstacleAt(lx, lz, 2.5)) avoid -= 0.85; // obstacle LEFT -> steer RIGHT (-yaw)
        if (track.hasObstacleAt(rx, rz, 2.5)) avoid += 0.85; // obstacle RIGHT -> steer LEFT (+yaw)
      }

      const steer = THREE.MathUtils.clamp(yawErr * 2.2 + avoid, -1, 1);
      const turnCap = Math.min(1, Math.abs(u.speed) / 8 + 0.25);
      const turnRate = u.unitType === 'enforcer' ? 2.55 : 2.35;
      u.yaw += steer * turnRate * turnCap * dt;
      u.steerVisual = THREE.MathUtils.lerp(u.steerVisual, steer * 0.48, Math.min(1, dt * 10));

      const turnSlow = Math.max(0.45, 1 - Math.abs(yawErr) * 0.48);
      const cap = Math.min(desiredSpeed * turnSlow, u.spikeTimer > 0 ? 32 : 999);
      const accel = cap > u.speed ? (u.nitroActive ? 3.25 : 2.05) : 3.2;
      u.speed = THREE.MathUtils.lerp(u.speed, dist < 2.2 ? 0 : cap, Math.min(1, dt * accel));
      u.braking = u.speed > cap + 4;

      if (allowReverse && desiredSpeed > 14 && Math.abs(u.speed) < 2.2 && dist > 12) {
        u.stuckTimer += dt;
        if (u.stuckTimer > 1.8) {
          u.reverseTimer = 1.05;
          u.stuckTimer = 0;
        }
      } else {
        u.stuckTimer = Math.max(0, u.stuckTimer - dt);
      }
    }

    const fwdX = Math.sin(u.yaw);
    const fwdZ = Math.cos(u.yaw);
    u.vx = fwdX * u.speed;
    u.vz = fwdZ * u.speed;
    u.pos.x += u.vx * dt;
    u.pos.z += u.vz * dt;

    if (track.resolveCollisions) {
      const hit = track.resolveCollisions(u.pos, 1.95);
      if (hit.collided) u.speed *= 0.45;
    }
    const g = track.getDriveSurface(u.pos.x, u.pos.z, u.yaw);
    u.pos.y = g.y + 0.10;
    u.t = g.q.t;

    const lim = track.worldHalfSize - 50;
    if (Math.abs(u.pos.x) > lim) u.pos.x = Math.sign(u.pos.x) * lim;
    if (Math.abs(u.pos.z) > lim) u.pos.z = Math.sign(u.pos.z) * lim;
  }

  function findNearestBush(x, z, awayFrom = null) {
    let best = null;
    let bestScore = Infinity;
    for (const b of stealthBushes) {
      const d = Math.hypot(x - b.x, z - b.z);
      let sc = d;
      if (awayFrom) {
        const dc = Math.hypot(b.x - awayFrom.x, b.z - awayFrom.z);
        if (dc < 55) sc += 220;
      }
      if (sc < bestScore) { bestScore = sc; best = b; }
    }
    return best;
  }

  function resetAll() {
    policeUnits.forEach((cop, i) => {
      const shouldBeActive = i < initialActive;
      const bp = policeBlueprints[i] || policeBlueprints[0];
      const sp = findSampleAtDistance(bp.startDist);
      cop.yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
      cop.vx = 0; cop.vz = 0; cop.speed = 0; cop.frozenTimer = 0;
      cop.aiState = 'PATROL'; cop.patrolT = sp.idx / Math.max(1, track.samples.length);
      cop.lkp = null; cop.targetId = null; cop.empCooldown = 3.5;
      cop.radarCooldown = 16.0 + i * 5.0;
      cop.alarmDelay = 0; cop.searchSweep = 0; cop.stuckTimer = 0; cop.reverseTimer = 0;
      cop.outOfSightTimer = 0; cop.repositionCooldown = 0;
      cop.nitro = 0.75; cop.nitroActive = false; cop.braking = false;
      cop.car.setFrozen(false); cop.car.setSiren(false, 0);
      cop.car.setNitro(0, 0); cop.car.setBraking(false, 0.1);
      cop.active = shouldBeActive;
      cop.car.root.visible = shouldBeActive;
      if (shouldBeActive) {
        cop.pos.set(sp.point.x, sp.point.y + 0.10, sp.point.z);
      } else {
        cop.pos.copy(PARK_POS);
      }
      cop.car.root.position.copy(cop.pos);
      cop.car.root.rotation.y = cop.yaw;
    });
    aiRunners.forEach((r, idx) => {
      const t = 0.012 + idx * 0.010;
      const sp = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      r.pos.set(sp.x, sp.y + 0.10, sp.z);
      r.yaw = Math.atan2(tan.x, tan.z);
      r.t = t; r.prevT = t; r.lap = 1; r.progress = t;
      r.vx = 0; r.vz = 0; r.speed = 0; r.jailed = false; r.inBush = false;
      r.spotted = false; r.lightsOn = true; r.ghostTimer = 0; r.smokeDecoyTimer = 0;
      r.spikeTimer = 0; r.empStutter = 0; r.cryoCharges = 2; r.cryoCooldown = 0;
      r.stuckTimer = 0; r.reverseTimer = 0; r.nitro = 0.5; r.nitroActive = false;
      r.braking = false; r.knockCooldown = 0; r.assistTimer = 12 + idx * 4;
      r.aiState = 'CIRCUIT_RUN'; r.targetBush = null;
      r.car.root.visible = true;
      r.car.setGhost(false, 0); r.car.setEmpGlow(0, false, 0);
      r.car.setFrozen(false); r.car.setNitro(0, 0);
      r.car.setBraking(false, 0.1); r.car.setLights(true);
    });
  }

  const tmpP = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();

  function update({
    dt,
    time,
    active,
    countdownActive,
    match,
    pursuit,
    playerEntity,
    onPlayerFreeze,
    onAiCryoUsed,
    onAiPrisonAssist,
    onHeatChange,
    onRoadblockRequest,
    autoUpdateHeat = true,
  }) {
    // 1. Update civilian traffic smoothly
    for (const tc of traffic) {
      if (tc.nearMissCooldown > 0) tc.nearMissCooldown -= dt;
      tc.t = (tc.t + tc.dir * tc.speed * dt + 1) % 1;
      curve.getPointAt(tc.t, tmpP);
      curve.getTangentAt(tc.t, tmpTan).normalize();
      tmpRight.set(-tmpTan.z, 0, tmpTan.x).normalize();
      tc.worldPos.set(tmpP.x + tmpRight.x * tc.laneOffset, tmpP.y + 0.1, tmpP.z + tmpRight.z * tc.laneOffset);
      tc.mesh.position.copy(tc.worldPos);
      tc.mesh.rotation.y = Math.atan2(tmpTan.x * tc.dir, tmpTan.z * tc.dir);
    }

    // Build unified runner target list (includes player if playing as Runner!)
    const allRunners = [...aiRunners];
    if (playerEntity && playerEntity.role === 'runner') {
      allRunners.push(playerEntity);
    }
    for (const r of allRunners) r.spotted = false;
    const jailedExists = allRunners.some((r) => r.jailed);
    const freeRunners = allRunners.filter((r) => !r.jailed);
    const focusRunner = (playerEntity && playerEntity.role === 'runner' && !playerEntity.jailed)
      ? playerEntity
      : freeRunners[0];

    // Update Heat 1->5 progression & tactical roadblock requests (unless main.js opts out)
    if (active && !countdownActive && match && autoUpdateHeat) {
      const inChase = policeUnits.some((c) => c.active && c.aiState === 'CHASE');
      const speedKmh = playerEntity ? Math.abs(playerEntity.speed || 0) * 3.6 : 0;
      const heatRes = updateHeat(match, dt, { inChase, speedKmh });
      if (pursuit?.setHeliActive) pursuit.setHeliActive(match.heliActive);
      if (heatRes.changed) {
        onHeatChange?.({
          prevHeat: heatRes.prevHeat,
          heatLevel: heatRes.heatLevel,
          config: getHeatConfig(heatRes.heatLevel),
        });
      }
      if (heatRes.roadblockTrigger && focusRunner) {
        const rq = track.queryRoad ? track.queryRoad(focusRunner.pos.x, focusRunner.pos.z) : { t: 0 };
        const ahead = findSplinePointAtOffset(rq.t || 0, 175);
        const yaw = Math.atan2(ahead.tan.x, ahead.tan.z);
        const payload = { x: ahead.pt.x, z: ahead.pt.z, yaw, heatLevel: match.heatLevel };
        match.lastRoadblockPos = payload;
        if (pursuit?.requestRoadblock) pursuit.requestRoadblock(payload);
        onRoadblockRequest?.(payload);
      }
    }

    // Scale active police pack size to match current Heat tier!
    const heatCfg = getHeatConfig(match?.heatLevel || 1);
    const desiredActivePolice = gameMode === 'race'
      ? 0
      : (playerRole === 'police'
        ? 1
        : (gameMode === 'free_roam'
          ? Math.min(2, Math.max(1, heatCfg.policeCount - 1))
          : Math.min(policeUnits.length, heatCfg.policeCount)));

    if (active && !countdownActive) {
      for (let i = 0; i < policeUnits.length; i++) {
        const cop = policeUnits[i];
        if (i < desiredActivePolice && !cop.active) {
          setUnitActive(cop, true, focusRunner ? {
            targetPos: focusRunner.pos,
            targetYaw: focusRunner.yaw || 0,
            minDist: 150,
            maxDist: 230,
          } : null);
        }
      }
    }

    // 2. Update AI Police units (ZERO wallhack — uses real canCopSpotRunner!)
    for (const cop of policeUnits) {
      if (!cop.active) {
        cop.car.root.visible = false;
        continue;
      }

      if (cop.empCooldown > 0) cop.empCooldown -= dt;
      if (cop.radarCooldown > 0) cop.radarCooldown -= dt;
      if (cop.repositionCooldown > 0) cop.repositionCooldown -= dt;

      if (cop.frozenTimer > 0) {
        cop.frozenTimer = Math.max(0, cop.frozenTimer - dt);
        cop.speed *= Math.exp(-3.2 * dt);
        cop.aiState = 'FROZEN';
        cop.car.setFrozen(true);
        cop.car.setNitro(0, time);
        cop.car.setSiren(false, time);
        cop.car.root.position.copy(cop.pos);
        continue;
      } else {
        cop.car.setFrozen(false);
        if (cop.aiState === 'FROZEN') cop.aiState = cop.lkp ? 'INVESTIGATE_LKP' : 'PATROL';
      }

      if (!active || countdownActive) {
        cop.car.setSiren(false, time);
        cop.car.root.position.copy(cop.pos);
        cop.car.root.rotation.y = cop.yaw;
        continue;
      }

      // Check real line-of-sight + vision cone + bush stealth against every free runner!
      let closestSpotted = null;
      let closestDist = Infinity;
      for (const r of freeRunners) {
        const noiseScale = r.isPlayer ? (1.0 + (match.mods.noiseScale || 0)) : 1.0;
        const canSee = pursuit.canCopSpotRunner(cop.pos, cop.yaw, r, noiseScale, match.radarJamTimer > 0);
        if (canSee) {
          r.spotted = true;
          const d = Math.hypot(r.pos.x - cop.pos.x, r.pos.z - cop.pos.z);
          if (d < closestDist) { closestDist = d; closestSpotted = r; }
        }
      }

      // Smart Repositioning Director: relocate cops >340m away & out of sight for 7s!
      if (focusRunner && cop.repositionCooldown <= 0) {
        const distToFocus = Math.hypot(focusRunner.pos.x - cop.pos.x, focusRunner.pos.z - cop.pos.z);
        if (distToFocus > 340 && !closestSpotted) {
          cop.outOfSightTimer += dt;
          if (cop.outOfSightTimer >= 7.0) {
            repositionCopNear(cop, focusRunner.pos, focusRunner.yaw || 0, 150, 230);
          }
        } else {
          cop.outOfSightTimer = 0;
        }
      }

      // If Jailbreak alarm is ringing, Police reacts after 2.2s delay & races to defend Prison!
      if (match.escapeActive) {
        cop.alarmDelay += dt;
        if (cop.alarmDelay > 2.2) {
          cop.aiState = 'DEFEND_PRISON';
        }
      } else {
        cop.alarmDelay = 0;
        if (cop.aiState === 'DEFEND_PRISON') cop.aiState = 'PATROL';
      }

      if (closestSpotted) {
        cop.aiState = 'CHASE';
        cop.targetId = closestSpotted.id;
        cop.lkp = { x: closestSpotted.pos.x, z: closestSpotted.pos.z, timer: 9.5 };
      } else if (cop.aiState === 'CHASE' && cop.lkp) {
        cop.aiState = 'INVESTIGATE_LKP';
      }

      // Periodic tactical Thermal Radar Sweep (faster at Heat 4-5!)
      if (cop.aiState === 'PATROL' && cop.radarCooldown <= 0 && freeRunners.length > 0 && gameMode === 'lockdown') {
        const rMin = heatCfg.radarCooldownMin || 28;
        const rMax = heatCfg.radarCooldownMax || 40;
        cop.radarCooldown = rMin + Math.random() * Math.max(2, rMax - rMin);
        pursuit.triggerRadarVisual(cop.pos);
      }

      // Execute role-specialized state steering (ZERO circling / ZERO donuts!)
      if (cop.aiState === 'DEFEND_PRISON') {
        driveUnitToward(cop, prison.escapeZonePos.x, prison.escapeZonePos.z + 8, 58, dt);
        cop.nitroActive = Math.hypot(cop.pos.x - prison.escapeZonePos.x, cop.pos.z - prison.escapeZonePos.z) > 85;
      } else if (cop.aiState === 'CHASE' && closestSpotted) {
        const isEnforcer = cop.unitType === 'enforcer';
        const isSpecialist = cop.unitType === 'emp_specialist';
        const heatBoost = (heatCfg.level - 1) * 2.2;

        // Heat 5 "BLACKOUT" coordinated pincer flank slots!
        let flank = 0;
        if (heatCfg.pincer) {
          const pincerOffsets = [-7.5, 7.5, 0, -4.2, 4.2];
          flank = pincerOffsets[cop.slotIndex % pincerOffsets.length];
        } else {
          flank = isEnforcer ? 1.8 : (cop.slotIndex % 2 === 1 ? 3.8 : -1.2);
        }

        // Enforcer cuts corner exits aggressively to T-bone / pin; EMP Specialist holds tether range!
        const leadT = isEnforcer
          ? Math.min(0.95, closestDist / 82)
          : (isSpecialist ? Math.min(0.45, closestDist / 130) : Math.min(0.58, closestDist / 115));

        const fx = -Math.cos(closestSpotted.yaw || 0) * flank;
        const fz = Math.sin(closestSpotted.yaw || 0) * flank;
        const tx = closestSpotted.pos.x + (closestSpotted.vx || 0) * leadT + fx;
        const tz = closestSpotted.pos.z + (closestSpotted.vz || 0) * leadT + fz;

        const baseChaseSpd = isEnforcer ? 68 : (isSpecialist ? 62 : 64);
        const targetSpd = closestDist > 60
          ? baseChaseSpd + heatBoost
          : Math.max(40, (closestSpotted.speed || 40) + (isEnforcer ? 16 : 12) + heatBoost * 0.5);

        cop.nitroActive = closestDist > 38 && closestDist < 165;
        driveUnitToward(cop, tx, tz, targetSpd, dt);
      } else if (cop.aiState === 'INVESTIGATE_LKP' && cop.lkp) {
        cop.lkp.timer -= dt;
        const dl = Math.hypot(cop.lkp.x - cop.pos.x, cop.lkp.z - cop.pos.z);
        if (dl > 12) {
          driveUnitToward(cop, cop.lkp.x, cop.lkp.z, 48, dt);
        } else {
          // Stop cleanly and sweep headlights/scanner left-right (no donuts!)
          cop.speed = THREE.MathUtils.lerp(cop.speed, 0, Math.min(1, dt * 4.5));
          cop.vx = 0; cop.vz = 0;
          cop.searchSweep += dt * 1.4;
          cop.yaw += Math.sin(cop.searchSweep) * 0.55 * dt;
          cop.braking = true;
        }
        if (cop.lkp.timer <= 0) {
          cop.lkp = null;
          cop.aiState = 'PATROL';
        }
        cop.nitroActive = false;
      } else {
        // Real road-following patrol anchored to Police car's ACTUAL closest spline point!
        const rqNow = track.queryRoad(cop.pos.x, cop.pos.z);
        const dir = cop.patrolDir || (cop.slotIndex % 2 === 1 ? -1 : 1);
        const lookT = (rqNow.t + dir * 0.032 + 1) % 1;
        const look = curve.getPointAt(lookT);
        const lookTan = curve.getTangentAt(lookT).normalize();
        const rightX = -lookTan.z;
        const rightZ = lookTan.x;
        const patrolLane = dir * 4.6;
        cop.patrolT = rqNow.t;
        driveUnitToward(cop, look.x + rightX * patrolLane, look.z + rightZ * patrolLane, 46, dt);
        cop.nitroActive = false;
      }

      cop.car.setSiren(cop.aiState === 'CHASE' || cop.aiState === 'DEFEND_PRISON' || cop.aiState === 'INVESTIGATE_LKP', time);
      cop.car.setNitro(cop.nitroActive ? 2 : 0, time);
      cop.car.setBraking(cop.braking, dt);
      cop.car.root.position.copy(cop.pos);
      cop.car.root.rotation.y = cop.yaw;
      cop.wheelAngle += cop.speed * dt * 2.5;
      cop.car.spinWheels(cop.wheelAngle, cop.steerVisual);
    }

    // Build active police list (includes player if playing as Police!)
    const allPolice = policeUnits.filter((c) => c.active);
    if (playerEntity && playerEntity.role === 'police') {
      allPolice.push(playerEntity);
    }

    // 3. Update AI Runners (stealth hiding, rescues, evasion, Cryo counter!)
    for (const r of aiRunners) {
      if (r.knockCooldown > 0) r.knockCooldown -= dt;
      if (r.cryoCooldown > 0) r.cryoCooldown -= dt;
      if (r.ghostTimer > 0) r.ghostTimer = Math.max(0, r.ghostTimer - dt);
      if (r.smokeDecoyTimer > 0) r.smokeDecoyTimer = Math.max(0, r.smokeDecoyTimer - dt);
      if (r.spikeTimer > 0) r.spikeTimer = Math.max(0, r.spikeTimer - dt);

      if (r.jailed) {
        r.speed = 0;
        r.vx = 0;
        r.vz = 0;
        const slot = aiRunners.indexOf(r);
        r.pos.set(
          prison.jailSpawn.x + (slot % 3 - 1) * 5.2,
          prison.jailSpawn.y,
          prison.jailSpawn.z - Math.floor(slot / 3) * 6.5
        );
        r.car.root.position.copy(r.pos);
        r.car.root.rotation.y = 0;
        r.car.setFrozen(false);
        r.car.setEmpGlow(0, false, time);
        r.car.setBraking(true, dt);
        r.car.setNitro(0, time);
        // Periodic AI teammate assist tasks inside Prison!
        r.assistTimer -= dt;
        if (r.assistTimer <= 0 && active) {
          r.assistTimer = 24 + Math.random() * 14;
          onAiPrisonAssist?.(r);
        }
        continue;
      }

      if (!active || countdownActive) {
        r.car.root.position.copy(r.pos);
        r.car.root.rotation.y = r.yaw;
        continue;
      }

      // Check nearest active Police car
      let nearestCop = null;
      let nearestCopDist = Infinity;
      for (const cop of allPolice) {
        if (cop.frozenTimer > 0) continue;
        const d = Math.hypot(cop.pos.x - r.pos.x, cop.pos.z - r.pos.z);
        if (d < nearestCopDist) { nearestCopDist = d; nearestCop = cop; }
      }

      // Determine smart tactical state
      const wantRescue = gameMode === 'lockdown' && jailedExists && r.id === aiRunners.find((x) => !x.jailed)?.id;
      const inBushNow = Boolean(track.findBushAt(r.pos.x, r.pos.z));
      r.inBush = inBushNow;
      r.lightsOn = !inBushNow;
      r.car.setLights(r.lightsOn);

      if (wantRescue) {
        r.aiState = 'JAILBREAK_RESCUE';
      } else if (nearestCop && nearestCopDist < 55) {
        r.aiState = (r.nitro < 0.25 && gameMode === 'lockdown') ? 'BUSH_STEALTH' : 'EVADE_POLICE';
      } else if (r.aiState === 'BUSH_STEALTH' && r.bushHoldTimer > 0) {
        r.bushHoldTimer -= dt;
      } else {
        r.aiState = 'CIRCUIT_RUN';
        r.targetBush = null;
      }

      // Defensive Cryo Freezer when EMP-tethered past 2.8s!
      if (pursuit.emp.active && pursuit.emp.targetId === r.id && pursuit.emp.progress > 2.8 && r.cryoCharges > 0 && r.cryoCooldown <= 0) {
        r.cryoCharges -= 1;
        r.cryoCooldown = 16;
        onAiCryoUsed?.(r);
      }

      // Execute behavior steering
      if (r.aiState === 'JAILBREAK_RESCUE') {
        const dp = Math.hypot(r.pos.x - prison.escapeZonePos.x, r.pos.z - prison.escapeZonePos.z);
        if (dp > 12) {
          r.nitroActive = dp > 80 && r.nitro > 0.2;
          driveUnitToward(r, prison.escapeZonePos.x, prison.escapeZonePos.z, 54, dt);
        } else {
          // Orbit cleanly inside the 16m escape ring outside the closed gate!
          const a = time * 1.1;
          driveUnitToward(r, prison.escapeZonePos.x + Math.cos(a) * 7.5, prison.escapeZonePos.z + Math.sin(a) * 7.5, 20, dt, true);
          r.nitroActive = false;
        }
      } else if (r.aiState === 'BUSH_STEALTH') {
        if (!r.targetBush) {
          r.targetBush = findNearestBush(r.pos.x, r.pos.z, nearestCop?.pos);
          r.bushHoldTimer = 7.5;
        }
        if (r.targetBush) {
          const db = Math.hypot(r.pos.x - r.targetBush.x, r.pos.z - r.targetBush.z);
          if (db > 3.5) driveUnitToward(r, r.targetBush.x, r.targetBush.z, 48, dt);
          else { r.speed = THREE.MathUtils.lerp(r.speed, 0, dt * 4); r.vx = 0; r.vz = 0; }
        }
        r.nitroActive = false;
      } else if (r.aiState === 'EVADE_POLICE' && nearestCop) {
        // Sprint away from Police blended with forward circuit flow!
        const awayX = r.pos.x - nearestCop.pos.x;
        const awayZ = r.pos.z - nearestCop.pos.z;
        const len = Math.max(0.01, Math.hypot(awayX, awayZ));
        const ahead = curve.getPointAt((r.t + 0.03) % 1);
        const tx = ahead.x * 0.45 + (r.pos.x + (awayX / len) * 65) * 0.55;
        const tz = ahead.z * 0.45 + (r.pos.z + (awayZ / len) * 65) * 0.55;
        r.nitroActive = r.nitro > 0.25 && nearestCopDist < 38;
        driveUnitToward(r, tx, tz, r.nitroActive ? 64 : 56, dt);
      } else {
        // High-speed circuit racing with lane offset
        const nextPt = curve.getPointAt((r.t + 0.022) % 1);
        const nextTan = curve.getTangentAt((r.t + 0.022) % 1).normalize();
        const rightX = -nextTan.z;
        const rightZ = nextTan.x;
        r.nitroActive = false;
        driveUnitToward(r, nextPt.x + rightX * r.lane, nextPt.z + rightZ * r.lane, 54, dt);
      }

      if (r.nitroActive) r.nitro = Math.max(0, r.nitro - dt * 0.25);
      else if (Math.abs(r.steerVisual) > 0.22) r.nitro = Math.min(1, r.nitro + dt * 0.14);

      if (r.t < r.prevT - 0.55) r.lap += 1;
      r.prevT = r.t;
      r.progress = (r.lap - 1) + r.t;

      r.car.setGhost(r.ghostTimer > 0, time);
      r.car.setEmpGlow(pursuit.emp.active && pursuit.emp.targetId === r.id ? pursuit.emp.progress / pursuit.emp.duration : 0, false, time);
      r.car.setNitro(r.nitroActive ? 1 : 0, time);
      r.car.setBraking(r.braking, dt);
      r.car.root.position.copy(r.pos);
      r.car.root.rotation.y = r.yaw;
      r.wheelAngle += r.speed * dt * 2.5;
      r.car.spinWheels(r.wheelAngle, r.steerVisual);
    }
  }

  return { group, policeUnits, aiRunners, traffic, resetAll, update, setUnitActive, repositionCopNear };
}
