import * as THREE from 'three';
import { HALF_ROAD, roadSamples, channelCenterX, SEA_SURFACE_Y } from './roadNetwork.js';

/**
 * Builds realistic living coastal atmosphere:
 * - Graceful white sailboats cruising the turquoise bay
 * - White coastal seagulls wheeling over the sunlit water
 * - Grandstand race spectators watching the start/finish line
 */
export function buildLivingWorld() {
  const group = new THREE.Group();

  // --- 1. White Mediterranean Sailboats gliding along the coastal inlet ---
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f6, roughness: 0.25, metalness: 0.1 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xfbf9f4, roughness: 0.72, side: THREE.DoubleSide });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x8e959c, metalness: 0.7, roughness: 0.3 });

  const boats = [];
  for (let i = 0; i < 6; i++) {
    const bg = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 8.2), hullMat);
    hull.position.y = 0.45;
    hull.castShadow = true;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 9.5, 6), mastMat);
    mast.position.set(0, 5.2, 0.4);
    const sailGeo = new THREE.PlaneGeometry(4.4, 7.6);
    const sail = new THREE.Mesh(sailGeo, sailMat);
    sail.position.set(0.3, 5.2, -1.6);
    sail.rotation.y = Math.PI * 0.42;
    bg.add(hull, mast, sail);
    group.add(bg);

    boats.push({
      mesh: bg,
      z: -320 + i * 125,
      offset: (i % 2 === 0 ? -1 : 1) * (8 + (i % 3) * 4),
      speed: (i % 2 === 0 ? 1 : -1) * (2.6 + (i % 3) * 0.8),
      phase: i * 1.3,
    });
  }

  // --- 2. Coastal Seagulls soaring cleanly over the water ---
  const gullCount = 26;
  const gullGeo = new THREE.ConeGeometry(0.34, 1.1, 3);
  gullGeo.rotateX(Math.PI / 2);
  const gullMat = new THREE.MeshBasicMaterial({ color: 0xfcfcfc });
  const gulls = new THREE.InstancedMesh(gullGeo, gullMat, gullCount);
  const gullData = [];
  for (let i = 0; i < gullCount; i++) {
    gullData.push({
      angle: Math.random() * Math.PI * 2,
      radius: 26 + Math.random() * 68,
      y: 22 + Math.random() * 34,
      speed: 0.4 + Math.random() * 0.35,
      zCenter: -120 + (i % 3) * 120,
    });
  }
  group.add(gulls);
  const dummy = new THREE.Object3D();

  // --- 3. Spectators lining the Start/Finish Grandstand ---
  const startS = roadSamples[0];
  const shirtColors = [0xd93829, 0xf2f2f0, 0x224b7a, 0xe8a832, 0x2c6e49, 0x3b3f47];
  const pGeo = new THREE.CapsuleGeometry(0.24, 0.72, 4, 6);
  const hGeo = new THREE.SphereGeometry(0.18, 6, 6);
  const specGroup = new THREE.Group();
  const basePos = startS.point.clone().addScaledVector(startS.right, HALF_ROAD + 16);
  specGroup.position.copy(basePos);
  specGroup.rotation.y = Math.atan2(startS.tangent.x, startS.tangent.z) + Math.PI * 0.5;

  const spectators = [];
  for (let tier = 0; tier < 4; tier++) {
    for (let x = -14; x <= 14; x += 2.3) {
      if (Math.random() > 0.72) continue;
      const sg = new THREE.Group();
      const body = new THREE.Mesh(
        pGeo,
        new THREE.MeshStandardMaterial({ color: shirtColors[Math.floor(Math.random() * shirtColors.length)], roughness: 0.8 })
      );
      body.position.y = 0.6;
      const head = new THREE.Mesh(hGeo, new THREE.MeshStandardMaterial({ color: 0xe3bfa1, roughness: 0.8 }));
      head.position.y = 1.25;
      sg.add(body, head);
      const baseY = 1.35 + tier * 1.15;
      sg.position.set(x + (Math.random() - 0.5) * 0.5, baseY, -tier * 2.1);
      specGroup.add(sg);
      spectators.push({ mesh: sg, baseY, phase: Math.random() * Math.PI * 2 });
    }
  }
  group.add(specGroup);

  function update(time, dt) {
    // Update sailboats gently bobbing on the bay
    for (const b of boats) {
      b.z += b.speed * dt;
      if (b.z > 420) b.z = -380;
      if (b.z < -380) b.z = 420;
      const cx = channelCenterX(b.z);
      b.mesh.position.set(cx + b.offset, SEA_SURFACE_Y + Math.sin(time * 1.6 + b.phase) * 0.14, b.z);
      b.mesh.rotation.z = Math.sin(time * 1.2 + b.phase) * 0.04;
      b.mesh.rotation.y = b.speed > 0 ? 0 : Math.PI;
    }

    // Update seagulls
    for (let i = 0; i < gullCount; i++) {
      const g = gullData[i];
      g.angle += g.speed * dt;
      const cx = channelCenterX(g.zCenter);
      dummy.position.set(
        cx + Math.cos(g.angle) * g.radius,
        g.y + Math.sin(time * 2.4 + i) * 1.8,
        g.zCenter + Math.sin(g.angle) * g.radius * 0.72
      );
      dummy.rotation.set(0, -g.angle, Math.sin(time * 7 + i) * 0.22);
      dummy.updateMatrix();
      gulls.setMatrixAt(i, dummy.matrix);
    }
    gulls.instanceMatrix.needsUpdate = true;

    // Gentle spectator cheering sway
    for (const sp of spectators) {
      sp.mesh.position.y = sp.baseY + Math.max(0, Math.sin(time * 3.8 + sp.phase)) * 0.1;
    }
  }

  return { group, update };
}
