import * as THREE from 'three';

/**
 * Physical 4-Wheel Weight-Transfer Arcade-Sim Vehicle Dynamics:
 * - Real engine torque curve + 6-speed gearbox + Reverse (R) & Neutral
 * - Independent surface grip/drag (asphalt, alpine, gravel, grass, stealth bush)
 * - Slow passive nitro regen (4%/s when not boosting) + strong skill rewards (drift, jump, near-miss, smash, pickups!)
 * - Free-roam off-road driving (no invisible road rail walls — collides with actual world obstacles!)
 * - J-turn reverse-to-drift responsiveness, suspension dive/squat/roll, cryo-freeze & spike effects
 */

const GEAR_MAX_SPEEDS = [0, 18, 30, 42, 52, 62, 74]; // m/s (G6 comfortably covers ~240 km/h base+)
const GEAR_TORQUE = [0, 1.50, 1.28, 1.10, 0.96, 0.85, 0.78];

export const SURFACE_PROPS = {
  asphalt: { grip: 1.00, drag: 0.14, bump: 0.0, dustColor: 0xf4f2ed, label: 'ASPHALT' },
  alpine:  { grip: 0.86, drag: 0.15, bump: 0.08, dustColor: 0xeaf2fc, label: 'FROST' },
  gravel:  { grip: 0.76, drag: 0.30, bump: 0.28, dustColor: 0xc9a97c, label: 'GRAVEL' },
  grass:   { grip: 0.68, drag: 0.42, bump: 0.36, dustColor: 0x8f8e64, label: 'OFF-ROAD' },
  bush:    { grip: 0.62, drag: 0.95, bump: 0.22, dustColor: 0x4c6838, label: 'STEALTH' },
};

export function createVehicleState(spawnPos, yaw = 0) {
  return {
    pos: spawnPos.clone(),
    prevPos: spawnPos.clone(),
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    prevYaw: yaw,
    speed: 0,
    forwardVel: 0,
    lateralVel: 0,
    gear: 1,         // -1 = R, 0 = N, 1..6 = forward gears
    rpmNorm: 0.15,   // 0..1 within gear band
    steerAngle: 0,
    wheelSpin: 0,
    reverseHold: 0,  // brief hold at 0 km/h before engaging Reverse
    shiftPause: 0,

    // Vertical / Stunt state
    airborne: false,
    airTime: 0,
    onRamp: false,
    barrelRolling: false,
    barrelAngle: 0,
    slopePitch: 0,
    pitch: 0,
    prevPitch: 0,
    roll: 0,
    prevRoll: 0,
    squash: 0,
    shake: 0,

    // Drift tracking
    driftAmount: 0,
    driftMetersCurrent: 0,
    driftScore: 0,
    driftComboTime: 0,
    skidAccum: 0,

    // Nitro (starts at 35%, slow 4%/s passive regen when not boosting + skill rewards)
    nitro: 0.35,
    nitroTier: 0,        // 0 = off, 1 = yellow, 2 = perfect blue, 3 = shockwave
    nitroWindowTimer: 0,

    // Pursuit & Status Effects
    surface: 'asphalt',
    inBush: false,
    lightsOn: true,
    frozenTimer: 0,      // >0 when encased by Cryo Freezer
    spikeTimer: 0,       // >0 when tires punctured (auto-reinflates!)
    empStutter: 0,       // 0..1 intensity when under 8s EMP tether
    empShieldTimer: 0,   // >0 blocks incoming EMP buildup
    smokeDecoyTimer: 0,  // >0 hides blip briefly after decoy
    ghostTimer: 0,       // >0 invulnerability after Prison breakout
    jailed: false,
    hitStop: 0,

    // Tracking
    t: 0,
    prevT: 0,
    lap: 1,
    totalProgress: 0,
    tdLaneOffset: 0,
  };
}

