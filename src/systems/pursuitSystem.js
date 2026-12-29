import * as THREE from 'three';

/**
 * Core Asymmetrical Pursuit Mechanics System:
 * - Real Vision Cone + Noise Radius + Bush Stealth Concealment (zero wallhack radar!)
 * - 5.8s Continuous Electro-Shock EMP Tether (5.0s / 46m for emp_specialist!) with dynamic crackling 3D lightning arc
 * - Cryo Freezer frost pulse (4.5s freeze, cancels active EMP tether!)
 * - Smoke Decoy, Thermal Radar Sweep, EMP Capacitor Shield, & Spike Strips (4s auto-reinflate!)
 * - Tactical Roadblock request event hook (Heat 3+) & Heli spotlight active flag (Heat 4-5)
 * - Sector-4 Prison 10s Liberation Escape Ring with 2s leave grace & gate alarm!
 */
export function createPursuitSystem(scene, track, vfx) {
  // Dynamic jagged lightning arc line connecting Police bumper -> target roof during EMP Charge!
  const arcPts = new Float32Array(18 * 3);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPts, 3));
  const arcMat = new THREE.LineBasicMaterial({ color: 0x54f0ff, transparent: true, opacity: 0.95 });
  const arcLine = new THREE.Line(arcGeo, arcMat);
  arcLine.frustumCulled = false;
  arcLine.visible = false;
  scene.add(arcLine);

  // Expanding Cryo Freeze pulse ring
  const cryoMat = new THREE.MeshBasicMaterial({
    color: 0x7ef0ff,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cryoRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.35, 28), cryoMat);
  cryoRing.rotation.x = -Math.PI / 2;
  cryoRing.visible = false;
  scene.add(cryoRing);
  let cryoAnimTimer = 0;

  // Expanding Thermal Radar Sweep ring
  const radarMat = new THREE.MeshBasicMaterial({
    color: 0xff8a1c,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const radarRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 48), radarMat);
  radarRing.rotation.x = -Math.PI / 2;
  radarRing.visible = false;
  scene.add(radarRing);
  let radarAnimTimer = 0;

  // Dropped Spike Strips (auto-expire after 24s; punctured tires reinflate in 4s!)
  const spikeStrips = [];
  const spikeGeo = new THREE.BoxGeometry(6.8, 0.22, 0.95);
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0x22262e, metalness: 0.85, roughness: 0.35 });

  // Active EMP tether state
  const emp = {
    active: false,
    copId: null,
    targetId: null,
    progress: 0,      // 0..duration (5.8s base; 5.0s for emp_specialist)
    duration: 5.8,
    losGrace: 0,      // 1.4s brief grace behind pillars/trees before breaking
  };

  // Global Police Thermal Radar Sweep timer
  let radarSweepTimer = 0;

  // Heat 4-5 Helicopter spotlight flag & Heat 3+ Roadblock event hook
  let heliActive = false;
  const pendingRoadblocks = [];
  const roadblockListeners = new Set();

  function dropSpikeStrip(pos, yaw, ownerId) {
    const mesh = new THREE.Mesh(spikeGeo, spikeMat);
    mesh.position.set(pos.x, pos.y + 0.14, pos.z);
    mesh.rotation.y = yaw;
    scene.add(mesh);
    spikeStrips.push({ mesh, pos: pos.clone(), yaw, ownerId, life: 24.0 });
  }

  function triggerCryoVisual(origin) {
    cryoRing.position.set(origin.x, origin.y + 0.35, origin.z);
    cryoRing.scale.setScalar(1);
    cryoRing.visible = true;
    cryoAnimTimer = 0.55;
    vfx.emitSparks(origin.clone().add(new THREE.Vector3(0, 1.2, 0)), 14, 0x8ef2ff, 16);
  }

  function triggerRadarVisual(origin, duration = 6.0) {
    radarRing.position.set(origin.x, origin.y + 0.5, origin.z);
    radarRing.scale.setScalar(1);
    radarRing.visible = true;
    radarAnimTimer = 1.6;
    radarSweepTimer = Math.max(radarSweepTimer, duration);
  }

  function getEmpRangeForCop(cop, match = null) {
    if (!cop || cop === 'player' || cop.id === 'player' || cop.isPlayer) {
      return 44 + (match?.mods?.empRange || 0);
    }
    if (cop.unitType === 'emp_specialist') return 46;
    return Number.isFinite(cop.empRange) ? cop.empRange : 42;
  }

  function getEmpDurationForCop(cop, match = null, targetEmpResist = 0) {
    const isSpecialist = cop?.unitType === 'emp_specialist';
    const heatLevel = match?.heatLevel || 1;
    const heatDelta = heatLevel >= 5 ? -0.65 : heatLevel >= 4 ? -0.35 : heatLevel >= 3 ? -0.15 : 0;
    const baseStart = isSpecialist ? 5.0 : 5.8;
    const base =
      baseStart +
      heatDelta +
      (match?.mods?.empTimeDelta || 0) +
      ((match?.empCoilDrainTimer || 0) > 0 ? 2.0 : 0) +
      targetEmpResist;
    return Math.max(4.2, base);
  }

  function onRoadblockRequest(cb) {
    if (typeof cb !== 'function') return () => {};
    roadblockListeners.add(cb);
    return () => roadblockListeners.delete(cb);
  }

  function requestRoadblock(payload) {
    const req = {
      x: payload.x,
      z: payload.z,
      yaw: payload.yaw || 0,
      heatLevel: payload.heatLevel || 3,
      timestamp: performance.now(),
    };
    pendingRoadblocks.push(req);
    if (pendingRoadblocks.length > 6) pendingRoadblocks.shift();
    for (const cb of roadblockListeners) {
      try { cb(req); } catch { /* ignore listener errors */ }
    }
    return req;
  }

  function consumeRoadblockRequest() {
    return pendingRoadblocks.shift() || null;
  }

  function updateArcVisual(copPos, targetPos, time, ratio) {
    if (!copPos || !targetPos) {
      arcLine.visible = false;
      return;
    }
    arcLine.visible = true;
    arcMat.color.setHex(ratio > 0.72 ? 0xff4582 : 0x54f0ff);
    const pos = arcGeo.attributes.position.array;
    const count = 18;
    for (let i = 0; i < count; i++) {
      const f = i / (count - 1);
      const jolt = (i === 0 || i === count - 1) ? 0 : Math.sin(f * Math.PI) * (0.65 + ratio * 0.55);
      pos[i * 3]     = THREE.MathUtils.lerp(copPos.x, targetPos.x, f) + Math.sin(time * 95 + i * 2.1) * jolt;
      pos[i * 3 + 1] = THREE.MathUtils.lerp(copPos.y + 1.0, targetPos.y + 1.2, f) + Math.cos(time * 82 + i * 1.7) * jolt * 0.7 + Math.sin(f * Math.PI) * 1.4;
      pos[i * 3 + 2] = THREE.MathUtils.lerp(copPos.z, targetPos.z, f) + Math.sin(time * 108 + i * 2.7) * jolt;
    }
    arcGeo.attributes.position.needsUpdate = true;
  }

  /**
   * Real LOS + Vision Cone + Engine Noise + Bush Concealment check!
   */
  function canCopSpotRunner(copPos, copYaw, runnerState, noiseScale = 1.0, globalRadarJam = false) {
    if (runnerState.jailed || runnerState.ghostTimer > 0) return false;

    const dx = runnerState.pos.x - copPos.x;
    const dz = runnerState.pos.z - copPos.z;
    const dist = Math.hypot(dx, dz);

    // Direct visual proximity always spots even during radar jam!
    const closeReveal = runnerState.inBush ? 14.0 : 24.0;
    if (dist < closeReveal) return true;
    if (globalRadarJam) return false;
    if (runnerState.smokeDecoyTimer > 0) return false;

    // Thermal radar sweep exposes everyone within 260m even inside bushes!
    if (radarSweepTimer > 0 && dist < 260) return true;

    // Engine noise detection radius (lights off + low speed = whisper quiet!)
    const noiseMult = (runnerState.lightsOn ? 1.0 : 0.62) * noiseScale;
    const noiseRadius = (runnerState.speed > 26 ? 34 : runnerState.speed > 8 ? 20 : 8) * noiseMult;
    if (!runnerState.inBush && dist < noiseRadius) return true;

    // Hidden deep in bush -> cannot be seen by distant vision cone!
    if (runnerState.inBush) return false;

    // Forward Vision Cone (generous 120m range)
    if (dist > 120) return false;
    const fx = Math.sin(copYaw);
    const fz = Math.cos(copYaw);
    const dot = (dx * fx + dz * fz) / Math.max(0.01, dist);
    if (dot < 0.62) return false;

    return track.hasLineOfSight(copPos.x, copPos.z, runnerState.pos.x, runnerState.pos.z);
  }

  function clearEmp() {
    emp.active = false;
    emp.copId = null;
    emp.targetId = null;
    emp.progress = 0;
    emp.losGrace = 0;
    arcLine.visible = false;
  }

  function updateVisuals(dt, time) {
    if (radarSweepTimer > 0) radarSweepTimer = Math.max(0, radarSweepTimer - dt);

    if (cryoAnimTimer > 0) {
      cryoAnimTimer -= dt;
      const k = 1 - Math.max(0, cryoAnimTimer / 0.55);
      cryoRing.scale.setScalar(1 + k * 24);
      cryoMat.opacity = (1 - k) * 0.85;
      if (cryoAnimTimer <= 0) cryoRing.visible = false;
    }

    if (radarAnimTimer > 0) {
      radarAnimTimer -= dt;
      const k = 1 - Math.max(0, radarAnimTimer / 1.6);
      radarRing.scale.setScalar(1 + k * 230);
      radarMat.opacity = (1 - k) * 0.65;
      if (radarAnimTimer <= 0) radarRing.visible = false;
    }

    for (let i = spikeStrips.length - 1; i >= 0; i--) {
      spikeStrips[i].life -= dt;
      if (spikeStrips[i].life <= 0) {
        scene.remove(spikeStrips[i].mesh);
        spikeStrips.splice(i, 1);
      }
    }
  }

  function resetAll() {
    clearEmp();
    radarSweepTimer = 0;
    heliActive = false;
    pendingRoadblocks.length = 0;
    cryoRing.visible = false;
    radarRing.visible = false;
    for (const s of spikeStrips) scene.remove(s.mesh);
    spikeStrips.length = 0;
  }

  return {
    emp,
    spikeStrips,
    getRadarSweepTimer: () => radarSweepTimer,
    setRadarSweepDuration: (s) => { radarSweepTimer = Math.max(radarSweepTimer, s); },
    getEmpRangeForCop,
    getEmpDurationForCop,
    isHeliActive: () => heliActive,
    setHeliActive: (v) => { heliActive = Boolean(v); },
    onRoadblockRequest,
    requestRoadblock,
    consumeRoadblockRequest,
    dropSpikeStrip,
    triggerCryoVisual,
    triggerRadarVisual,
    updateArcVisual,
    canCopSpotRunner,
    clearEmp,
    updateVisuals,
    resetAll,
  };
}
