import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  uniform,
  vec2,
  vec3,
  float,
  mix,
  smoothstep,
  pow,
  max,
  dot,
  normalize,
  clamp,
  floor,
  fract,
  sin,
  positionLocal,
} from 'three/tsl';

export const WEATHER_PRESETS = [
  {
    id: 'golden',
    name: 'GOLDEN COAST',
    skyTop: 0x11458a,
    skyMid: 0x4584c7,
    skyHorizon: 0xf4cfa0,
    cloudLight: 0xfff6e5,
    cloudShadow: 0x7c8ea8,
    fogColor: 0xe6d2ba,
    fogDensity: 0.00058,
    sunColor: 0xffe0b0,
    sunIntensity: 3.4,
    sunPos: new THREE.Vector3(360, 145, -340),
    hemiSky: 0x9ec9f5,
    hemiGround: 0x625840,
    hemiIntensity: 1.22,
    exposure: 1.04,
  },
  {
    id: 'noon',
    name: 'HIGH NOON',
    skyTop: 0x0e4da6,
    skyMid: 0x3b8be3,
    skyHorizon: 0xd0e4f7,
    cloudLight: 0xffffff,
    cloudShadow: 0x8ea6c2,
    fogColor: 0xcbe0f2,
    fogDensity: 0.00046,
    sunColor: 0xffffff,
    sunIntensity: 3.7,
    sunPos: new THREE.Vector3(140, 380, -180),
    hemiSky: 0xb8ddff,
    hemiGround: 0x6c6650,
    hemiIntensity: 1.38,
    exposure: 1.0,
  },
  {
    id: 'alpine',
    name: 'ALPINE CRISP',
    skyTop: 0x19539e,
    skyMid: 0x6ca4dc,
    skyHorizon: 0xe8f0f8,
    cloudLight: 0xffffff,
    cloudShadow: 0x92a8c0,
    fogColor: 0xdde7f2,
    fogDensity: 0.00062,
    sunColor: 0xfff5e8,
    sunIntensity: 3.55,
    sunPos: new THREE.Vector3(-280, 180, -300),
    hemiSky: 0xc8e2ff,
    hemiGround: 0x748090,
    hemiIntensity: 1.44,
    exposure: 1.0,
  },
  {
    id: 'dusk',
    name: 'AMBER DUSK',
    skyTop: 0x0d2140,
    skyMid: 0x355780,
    skyHorizon: 0xd98c5c,
    cloudLight: 0xffd09c,
    cloudShadow: 0x45536e,
    fogColor: 0x6e6a70,
    fogDensity: 0.00084,
    sunColor: 0xffa860,
    sunIntensity: 2.55,
    sunPos: new THREE.Vector3(-390, 68, -260),
    hemiSky: 0x7a9cc2,
    hemiGround: 0x2e2e33,
    hemiIntensity: 0.96,
    exposure: 1.14,
  },
];

// TSL hash & value noise (compiles natively to WGSL & GLSL!)
function tslHash(p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123));
}