/**
 * Steps vehicle physics at fixed dt (120Hz recommended).
 * input: {
 *   throttle: 0..1,   // progressive gas pedal or 1.0 key
 *   brake: 0..1,      // progressive brake/reverse pedal or 1.0 key
 *   steer: -1..1,     // +1 left, -1 right (matches existing Three.js yaw convention)
 *   handbrake: bool,  // drift / handbrake kick
 * }
 * stats: { speedScale, accelScale, handleScale, nitroEff, offroadBonus, driftNitroBonus }
 */
export function stepVehiclePhysics(st, input, dt, track, specs = {}, callbacks = {}) {
  // Save previous physics state for buttery-smooth render interpolation!
  st.prevPos.copy(st.pos);
  st.prevYaw = st.yaw;
  st.prevPitch = st.pitch;
  st.prevRoll = st.roll;

  if (st.jailed) {
    st.vx = 0; st.vz = 0; st.vy = 0; st.speed = 0; st.forwardVel = 0;
    st.gear = 0; st.rpmNorm = 0.08;
    return;
  }

  // Countdown status timers
  if (st.frozenTimer > 0) st.frozenTimer = Math.max(0, st.frozenTimer - dt);
  if (st.spikeTimer > 0) st.spikeTimer = Math.max(0, st.spikeTimer - dt);
  if (st.empShieldTimer > 0) st.empShieldTimer = Math.max(0, st.empShieldTimer - dt);
  if (st.smokeDecoyTimer > 0) st.smokeDecoyTimer = Math.max(0, st.smokeDecoyTimer - dt);
  if (st.ghostTimer > 0) st.ghostTimer = Math.max(0, st.ghostTimer - dt);
  if (st.shiftPause > 0) st.shiftPause = Math.max(0, st.shiftPause - dt);

  const frozen = st.frozenTimer > 0;
  const spiked = st.spikeTimer > 0;

  // Query surface under wheels
  const surfaceKey = track.getSurfaceAt ? track.getSurfaceAt(st.pos.x, st.pos.z) : (track.cfg.isAlpine ? 'alpine' : 'asphalt');
  st.surface = surfaceKey;
  st.inBush = surfaceKey === 'bush';
  const surf = SURFACE_PROPS[surfaceKey] || SURFACE_PROPS.asphalt;

  // All-terrain perk softens off-road drag/grip penalty (~38% reduction at 0.40 bonus!)
  const offroadBonus = specs.offroadBonus || 0;
  const isOffroad = surfaceKey === 'grass' || surfaceKey === 'gravel';
  const gripMod = isOffroad ? Math.min(0.96, surf.grip + offroadBonus * 0.42) : surf.grip;
  const dragMod = isOffroad ? surf.drag * Math.max(0.35, 1 - offroadBonus * 0.95) : surf.drag;

  // Nitro consumption + slow passive recharge (4%/s when not boosting!)
  if (st.nitroTier > 0 && !frozen) {
    if (st.nitroTier === 1) st.nitroWindowTimer += dt;
    const drain = (st.nitroTier === 3 ? 0.36 : st.nitroTier === 2 ? 0.23 : 0.20) * (specs.nitroEff || 1.0);
    st.nitro = Math.max(0, st.nitro - drain * dt);
    if (st.nitro <= 0.004) {
      st.nitroTier = 0;
    }
  } else if (frozen) {
    st.nitroTier = 0;
  } else {
    st.nitro = Math.min(1, st.nitro + 0.04 * dt);
  }

  const fwdX = Math.sin(st.yaw);
  const fwdZ = Math.cos(st.yaw);
  const rightX = Math.cos(st.yaw);
  const rightZ = -Math.sin(st.yaw);

  let forwardVel = st.vx * fwdX + st.vz * fwdZ;
  let lateralVel = st.vx * rightX + st.vz * rightZ;

  const throttle = frozen ? 0 : THREE.MathUtils.clamp(input.throttle || 0, 0, 1);
  const brake = frozen ? 1 : THREE.MathUtils.clamp(input.brake || 0, 0, 1);
  const steerIn = frozen ? 0 : THREE.MathUtils.clamp(input.steer || 0, -1, 1);
  const handbrake = !frozen && Boolean(input.handbrake);

  // Automatic 6-speed gearbox with Reverse hysteresis
  const absF = Math.abs(forwardVel);
  if (st.gear === -1) {
    if (throttle > 0.1 && forwardVel > -1.2) {
      st.gear = 1;
      st.reverseHold = 0;
    }
  } else {
    if (brake > 0.15 && forwardVel <= 0.8) {
      st.reverseHold += dt;
      if (st.reverseHold > 0.16) {
        st.gear = -1;
      }
    } else {
      st.reverseHold = 0;
      if (forwardVel > 0.5) {
        let targetG = Math.max(1, st.gear);
        while (targetG < 6 && forwardVel >= GEAR_MAX_SPEEDS[targetG] * 0.90) {
          targetG++;
        }
        while (targetG > 1 && forwardVel < GEAR_MAX_SPEEDS[targetG - 1] * 0.78) {
          targetG--;
        }
        if (targetG !== st.gear) {
          if (targetG > st.gear) {
            st.shiftPause = 0.055; // crisp gear-change dip!
            callbacks.onGearShift?.(st.gear, targetG);
          }
          st.gear = targetG;
        }
      } else if (throttle < 0.05) {
        st.gear = 1;
      }
    }
  }

  // Compute RPM normalized for HUD & engine sound
  if (st.gear === -1) {
    st.rpmNorm = THREE.MathUtils.clamp(absF / 15, 0.14, 0.95);
  } else {
    const low = st.gear === 1 ? 0 : GEAR_MAX_SPEEDS[st.gear - 1] * 0.72;
    const high = GEAR_MAX_SPEEDS[st.gear] * 1.05;
    st.rpmNorm = THREE.MathUtils.clamp((forwardVel - low) / Math.max(8, high - low), 0.12, 1.0);
  }

  // Speed caps (affected by spikes, EMP tether stutter, off-road, nitro)
  const spikeCap = spiked ? 0.65 : 1.0;
  const empCap = 1.0 - (st.empStutter > 0.45 ? 0.13 * st.empStutter : 0);
  const bushCap = st.inBush ? 0.46 : 1.0;
  const nitroBoostSpeed =
    st.nitroTier === 3 ? 31 :
    st.nitroTier === 2 ? 21 :
    st.nitroTier === 1 ? 11 : 0;

  const maxSpeed = (70 + nitroBoostSpeed) * (specs.speedScale || 1.0) * spikeCap * empCap * bushCap;
  const maxReverse = 16.5 * (specs.speedScale || 1.0); // ~59 km/h reverse!

  // Engine drive & braking forces
  if (!frozen) {
    if (st.nitroTier > 0) {
      const nAccel = (st.nitroTier === 3 ? 72 : st.nitroTier === 2 ? 54 : 42) * (specs.accelScale || 1.0);
      forwardVel += nAccel * dt;
    } else if (st.gear === -1 && brake > 0.05) {
      forwardVel -= 26 * brake * (specs.accelScale || 1.0) * dt;
    } else if (throttle > 0.05 && st.shiftPause <= 0) {
      const torque = GEAR_TORQUE[Math.max(1, st.gear)] || 0.8;
      // Smooth low-RPM torque hump peaking mid-band
      const rpmCurve = 0.78 + Math.sin(st.rpmNorm * Math.PI * 0.85) * 0.28;
      const drive = 36 * torque * rpmCurve * throttle * (specs.accelScale || 1.0) * (spiked ? 0.68 : 1.0);
      if (forwardVel < 0) {
        forwardVel += 52 * throttle * dt; // strong stop from reverse
      } else {
        forwardVel += drive * dt;
      }
    }

    // Dedicated progressive Braking (weight shifts forward -> crisp corner entry!)
    if (brake > 0.05 && st.gear !== -1) {
      const brakeDecel = (spiked ? 36 : 56) * brake * dt;
      if (forwardVel > 0) forwardVel = Math.max(0, forwardVel - brakeDecel);
    }

    // Handbrake drag kick
    if (handbrake && forwardVel > 6) {
      forwardVel -= 10.5 * dt;
    }
  } else {
    // Ice freeze skids police car swiftly to a stop!
    forwardVel *= Math.exp(-3.4 * dt);
    lateralVel *= Math.exp(-1.9 * dt);
  }

  // Natural aero drag + rolling surface drag + engine braking off-throttle
  const engineBrake = throttle < 0.05 && st.nitroTier === 0 ? 0.65 : 0.0;
  const totalDrag = dragMod + engineBrake + (forwardVel * forwardVel) * 0.000030;
  forwardVel *= Math.exp(-totalDrag * dt);
  forwardVel = THREE.MathUtils.clamp(forwardVel, -maxReverse, maxSpeed);

  // Speed-sensitive analog steering & crisp J-turn authority
  const speedNorm = THREE.MathUtils.clamp(Math.abs(forwardVel) / 8.5, 0, 1);
  const highSpeedDamp = 1 / (1 + Math.abs(forwardVel) * 0.0115);
  const targetSteer = steerIn * 0.62 * highSpeedDamp;
  st.steerAngle = THREE.MathUtils.lerp(st.steerAngle, targetSteer, Math.min(1, dt * 15));

  const reverseSign = forwardVel >= -0.25 ? 1 : -1;
  const driftTurnBoost = handbrake ? 1.62 : (brake > 0.25 && forwardVel > 10 ? 1.24 : 1.0);
  const jTurnBonus = (st.gear === -1 && Math.abs(steerIn) > 0.4) ? 1.28 : 1.0;
  const turnRate = 2.68 * (specs.handleScale || 1.0) * speedNorm * highSpeedDamp * driftTurnBoost * jTurnBonus * reverseSign;
  st.yaw += steerIn * turnRate * dt;

  // Tire lateral grip (trail-braking loosens rear slightly; handbrake initiates big Asphalt drift!)
  const slipLoose = handbrake ? 1.85 : (brake > 0.35 && Math.abs(steerIn) > 0.3 && forwardVel > 14 ? 4.4 : (spiked ? 3.2 : 9.6));
  const latGrip = slipLoose * gripMod;
  lateralVel *= Math.exp(-latGrip * dt);

  // Recombine velocity vectors in updated chassis frame
  const nFwdX = Math.sin(st.yaw);
  const nFwdZ = Math.cos(st.yaw);
  const nRightX = Math.cos(st.yaw);
  const nRightZ = -Math.sin(st.yaw);
  st.vx = nFwdX * forwardVel + nRightX * lateralVel;
  st.vz = nFwdZ * forwardVel + nRightZ * lateralVel;

  st.pos.x += st.vx * dt;
  st.pos.z += st.vz * dt;
  st.forwardVel = forwardVel;
  st.lateralVel = lateralVel;
  st.speed = Math.hypot(st.vx, st.vz);

  // Hard world boundary containment (outer rim mountains of the 1.8km basin!)
  const mapLim = track.worldHalfSize ? track.worldHalfSize - 42 : 840;
  if (Math.abs(st.pos.x) > mapLim) {
    st.pos.x = Math.sign(st.pos.x) * mapLim;
    st.vx *= -0.35;
  }
  if (Math.abs(st.pos.z) > mapLim) {
    st.pos.z = Math.sign(st.pos.z) * mapLim;
    st.vz *= -0.35;
  }

  // Terrain / Road surface elevation query (seamless bridge between elevated road & free-roam hills!)
  const groundInfo = track.getDriveSurface(st.pos.x, st.pos.z, st.yaw);
  const groundY = groundInfo.y + 0.10;
  const slopePitchTarget = -groundInfo.slopePitch;
  st.slopePitch = THREE.MathUtils.lerp(st.slopePitch, slopePitchTarget, Math.min(1, dt * 11));

  // Smooth gentle buoyancy & redirect back toward nearest road point (never a brick-wall brake!)
  if (!track.cfg.isAlpine && groundInfo.y < track.cfg.seaY - 0.8) {
    const rq = track.queryRoad(st.pos.x, st.pos.z);
    const toRoadX = rq.sample.point.x - st.pos.x;
    const toRoadZ = rq.sample.point.z - st.pos.z;
    const len = Math.max(0.01, Math.hypot(toRoadX, toRoadZ));
    const nx = toRoadX / len;
    const nz = toRoadZ / len;
    const depth = Math.min(4.0, (track.cfg.seaY - 0.8) - groundInfo.y);
    const pushSpeed = 3.2 + depth * 2.1;
    st.pos.x += nx * pushSpeed * dt;
    st.pos.z += nz * pushSpeed * dt;
    st.vx += nx * (5.5 + depth * 3.0) * dt;
    st.vz += nz * (5.5 + depth * 3.0) * dt;
    const damp = Math.exp(-(0.85 + depth * 0.35) * dt);
    st.vx *= damp;
    st.vz *= damp;
  }

  // --- Real Solid Oriented Ramp Incline & Launch Physics ---
  let activeRampHeight = -Infinity;
  let rampSlopePitch = 0;
  st.onRamp = false;

  if (track.ramps) {
    for (const ramp of track.ramps) {
      const rHalfW = ramp.halfWidth || 2.85;
      const rHalfL = ramp.halfLength || 4.8;
      const rHeight = ramp.height || 2.35;
      const dx = st.pos.x - ramp.pos.x;
      const dz = st.pos.z - ramp.pos.z;
      const sy = Math.sin(ramp.yaw);
      const cy = Math.cos(ramp.yaw);
      // Local coordinates aligned with ramp heading (+localZ = uphill toward launch lip!)
      const localZ = dx * sy + dz * cy;
      const localX = dx * cy - dz * sy;

      if (Math.abs(localX) <= rHalfW + 0.15 && Math.abs(localZ) <= rHalfL + 0.15) {
        const u = THREE.MathUtils.clamp((localZ + rHalfL) / (rHalfL * 2), 0, 1);
        const surfY = ramp.pos.y + u * rHeight;

        // If approaching from side/back below ramp top, smoothly deflect instead of snapping off invisible air
        if (!st.airborne && st.pos.y < surfY - 0.85) {
          const hitBack = localZ > rHalfL * 0.65;
          const nx = hitBack ? sy : (Math.sign(localX || 1) * cy);
          const nz = hitBack ? cy : (-Math.sign(localX || 1) * sy);
          const push = 0.22;
          st.pos.x += nx * push;
          st.pos.z += nz * push;
          const vDot = st.vx * nx + st.vz * nz;
          if (vDot < 0) {
            const restitution = hitBack ? 1.12 : 1.04;
            st.vx -= nx * vDot * restitution;
            st.vz -= nz * vDot * restitution;
            const damp = hitBack ? 0.86 : 0.94;
            st.vx *= damp;
            st.vz *= damp;
            st.shake = Math.max(st.shake, Math.min(0.24, Math.abs(vDot) * 0.012));
            callbacks.onWallHit?.(Math.abs(vDot));
          }
        } else if (st.pos.y <= surfY + 1.1) {
          activeRampHeight = Math.max(activeRampHeight, surfY);
          st.onRamp = true;
          rampSlopePitch = Math.atan2(rHeight, rHalfL * 2);

          // Launch cleanly off the lip when speed is sufficient!
          if (u >= 0.86 && st.speed > 12 && !st.airborne) {
            const rampSlope = Math.sin(rampSlopePitch);
            st.airborne = true;
            st.vy = Math.max(6.5, st.speed * rampSlope * 1.55);
            st.airTime = 0;
            if (ramp.isBarrel) {
              st.barrelRolling = true;
              st.barrelAngle = 0;
            }
            callbacks.onJump?.(ramp.isBarrel);
          }
        }
      }
    }
  }

  const effectiveFloorY = Math.max(groundY, activeRampHeight);
  if (st.onRamp) {
    st.slopePitch = THREE.MathUtils.lerp(st.slopePitch, -rampSlopePitch, Math.min(1, dt * 16));
  }

  // Vertical Airtime, Jumps & Barrel Rolls
  if (st.airborne) {
    st.vy -= 26.0 * dt;
    st.pos.y += st.vy * dt;
    st.airTime += dt;
    if (st.barrelRolling) {
      st.barrelAngle = Math.min(Math.PI * 2, st.barrelAngle + dt * 6.6);
    }
    if (st.vy <= 0 && st.pos.y <= effectiveFloorY) {
      const impact = Math.abs(st.vy);
      st.pos.y = effectiveFloorY;
      st.vy = 0;
      st.airborne = false;
      st.squash = -Math.min(0.18, impact * 0.010);
      st.shake = Math.max(st.shake, Math.min(0.24, impact * 0.012));
      callbacks.onLand?.(st.airTime, st.barrelRolling);
      st.barrelRolling = false;
      st.barrelAngle = 0;
      st.airTime = 0;
    }
  } else {
    st.pos.y = effectiveFloorY;
  }

  // Physical Obstacle Collisions via Spatial Hash Grid (ALWAYS active, even airborne against tall walls/buildings!)
  if (track.resolveCollisions) {
    const hit = track.resolveCollisions(st.pos, 1.95);
    if (hit.collided) {
      const vDotN = st.vx * hit.nx + st.vz * hit.nz;
      if (vDotN < 0) {
        const impact = Math.abs(vDotN);
        st.vx -= hit.nx * vDotN * 1.32;
        st.vz -= hit.nz * vDotN * 1.32;
        st.vx *= 0.84;
        st.vz *= 0.84;
        if (impact > 4.5) {
          st.shake = Math.max(st.shake, Math.min(0.32, impact * 0.018));
          callbacks.onWallHit?.(impact);
        }
      }
    }
  }

  // Dynamic Suspension Pitch & Roll (ZERO random road white-noise shaking!)
  const drivePitch = st.airborne
    ? THREE.MathUtils.clamp(-st.vy * 0.022, -0.26, 0.24)
    : (throttle > 0.2 ? -0.045 * throttle : 0) +
      (brake > 0.2 && forwardVel > 2 ? 0.068 * brake : 0) +
      (st.nitroTier > 0 ? -0.032 : 0) +
      (st.gear === -1 && brake > 0.2 ? 0.035 : 0);

  const targetRoll = THREE.MathUtils.clamp(
    -lateralVel * 0.009 + steerIn * speedNorm * 0.042,
    -0.11,
    0.11
  );
  st.pitch = THREE.MathUtils.lerp(st.pitch, st.slopePitch + drivePitch, Math.min(1, dt * 11));
  st.roll = THREE.MathUtils.lerp(st.roll, targetRoll, Math.min(1, dt * 11));
  st.squash = THREE.MathUtils.lerp(st.squash, 0, Math.min(1, dt * 12));

  // Drift amount & earned Nitro reward!
  st.driftAmount = !st.airborne && st.speed > 9 && !st.inBush
    ? THREE.MathUtils.clamp((Math.abs(lateralVel) - 3.2) / 11.5, 0, 1)
    : 0;

  if (st.driftAmount > 0.12) {
    const dm = st.speed * dt * 0.90;
    st.driftMetersCurrent += dm;
    st.driftScore += Math.round(st.driftAmount * st.speed * dt * 22);
    st.driftComboTime = 1.05;
    const bonusMult = 1.0 + (specs.driftNitroBonus || 0);
    st.nitro = Math.min(1, st.nitro + st.driftAmount * dt * 0.30 * bonusMult);
    callbacks.onDrift?.(dm, st.driftAmount, surf.dustColor);
  } else if (st.driftComboTime > 0) {
    st.driftComboTime -= dt;
    if (st.driftComboTime <= 0) {
      st.driftScore = 0;
      st.driftMetersCurrent = 0;
    }
  }

  // Wheel rotation
  st.wheelSpin += forwardVel * dt * 2.65;
}

