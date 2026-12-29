import * as THREE from 'three';
import { buildPlayableCar } from './vehicleBuilder.js';
import { HALF_ROAD } from '../world/trackData.js';

/**
 * Smart Competitive Racing AI + Dynamic Civilian Traffic:
 * - Lookahead curvature braking with glowing orange BrakeRotor discs
 * - Apex racing line hugging inside bends & opening on exits
 * - Active multi-lane obstacle avoidance (dodges civilian traffic, slower rivals & player — NO ghosting!)
 * - AI Nitro bursts on straights & corner exits with visible exhaust flames
 * - Distinct driver personalities so the pack weaves and battles realistically
 */
export function buildTrafficAndAI(track, models) {
  const { curve, length } = track;
  const group = new THREE.Group();

  const rivalSpecs = [
    { name: 'R. MORETTI', key: 'car_hyper_v12', paint: 0xc91e17, lane: -4.2, baseSpeed: 60, t: 0.008, style: 'sprinter', aggro: 0.9 },
    { name: 'L. VANCE',   key: 'car_gt_coupe',  paint: 0x0f47b8, lane:  4.2, baseSpeed: 58, t: 0.011, style: 'apex',     aggro: 0.7 },
    { name: 'K. REISS',   key: 'car_muscle_rs', paint: 0xd9a038, lane: -1.6, baseSpeed: 56, t: 0.014, style: 'blocker',  aggro: 0.85 },
    { name: 'D. COSTA',   key: 'car_hyper_v12', paint: 0x1a1e24, lane:  2.2, baseSpeed: 54, t: 0.017, style: 'late',     aggro: 0.75 },
    { name: 'E. LAURENT', key: 'car_gt_coupe',  paint: 0xe6e8eb, lane: -5.4, baseSpeed: 52, t: 0.020, style: 'smooth',   aggro: 0.55 },
  ];

  const rivals = rivalSpecs.map((sp) => {
    const car = buildPlayableCar(models[sp.key] || models.car_gt_coupe, {
      paintColor: sp.paint,
      caliperColor: 0xff6a00,
      isPlayer: false,
    });
    group.add(car.root);
    return {
      ...sp,
      car,
      speed: sp.baseSpeed,
      currentLane: sp.lane,
      targetLane: sp.lane,
      lateralVel: 0,
      lap: 1,
      progress: sp.t,
      prevT: sp.t,
      wheelAngle: 0,
      nitro: 0.65,
      nitroActive: false,
      nitroCooldown: 1.5 + Math.random() * 2.5,
      braking: false,
      steerVisual: 0,
      worldPos: new THREE.Vector3(),
      yaw: 0,
      knockCooldown: 0,
    };
  });

  // 12 Sculpted Blender Civilian Traffic Sedans
  const traffic = [];
  const sedanColors = [0xd4d7dc, 0x262c34, 0x6b727a, 0x1e3f5c, 0x662426, 0x2a4536, 0xbab4a8];
  for (let i = 0; i < 12; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const laneOffset = dir * 7.8;
    const cg = models.traffic_sedan
      ? models.traffic_sedan.clone(true)
      : new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 4.2), new THREE.MeshStandardMaterial({ color: 0x888888 }));
    if (models.traffic_sedan) {
      cg.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = false; // huge FPS saver on mobile!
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
      t: ((i + 0.5) / 12) % 1,
      dir,
      laneOffset,
      speed: (14 + (i % 4) * 3.0) / length,
      worldPos: new THREE.Vector3(),
      nearMissCooldown: 0,
    });
  }

  function resetRivals() {
    rivals.forEach((r, idx) => {
      r.t = 0.006 + idx * 0.005;
      r.prevT = r.t;
      r.lap = 1;
      r.progress = r.t;
      r.speed = 0;
      r.currentLane = r.lane;
      r.targetLane = r.lane;
      r.lateralVel = 0;
      r.nitro = 0.65;
      r.nitroActive = false;
      r.nitroCooldown = 1.5 + idx * 0.6;
      r.knockCooldown = 0;
      r.car.setNitro(0, 0);
      r.car.setBraking(false, 0.1);
    });
  }

  // Wrap-aware forward spline delta in [-0.5, 0.5]
  function forwardDeltaT(fromT, toT) {
    let d = toT - fromT;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    return d;
  }

  const tmpP = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpLookTan = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const laneCandidates = [-7.8, -4.6, -1.8, 1.8, 4.6, 7.8];
  const MAX_LANE = HALF_ROAD - 2.4;

  function update(dt, raceActive, countdownActive, playerTotalProgress, time, playerInfo = null) {
    // 1. Update civilian traffic first so AI can read their exact new positions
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

    // 2. Update smart competitive AI rivals
    for (const r of rivals) {
      if (r.knockCooldown > 0) r.knockCooldown -= dt;

      // Curvature lookahead (near + far) for authentic corner speed & apex line
      curve.getTangentAt(r.t, tmpTan).normalize();
      curve.getTangentAt((r.t + 0.022) % 1, tmpLookTan).normalize();
      const nearCurve = 1 - Math.max(-1, tmpTan.dot(tmpLookTan));
      const crossY = tmpTan.x * tmpLookTan.z - tmpTan.z * tmpLookTan.x;
      const apexSign = Math.sign(crossY); // +1 left bend, -1 right bend

      curve.getTangentAt((r.t + 0.048) % 1, tmpLookTan).normalize();
      const farCurve = 1 - Math.max(-1, tmpTan.dot(tmpLookTan));
      const cornerSeverity = Math.max(nearCurve, farCurve * 0.65);

      if (raceActive && !countdownActive) {
        // Compute cleanest lane avoiding traffic sedans & other rivals ahead
        let bestLane = r.lane;
        if (cornerSeverity > 0.015 && (r.style === 'apex' || r.style === 'smooth')) {
          bestLane = THREE.MathUtils.clamp(apexSign * 5.2, -MAX_LANE, MAX_LANE);
        }

        let bestScore = -Infinity;
        for (const cand of laneCandidates) {
          let score = -Math.abs(cand - bestLane) * 0.45;
          // Prefer staying close to current lane to prevent jittery weaving
          score -= Math.abs(cand - r.currentLane) * 0.18;

          // Penalize lanes blocked by civilian traffic ahead
          for (const tc of traffic) {
            const dtAhead = forwardDeltaT(r.t, tc.t);
            const distM = dtAhead * length;
            if (distM > -5 && distM < 52) {
              const lateralGap = Math.abs(cand - tc.laneOffset);
              if (lateralGap < 3.6) {
                score -= (55 - distM) * (4.0 - lateralGap) * 1.35;
              }
            }
          }

          // Penalize lanes occupied by other AI rivals (prevents clumping & ghosting!)
          for (const other of rivals) {
            if (other === r) continue;
            const dtAhead = forwardDeltaT(r.t, other.t);
            const distM = dtAhead * length;
            if (distM > -6 && distM < 26) {
              const lateralGap = Math.abs(cand - other.currentLane);
              if (lateralGap < 3.3) {
                score -= (30 - Math.abs(distM)) * (3.6 - lateralGap) * 1.1;
              }
            }
          }

          // Blocker personality lightly defends against approaching player
          if (r.style === 'blocker' && playerInfo) {
            const dtBehind = forwardDeltaT(playerInfo.t, r.t);
            const distM = dtBehind * length;
            if (distM > 4 && distM < 28) {
              score -= Math.abs(cand - playerInfo.lane) * 0.42;
            }
          }

          if (score > bestScore) {
            bestScore = score;
            r.targetLane = cand;
          }
        }

        // Smooth physical lateral steering toward targetLane
        const laneErr = r.targetLane - r.currentLane;
        const desiredLatVel = THREE.MathUtils.clamp(laneErr * 3.8, -8.5, 8.5);
        r.lateralVel = THREE.MathUtils.lerp(r.lateralVel, desiredLatVel, Math.min(1, dt * 6.5));
        r.currentLane = THREE.MathUtils.clamp(r.currentLane + r.lateralVel * dt, -MAX_LANE, MAX_LANE);

        // Nitro decision: fire on open straights or when catching up!
        const myTotal = (r.lap - 1) + r.t;
        const gap = playerTotalProgress - myTotal; // >0 means player is ahead
        if (r.nitroCooldown > 0) r.nitroCooldown -= dt;

        if (!r.nitroActive && r.nitro > 0.42 && r.nitroCooldown <= 0 && cornerSeverity < 0.012 && (gap > -0.02 || r.style === 'sprinter')) {
          r.nitroActive = true;
        }
        if (r.nitroActive) {
          r.nitro = Math.max(0, r.nitro - dt * 0.28);
          if (r.nitro <= 0.04 || cornerSeverity > 0.028) {
            r.nitroActive = false;
            r.nitroCooldown = 2.8 + Math.random() * 2.4;
          }
        } else {
          r.nitro = Math.min(1, r.nitro + dt * 0.08);
        }

        // Target speed with corner braking, rubber-banding, and Nitro boost!
        const brakeSensitivity = r.style === 'late' ? 76 : 98;
        const targetCornerSpeed = Math.max(28, r.baseSpeed - cornerSeverity * brakeSensitivity);
        const rb = THREE.MathUtils.clamp(gap * 55, -8, 13);
        const nitroBonus = r.nitroActive ? 17 : 0;

        // Slow down briefly if boxed right behind a sedan or rival
        let trafficSlow = 0;
        for (const tc of traffic) {
          const distM = forwardDeltaT(r.t, tc.t) * length;
          if (distM > 2 && distM < 16 && Math.abs(r.currentLane - tc.laneOffset) < 2.8) {
            trafficSlow = Math.max(trafficSlow, 16);
          }
        }

        const desired = Math.max(20, targetCornerSpeed + rb + nitroBonus - trafficSlow);
        const accelRate = desired > r.speed ? (r.nitroActive ? 3.2 : 2.1) : 3.4;
        r.speed = THREE.MathUtils.lerp(r.speed, desired, Math.min(1, dt * accelRate));
        r.braking = desired < r.speed - 3.0 && !r.nitroActive;

        r.prevT = r.t;
        r.t = (r.t + (r.speed * dt) / length) % 1;
        if (r.t < r.prevT - 0.55) r.lap += 1;
        r.progress = (r.lap - 1) + r.t;
      } else if (!raceActive) {
        r.speed = THREE.MathUtils.lerp(r.speed, 32, dt * 1.4);
        r.t = (r.t + (r.speed * dt) / length) % 1;
        r.braking = false;
        r.nitroActive = false;
      } else {
        r.speed = 0;
        r.braking = true;
        r.nitroActive = false;
      }

      curve.getPointAt(r.t, tmpP);
      curve.getTangentAt(r.t, tmpTan).normalize();
      tmpRight.set(-tmpTan.z, 0, tmpTan.x).normalize();

      r.worldPos.set(tmpP.x + tmpRight.x * r.currentLane, tmpP.y + 0.1, tmpP.z + tmpRight.z * r.currentLane);
      // Slight natural yaw angle matching lateral overtaking motion!
      const yawOffset = Math.atan2(r.lateralVel, Math.max(12, r.speed)) * 0.65;
      r.yaw = Math.atan2(tmpTan.x, tmpTan.z) - yawOffset;

      r.car.root.position.copy(r.worldPos);
      r.car.root.rotation.y = r.yaw;
      r.car.setBraking(r.braking, dt);
      r.car.setNitro(r.nitroActive ? (r.style === 'sprinter' ? 2 : 1) : 0, time);
      r.steerVisual = THREE.MathUtils.lerp(r.steerVisual, -yawOffset * 1.4, Math.min(1, dt * 10));
      r.wheelAngle += r.speed * dt * 2.5;
      r.car.spinWheels(r.wheelAngle, r.steerVisual);
    }
  }

  return { group, rivals, traffic, resetRivals, update };
}