function tslNoise(p) {
  const i = floor(p);
  const f = fract(p);
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
  const a = tslHash(i);
  const b = tslHash(i.add(vec2(1.0, 0.0)));
  const c = tslHash(i.add(vec2(0.0, 1.0)));
  const d = tslHash(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

function tslCloudFBM(p) {
  let v = tslNoise(p).mul(0.50);
  v = v.add(tslNoise(p.mul(2.08).add(vec2(4.1, 2.7))).mul(0.27));
  v = v.add(tslNoise(p.mul(4.32).sub(vec2(1.9, 3.3))).mul(0.14));
  v = v.add(tslNoise(p.mul(8.64).add(vec2(7.2, 5.1))).mul(0.09));
  return v;
}

/**
 * Physically-inspired TSL Sky Dome:
 * - Rayleigh zenith->mid->horizon scatter gradient
 * - Mie forward solar scattering halo & warm horizon glow
 * - Multi-octave cumulus layer with directional light self-shadowing & silver linings
 * - Subtle high-altitude windswept cirrus streaks
 * Zero neon/purple, works natively on WebGPU (WGSL) & WebGL2 fallback!
 */
export function createTSLSkyMaterial(sharedUniforms) {
  const mat = new MeshBasicNodeMaterial();
  mat.side = THREE.BackSide;
  mat.depthWrite = false;
  mat.fog = false;

  const dir = normalize(positionLocal);
  const h = clamp(dir.y, 0.0, 1.0);
  const sunDir = normalize(sharedUniforms.uSunDir);
  const sunDot = max(dot(dir, sunDir), 0.0001);

  // Rayleigh vertical scatter gradient + warm atmospheric horizon band
  let col = mix(sharedUniforms.uHorizonColor, sharedUniforms.uMidColor, smoothstep(0.0, 0.24, h));
  col = mix(col, sharedUniforms.uTopColor, smoothstep(0.18, 0.86, h));

  // Mie forward solar glow concentrated near the horizon & sun azimuth
  const horizonGlow = pow(sunDot, 5.0).mul(float(1.0).sub(smoothstep(0.0, 0.45, h))).mul(0.32);
  const sunHalo = pow(sunDot, 22.0).mul(0.38);
  const sunDisc = smoothstep(0.9986, 0.9996, sunDot).mul(2.15);
  const sunTint = mix(sharedUniforms.uCloudColor, vec3(1.0, 0.96, 0.86), 0.55);
  col = col.add(sunTint.mul(horizonGlow.add(sunHalo)));
  col = col.add(vec3(1.0, 0.98, 0.92).mul(sunDisc));

  // High-altitude wispy cirrus streaks
  const cirrusUV = dir.xz.div(max(dir.y, 0.04).add(0.16)).mul(vec2(1.4, 0.55)).add(
    vec2(sharedUniforms.uTime.mul(0.004), sharedUniforms.uTime.mul(0.002))
  );
  const cirrus = smoothstep(0.58, 0.88, tslCloudFBM(cirrusUV.mul(1.9))).mul(smoothstep(0.06, 0.35, dir.y));
  col = mix(col, sharedUniforms.uCloudColor, cirrus.mul(0.24));

  // Sculpted Cumulus Deck with directional sun-side sample for cloud base shadow vs silver lining!
  const skyPlane = max(dir.y, 0.03).add(0.22);
  const drift = vec2(sharedUniforms.uTime.mul(0.0065), sharedUniforms.uTime.mul(0.0038));
  const cuv = dir.xz.div(skyPlane).mul(1.18).add(drift);
  const dCenter = tslCloudFBM(cuv);
  const dToSun = tslCloudFBM(cuv.add(sunDir.xz.mul(0.14)));

  const horizonFade = smoothstep(0.025, 0.24, dir.y);
  const cloudCov = smoothstep(0.47, 0.78, dCenter).mul(horizonFade);

  // Light term: sample density toward sun -> shadowed underside vs bright lit crest!
  const selfShade = clamp(float(0.68).sub(dToSun.sub(dCenter).mul(3.4)), 0.12, 1.0);
  const silverLining = pow(sunDot, 10.0).mul(float(1.0).sub(cloudCov.mul(0.55))).mul(0.55);
  const cLit = mix(
    sharedUniforms.uCloudShadow || vec3(0.48, 0.56, 0.66),
    sharedUniforms.uCloudColor,
    clamp(selfShade.add(silverLining), 0.0, 1.0)
  );
  col = mix(col, cLit, cloudCov.mul(0.86));

  // Soft distance horizon aerial blend so distant mountain edges melt naturally
  col = mix(sharedUniforms.uHorizonColor, col, smoothstep(0.0, 0.075, h));

  mat.colorNode = col;
  return mat;
}

/**
 * Builds the upgraded TSL volumetric-cloud sky dome, smoke/dust/cryo-spark particle pools,
 * and persistent asphalt skid-mark ribbon stamps.
 */
export function buildAtmosphereAndVFX(scene, smokeTexture) {
  const skyUniforms = {
    uTopColor: uniform(new THREE.Color(0x11458a)),
    uMidColor: uniform(new THREE.Color(0x4584c7)),
    uHorizonColor: uniform(new THREE.Color(0xf4cfa0)),
    uCloudColor: uniform(new THREE.Color(0xfff6e5)),
    uCloudShadow: uniform(new THREE.Color(0x7c8ea8)),
    uSunDir: uniform(new THREE.Vector3(0.65, 0.35, -0.6).normalize()),
    uTime: uniform(0.0),
  };

  const skyMat = createTSLSkyMaterial(skyUniforms);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1850, 36, 22), skyMat);
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // Billowing Smoke / Dust / Snow / Decoy Pool
  const smokePool = [];
  for (let i = 0; i < 110; i++) {
    const sm = new THREE.SpriteMaterial({
      map: smokeTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(sm);
    sp.visible = false;
    scene.add(sp);
    smokePool.push({ sp, sm, life: 0, maxLife: 0.9, vx: 0, vy: 0, vz: 0, startSize: 1.4, grow: 4.4, startOpacity: 0.58 });
  }
  let sCursor = 0;

  function emitSmoke(pos, vx, vy, vz, tint = 0xe8f0f8, size = 1.4, life = 0.78, grow = 4.2, opacity = 0.62) {
    const p = smokePool[sCursor];
    sCursor = (sCursor + 1) % smokePool.length;
    p.sp.position.copy(pos);
    p.sp.scale.set(size, size, 1);
    p.sm.color.setHex(tint);
    p.sm.opacity = opacity;
    p.sp.visible = true;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = 0; p.maxLife = life;
    p.startSize = size; p.grow = grow; p.startOpacity = opacity;
  }

  // Persistent Skid Marks (asphalt & gravel tracks!)
  const skidMax = 300;
  const skidGeo = new THREE.PlaneGeometry(0.42, 1.85);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMat = new THREE.MeshBasicMaterial({
    color: 0x101215,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const skidsIM = new THREE.InstancedMesh(skidGeo, skidMat, skidMax);
  skidsIM.count = 0;
  skidsIM.frustumCulled = false;
  scene.add(skidsIM);
  let skidCursor = 0;
  const skDummy = new THREE.Object3D();

  function stampSkid(x, y, z, yaw) {
    skDummy.position.set(x, y + 0.11, z);
    skDummy.rotation.set(0, yaw, 0);
    skDummy.scale.setScalar(1);
    skDummy.updateMatrix();
    skidsIM.setMatrixAt(skidCursor, skDummy.matrix);
    skidCursor = (skidCursor + 1) % skidMax;
    skidsIM.count = Math.min(skidMax, skidsIM.count + 1);
    skidsIM.instanceMatrix.needsUpdate = true;
  }

  // High-Voltage Spark / Cryo Ice Shard Burst Pool
  const sparkMax = 48;
  const sparkGeo = new THREE.BoxGeometry(0.18, 0.18, 0.55);
  const sparks = [];
  for (let i = 0; i < sparkMax; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x62e6ff });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    sparks.push({ mesh, mat, life: 0, maxLife: 0.5, vx: 0, vy: 0, vz: 0 });
  }
  let spCursor = 0;

  function emitSparks(pos, count = 10, colorHex = 0x62e6ff, speed = 14) {
    for (let i = 0; i < count; i++) {
      const s = sparks[spCursor];
      spCursor = (spCursor + 1) % sparkMax;
      s.mesh.position.copy(pos);
      s.mat.color.setHex(colorHex);
      s.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speed;
      s.vx = Math.cos(a) * spd;
      s.vz = Math.sin(a) * spd;
      s.vy = 3.5 + Math.random() * speed * 0.55;
      s.life = 0;
      s.maxLife = 0.28 + Math.random() * 0.34;
    }
  }

  let currentPreset = WEATHER_PRESETS[0];

  function update(time, dt) {
    skyUniforms.uTime.value = time;
    for (const p of smokePool) {
      if (!p.sp.visible) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.sp.visible = false; continue; }
      const k = p.life / p.maxLife;
      p.sp.position.x += p.vx * dt;
      p.sp.position.y += p.vy * dt;
      p.sp.position.z += p.vz * dt;
      const sc = p.startSize + k * p.grow;
      p.sp.scale.set(sc, sc, 1);
      p.sm.opacity = (1 - k) * p.startOpacity;
    }
    for (const s of sparks) {
      if (!s.mesh.visible) continue;
      s.life += dt;
      if (s.life >= s.maxLife) { s.mesh.visible = false; continue; }
      s.vy -= 22 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += dt * 11;
      s.mesh.rotation.y += dt * 9;
    }
  }

  return {
    skyDome,
    skyUniforms,
    emitSmoke,
    emitSparks,
    stampSkid,
    update,
    getPreset: () => currentPreset,
    setPreset: (p) => { currentPreset = p; },
  };
}