/**
 * Adds near-miss nitro reward cleanly clamped to [0, 1].
 */
export function addNearMissNitro(st, amount = 0.14) {
  if (!st || st.jailed) return 0;
  st.nitro = Math.min(1, (st.nitro || 0) + amount);
  return st.nitro;
}

function getVehicleBody(obj, fallbackType, options) {
  if (!obj) return null;
  const pos = obj.pos || obj.worldPos;
  if (!pos || typeof pos.x !== 'number' || typeof pos.z !== 'number') return null;

  const type =
    fallbackType === 'player'
      ? 'player'
      : fallbackType === 'traffic'
        ? 'traffic'
        : obj.role === 'police'
          ? 'police'
          : 'runner';

  const yaw = typeof obj.yaw === 'number' ? obj.yaw : 0;
  let vx = 0;
  let vz = 0;
  if (obj.vel && typeof obj.vel.x === 'number' && typeof obj.vel.z === 'number') {
    vx = obj.vel.x;
    vz = obj.vel.z;
  } else if (typeof obj.vx === 'number' && typeof obj.vz === 'number') {
    vx = obj.vx;
    vz = obj.vz;
  } else if (typeof obj.speed === 'number') {
    vx = Math.sin(yaw) * obj.speed;
    vz = Math.cos(yaw) * obj.speed;
  }

  const radius =
    type === 'player'
      ? (options.playerRadius ?? 2.05)
      : type === 'traffic'
        ? (options.trafficRadius ?? 1.95)
        : (options.aiRadius ?? 2.05);

  const mass =
    type === 'player'
      ? (options.playerMass ?? 1.35)
      : type === 'police'
        ? (options.policeMass ?? 1.45)
        : type === 'runner'
          ? (options.runnerMass ?? 1.25)
          : (options.trafficMass ?? 0.90);

  return { obj, type, pos, vx, vz, yaw, radius, mass, dirty: false };
}

