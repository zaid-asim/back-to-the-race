import * as THREE from 'three';

function makeContactShadowTex() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 128, 10, 64, 128, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.82)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.44)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.scale(1, 2);
  ctx.beginPath(); ctx.arc(64, 64, 56, 0, Math.PI * 2); ctx.fill();
  return new THREE.CanvasTexture(c);
}

const sharedShadowTex = makeContactShadowTex();

/**
 * Builds a drivable Asphalt 9 / Pursuit-grade supercar OR Police Interceptor:
 * - Animated native Wheel_FL/FR/RL/RR nodes (spin + steer)
 * - Heated BrakeRotor glow discs
 * - Toggleable Headlights (for stealth bush hiding!)
 * - Flashing Police LightBar_R / LightBar_B + ground emergency strobe bounce
 * - Crystalline Ice Freeze overlay shell + Ghost breakout fade + EMP shock glow
 */
export function buildPlayableCar(modelScene, {
  paintColor = 0x0f47b8,
  caliperColor = 0xe1251b,
  isPlayer = false,
  isPolice = false,
  iceTextures = null,
} = {}) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const paintMats = [];
  const tailMats = [];
  const headMats = [];
  const rotorMats = [];
  const wheels = [];
  const lightBarR = [];
  const lightBarB = [];
  const ghostMats = [];

  if (modelScene) {
    const clone = modelScene.clone(true);
    clone.traverse((child) => {
      if (child.name && /^Wheel_(FL|FR|RL|RR)$/.test(child.name)) {
        wheels.push({
          node: child,
          front: child.name.includes('F'),
          baseRotY: child.rotation.y,
        });
      }
      if (!child.isMesh) return;
      const mat = child.material;
      const mn = (mat.name || '').toLowerCase();
      const cn = (child.name || '').toLowerCase();

      if (mn.includes('lightbar_r') || cn.includes('lightbar_r')) {
        const rm = new THREE.MeshStandardMaterial({
          color: 0xff1122,
          emissive: 0xff1122,
          emissiveIntensity: 0.4,
          roughness: 0.15,
        });
        child.material = rm;
        lightBarR.push(rm);
      } else if (mn.includes('lightbar_b') || cn.includes('lightbar_b')) {
        const bm = new THREE.MeshStandardMaterial({
          color: 0x0066ff,
          emissive: 0x0077ff,
          emissiveIntensity: 0.4,
          roughness: 0.15,
        });
        child.material = bm;
        lightBarB.push(bm);
      } else if (mn.includes('carbodywhite')) {
        const wm = new THREE.MeshPhysicalMaterial({
          color: 0xf0f2f5,
          metalness: 0.35,
          roughness: 0.16,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
        });
        child.material = wm;
        ghostMats.push(wm);
      } else if (mn.includes('carbody')) {
        const pm = new THREE.MeshPhysicalMaterial({
          color: isPolice ? 0x12151a : paintColor,
          metalness: isPolice ? 0.55 : 0.72,
          roughness: isPolice ? 0.22 : 0.14,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 1.0,
          envMapIntensity: 1.55,
        });
        child.material = pm;
        paintMats.push(pm);
        ghostMats.push(pm);
      } else if (mn.includes('canopyglass')) {
        const gm = new THREE.MeshPhysicalMaterial({
          color: 0x0c141d,
          metalness: 0.9,
          roughness: 0.03,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.76,
          envMapIntensity: 1.85,
        });
        child.material = gm;
      } else if (mn.includes('carbonfiber')) {
        const cm = mat.clone();
        cm.metalness = 0.25;
        cm.roughness = 0.28;
        cm.envMapIntensity = 1.25;
        child.material = cm;
      } else if (mn.includes('caliper')) {
        const cal = mat.clone();
        cal.color.setHex(caliperColor);
        child.material = cal;
      } else if (mn.includes('brakerotor')) {
        const rm = mat.clone();
        rm.emissive = new THREE.Color(0xff5500);
        rm.emissiveIntensity = 0.0;
        child.material = rm;
        rotorMats.push(rm);
      } else if (mn.includes('taillight')) {
        const tm = mat.clone();
        tm.emissiveIntensity = 1.8;
        child.material = tm;
        tailMats.push(tm);
      } else if (mn.includes('headlight')) {
        const hm = mat.clone();
        hm.emissive = new THREE.Color(0xfff6e0);
        hm.emissiveIntensity = 2.0;
        child.material = hm;
        headMats.push(hm);
      } else {
        child.material = mat.clone();
      }
      child.castShadow = isPlayer || isPolice;
      child.receiveShadow = true;
    });
    bodyPivot.add(clone);
  }

  // Fallback Police Lightbar if generic chassis is used before GLB loads
  let sirenBounce = null;
  if (isPolice) {
    if (lightBarR.length === 0) {
      const rMat = new THREE.MeshBasicMaterial({ color: 0xff1122 });
      const bMat = new THREE.MeshBasicMaterial({ color: 0x0077ff });
      const barBase = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.09, 0.26),
        new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.4, metalness: 0.7 })
      );
      barBase.position.set(0, 1.32, 0.08);
      const rL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.28), rMat);
      rL.position.set(-0.34, 1.33, 0.08);
      const bL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.28), bMat);
      bL.position.set(0.34, 1.33, 0.08);
      bodyPivot.add(barBase, rL, bL);
      lightBarR.push(rMat);
      lightBarB.push(bMat);
    }
    const bounceMat = new THREE.MeshBasicMaterial({
      color: 0xff1122,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    sirenBounce = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), bounceMat);
    sirenBounce.rotation.x = -Math.PI / 2;
    sirenBounce.position.set(0, 0.10, 0);
    root.add(sirenBounce);
  }

  // Grounded AO contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 5.2),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);

  // Exhaust Nitro Flames + Asphalt Bounce Glow Bar
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffb300,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameGeo = new THREE.ConeGeometry(0.13, 1.55, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flames = [];
  for (const fx of [-0.42, 0.42]) {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(fx, 0.34, -3.0);
    bodyPivot.add(f);
    flames.push(f);
  }

  const underGlowMat = new THREE.MeshBasicMaterial({
    color: 0x0088ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 4.4), underGlowMat);
  underGlow.rotation.x = -Math.PI / 2;
  underGlow.position.set(0, 0.09, -1.6);
  root.add(underGlow);

  // Crystalline Ice Freeze Shell (Cryo Freezer hit!)
  const iceShellMat = new THREE.MeshPhysicalMaterial({
    color: 0x9cecff,
    emissive: 0x2299dd,
    emissiveIntensity: 0.35,
    map: iceTextures?.map || null,
    normalMap: iceTextures?.normalMap || null,
    roughnessMap: iceTextures?.roughnessMap || null,
    roughness: 0.14,
    metalness: 0.15,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const iceShell = new THREE.Mesh(new THREE.DodecahedronGeometry(2.35, 1), iceShellMat);
  iceShell.scale.set(0.68, 0.48, 1.25);
  iceShell.position.set(0, 0.78, 0);
  iceShell.visible = false;
  bodyPivot.add(iceShell);

  // EMP High-Voltage Shield Dome / Arc Ring
  const empRingMat = new THREE.MeshBasicMaterial({
    color: 0x42f0ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const empRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.08, 8, 28), empRingMat);
  empRing.rotation.x = Math.PI / 2;
  empRing.position.y = 0.75;
  empRing.visible = false;
  bodyPivot.add(empRing);

  // Player headlights (toggleable for bush stealth!)
  const spotLights = [];
  if (isPlayer) {
    for (const sx of [-0.65, 0.65]) {
      const sp = new THREE.SpotLight(0xfff6e5, 9, 68, Math.PI * 0.22, 0.58, 1.5);
      sp.position.set(sx, 0.6, 2.2);
      sp.target.position.set(sx * 0.8, 0, 26);
      bodyPivot.add(sp, sp.target);
      spotLights.push(sp);
    }
  }

  let rotorHeat = 0;

  return {
    root,
    bodyPivot,
    wheels,
    setPaint(hex) {
      if (isPolice) return;
      for (const m of paintMats) m.color.setHex(hex);
    },
    setLights(on) {
      spotLights.forEach((sp) => { sp.intensity = on ? 9 : 0; });
      headMats.forEach((hm) => { hm.emissiveIntensity = on ? 2.0 : 0.05; });
    },
    setBraking(on, dt = 0.016, reversing = false) {
      const tailI = on ? 5.2 : 1.5;
      for (const m of tailMats) {
        m.emissiveIntensity = tailI;
        if (m.emissive) m.emissive.setHex(reversing ? 0xe8f4ff : 0xff1616);
      }
      rotorHeat = THREE.MathUtils.lerp(rotorHeat, on ? 1.0 : 0.0, dt * (on ? 5.5 : 1.8));
      for (const rm of rotorMats) {
        rm.emissiveIntensity = rotorHeat * 4.2;
        rm.emissive.setHSL(0.03 + rotorHeat * 0.05, 1.0, 0.45 + rotorHeat * 0.15);
      }
    },
    setSiren(active, time) {
      if (!isPolice) return;
      const phase = Math.sin(time * 16.0);
      const redOn = active && phase > 0;
      const blueOn = active && phase <= 0;
      for (const m of lightBarR) {
        if ('emissiveIntensity' in m) m.emissiveIntensity = redOn ? 4.5 : 0.25;
        else m.color.setHex(redOn ? 0xff1122 : 0x330808);
      }
      for (const m of lightBarB) {
        if ('emissiveIntensity' in m) m.emissiveIntensity = blueOn ? 4.5 : 0.25;
        else m.color.setHex(blueOn ? 0x0088ff : 0x081533);
      }
      if (sirenBounce) {
        sirenBounce.material.color.setHex(redOn ? 0xff2233 : 0x1888ff);
        sirenBounce.material.opacity = active ? 0.28 : 0.0;
      }
    },
    setFrozen(on) {
      iceShell.visible = Boolean(on);
    },
    setEmpGlow(intensity, shieldOn = false, time = 0) {
      if (shieldOn) {
        empRing.visible = true;
        empRingMat.color.setHex(0x28ff99);
        empRingMat.opacity = 0.65 + Math.sin(time * 14) * 0.2;
        empRing.scale.setScalar(1.04 + Math.sin(time * 10) * 0.05);
      } else if (intensity > 0.02) {
        empRing.visible = true;
        empRingMat.color.setHex(intensity > 0.7 ? 0xff3b70 : 0x42f0ff);
        empRingMat.opacity = 0.35 + intensity * 0.55;
        empRing.scale.setScalar(0.95 + Math.sin(time * 32) * 0.08);
      } else {
        empRing.visible = false;
      }
    },
    setGhost(on, time = 0) {
      const flag = Boolean(on);
      const op = flag ? (0.48 + Math.sin(time * 24) * 0.2) : 1.0;
      for (const gm of ghostMats) {
        if (gm.transparent !== flag) {
          gm.transparent = flag;
          gm.needsUpdate = true;
        }
        gm.opacity = op;
      }
    },
    setNitro(tier, time) {
      if (tier === 0) {
        flameMat.opacity = 0;
        underGlowMat.opacity = 0;
        return;
      }
      if (tier === 1) {
        flameMat.color.setHex(0xffae00);
        underGlowMat.color.setHex(0xff9900);
        underGlowMat.opacity = 0.36;
      } else if (tier === 2) {
        flameMat.color.setHex(0x18a8ff);
        underGlowMat.color.setHex(0x0088ff);
        underGlowMat.opacity = 0.68;
      } else {
        flameMat.color.setHex(0xff3388);
        underGlowMat.color.setHex(0xff2266);
        underGlowMat.opacity = 0.85;
      }
      const pulse = 0.85 + Math.sin(time * 58) * 0.22;
      flameMat.opacity = 0.82;
      const len = tier === 3 ? 1.75 : tier === 2 ? 1.38 : 1.05;
      flames.forEach((f) => f.scale.set(tier === 3 ? 1.45 : 1.05, tier === 3 ? 1.45 : 1.05, len * pulse));
    },
    spinWheels(angle, steer) {
      for (const w of wheels) {
        w.node.rotation.x = angle;
        if (w.front) {
          w.node.rotation.order = 'YXZ';
          w.node.rotation.y = w.baseRotY + steer;
        }
      }
    },
    setShadowHeight(h) {
      const k = Math.max(0.22, 1 - h * 0.09);
      shadowPlane.scale.setScalar(1 + h * 0.07);
      shadowPlane.material.opacity = 0.78 * k;
      shadowPlane.position.y = -h + 0.04;
    },
  };
}