function writeBackBody(body) {
  if (!body.dirty) return;
  const { obj, vx, vz } = body;
  if (obj.vel && typeof obj.vel.x === 'number' && typeof obj.vel.z === 'number') {
    obj.vel.x = vx;
    obj.vel.z = vz;
  }
  if (typeof obj.vx === 'number') obj.vx = vx;
  if (typeof obj.vz === 'number') obj.vz = vz;
  if (body.type !== 'traffic' && typeof obj.speed === 'number') {
    obj.speed = Math.hypot(vx, vz);
    if (body.type === 'player') {
      const fx = Math.sin(obj.yaw || 0);
      const fz = Math.cos(obj.yaw || 0);
      const rx = fz;
      const rz = -fx;
      obj.forwardVel = vx * fx + vz * fz;
      obj.lateralVel = vx * rx + vz * rz;
    }
  }
}

/**
 * Pure, fast vehicle-to-vehicle collision solver (zero external allocations).
 * Handles Player↔AI, Player↔Traffic, AI↔AI, and AI↔Traffic pairs.
 * Gracefully reads `pos` or `worldPos`, and `vel` / `vx,vz` / `speed`+`yaw`.
 *
 * Returns array of collision events:
 *   { aType, bType, a, b, impactSpeed, nx, ny, nz, pos: { x, y, z }, isTakedown }
 */
export function resolveVehicleCollisions(playerState, aiUnits = [], trafficUnits = [], options = {}) {
  const events = [];
  const bodies = [];

  const playerBody = getVehicleBody(playerState, 'player', options);
  if (playerBody && !playerState.jailed) bodies.push(playerBody);

  const aiStart = bodies.length;
  if (Array.isArray(aiUnits)) {
    for (let i = 0; i < aiUnits.length; i++) {
      const b = getVehicleBody(aiUnits[i], 'ai', options);
      if (b) bodies.push(b);
    }
  }
  const aiEnd = bodies.length;

  const trafficStart = bodies.length;
  if (Array.isArray(trafficUnits)) {
    for (let i = 0; i < trafficUnits.length; i++) {
      const b = getVehicleBody(trafficUnits[i], 'traffic', options);
      if (b) bodies.push(b);
    }
  }
  const trafficEnd = bodies.length;

  const restitution = options.restitution ?? 0.30;
  const maxDist = options.maxCombinedRadius ?? 4.2;
  const maxDistSq = maxDist * maxDist;

  function resolvePair(a, b) {
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > maxDistSq) return;

    const combinedR = a.radius + b.radius;
    if (distSq >= combinedR * combinedR) return;

    const dist = Math.sqrt(distSq);
    const nx = dist > 1e-4 ? dx / dist : 1;
    const nz = dist > 1e-4 ? dz / dist : 0;
    const overlap = combinedR - dist;

    const invMassA = 1 / a.mass;
    const invMassB = 1 / b.mass;
    const invSum = invMassA + invMassB;

    // Weighted positional separation (heavier cars push lighter traffic more!)
    const sepA = overlap * (invMassA / invSum);
    const sepB = overlap * (invMassB / invSum);
    a.pos.x -= nx * sepA;
    a.pos.z -= nz * sepA;
    b.pos.x += nx * sepB;
    b.pos.z += nz * sepB;

    // Relative velocity along collision normal (A -> B)
    const rvx = b.vx - a.vx;
    const rvz = b.vz - a.vz;
    const velAlongNormal = rvx * nx + rvz * nz;
    const impactSpeed = velAlongNormal < 0 ? -velAlongNormal : 0;

    if (velAlongNormal < 0) {
      const j = (-(1 + restitution) * velAlongNormal) / invSum;
      const impX = j * nx;
      const impZ = j * nz;
      a.vx -= impX * invMassA;
      a.vz -= impZ * invMassA;
      b.vx += impX * invMassB;
      b.vz += impZ * invMassB;
      a.dirty = true;
      b.dirty = true;

      if (a.type === 'player' && impactSpeed > 3.5) {
        a.obj.shake = Math.max(a.obj.shake || 0, Math.min(0.32, impactSpeed * 0.015));
      } else if (b.type === 'player' && impactSpeed > 3.5) {
        b.obj.shake = Math.max(b.obj.shake || 0, Math.min(0.32, impactSpeed * 0.015));
      }
    }

    const playerInvolved = a.type === 'player' || b.type === 'player';
    const otherType = a.type === 'player' ? b.type : a.type;
    const playerNitroTier = playerState ? (playerState.nitroTier || 0) : 0;
    const isTakedown =
      playerInvolved &&
      (otherType === 'police' || otherType === 'runner') &&
      (impactSpeed > 18 || playerNitroTier >= 2);

    events.push({
      aType: a.type,
      bType: b.type,
      a: a.obj,
      b: b.obj,
      impactSpeed,
      nx,
      ny: 0,
      nz,
      pos: {
        x: (a.pos.x + b.pos.x) * 0.5,
        y: ((a.pos.y || 0) + (b.pos.y || 0)) * 0.5,
        z: (a.pos.z + b.pos.z) * 0.5,
      },
      isTakedown,
    });
  }

  // Player ↔ AI & Player ↔ Traffic
  if (playerBody && !playerState.jailed) {
    for (let i = aiStart; i < trafficEnd; i++) {
      resolvePair(playerBody, bodies[i]);
    }
  }

  // AI ↔ AI & AI ↔ Traffic
  for (let i = aiStart; i < aiEnd; i++) {
    for (let j = i + 1; j < trafficEnd; j++) {
      resolvePair(bodies[i], bodies[j]);
    }
  }

  for (let i = 0; i < bodies.length; i++) {
    writeBackBody(bodies[i]);
  }

  return events;
}
