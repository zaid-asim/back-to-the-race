import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const rgbeLoader = new RGBELoader();

function loadGLB(url) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

export function loadHDR(url) {
  return new Promise((resolve, reject) => {
    rgbeLoader.load(url, (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      resolve(tex);
    }, undefined, reject);
  });
}

export function loadTexture(url, { srgb = true, repeatX = 1, repeatY = 1, anisotropy = 12 } = {}) {
  const tex = texLoader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function makeGrassTuftTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  // Crisp overlapping botanical grass blades (pure RGBA alpha cutout)
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 42; i++) {
    const baseX = 32 + rnd() * 192;
    const h = 95 + rnd() * 135;
    const lean = (baseX - 128) * 0.45 + (rnd() - 0.5) * 48;
    const w = 5 + rnd() * 7;
    const grad = ctx.createLinearGradient(baseX, 254, baseX + lean, 254 - h);
    const gBase = 72 + Math.floor(rnd() * 34);
    const gTip = 126 + Math.floor(rnd() * 52);
    grad.addColorStop(0, `rgb(${Math.floor(gBase * 0.62)}, ${gBase}, ${Math.floor(gBase * 0.42)})`);
    grad.addColorStop(1, `rgb(${Math.floor(gTip * 0.78)}, ${gTip}, ${Math.floor(gTip * 0.48)})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - w * 0.5, 256);
    ctx.quadraticCurveTo(baseX + lean * 0.45, 256 - h * 0.55, baseX + lean, 256 - h);
    ctx.quadraticCurveTo(baseX + lean * 0.55 + w * 0.35, 256 - h * 0.5, baseX + w * 0.5, 256);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export const CAR_CATALOG = [
  {
    id: 'gt_coupe',
    name: 'VELOCE GT-S',
    tag: 'MID-ENGINE COUPE',
    modelKey: 'car_gt_coupe',
    modelUrl: './models/car_gt_coupe.glb',
    defaultPaint: 0x0f47b8,
    caliper: 0xe1251b,
    stats: { speed: 84, accel: 82, handling: 92, nitro: 88 },
  },
  {
    id: 'hyper_v12',
    name: 'APEX STRADALE V12',
    tag: 'TRACK HYPERCAR',
    modelKey: 'car_hyper_v12',
    modelUrl: './models/car_hyper_v12.glb',
    defaultPaint: 0x262d38,
    caliper: 0xf59f0a,
    stats: { speed: 96, accel: 94, handling: 88, nitro: 91 },
  },
  {
    id: 'muscle_rs',
    name: 'VALKYRIE RS-8',
    tag: 'WIDEBODY GRAND TOURER',
    modelKey: 'car_muscle_rs',
    modelUrl: './models/car_muscle_rs.glb',
    defaultPaint: 0xc29e58,
    caliper: 0xd92018,
    stats: { speed: 89, accel: 86, handling: 81, nitro: 95 },
  },
];

export const PAINT_SWATCHES = [
  { name: 'COBALT BLUE', hex: 0x0f47b8 },
  { name: 'ROSSO CORSA', hex: 0xc91e17 },
  { name: 'GUNMETAL', hex: 0x2a313d },
  { name: 'CHAMPAGNE GOLD', hex: 0xc29e58 },
  { name: 'PEARL WHITE', hex: 0xe8eaed },
  { name: 'EMERALD GT', hex: 0x13593a },
];

/**
 * Binds C99-generated PBR map packs cleanly onto GLB materials by material name,
 * guaranteeing pure PBR shading with crisp anisotropy and zero missing textures.
 */
function bindPBRMapsToScene(scene, pbrPacks, isMobile = false) {
  const anisoMap = isMobile ? 2 : 12;
  const anisoDetail = isMobile ? 1 : 8;

  scene.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    if (child.geometry) {
      child.geometry.userData.sharedGeo = true;
    }

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat) => {
      if (!mat) return;
      const mn = (mat.name || '').toLowerCase();

      // Stealth bush foliage: pure COLOR_0 vertex color shading, zero PNG maps
      if (mn.includes('bushfoliage')) {
        mat.vertexColors = Boolean(child.geometry?.attributes?.color);
        mat.roughness = 0.85;
        mat.metalness = 0.0;
        mat.needsUpdate = true;
        return;
      }

      // Botanical alpha-cutout foliage: sharp masking, double-sided
      if (mn.includes('leaf') || mat.alphaTest > 0) {
        mat.alphaTest = 0.38;
        mat.transparent = false;
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
        mat.roughness = 0.72;
        mat.metalness = 0.0;
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = anisoDetail;
        }
        return;
      }

      const applyPack = (pack, opts = {}) => {
        if (!pack) return;
        if (pack.map && !mat.map) {
          mat.map = pack.map;
          mat.color.setHex(0xffffff);
        }
        if (pack.normalMap && !mat.normalMap) {
          mat.normalMap = pack.normalMap;
          if (opts.normalScale) {
            mat.normalScale.set(opts.normalScale, opts.normalScale);
          }
        }
        if (pack.roughnessMap && !mat.roughnessMap) {
          mat.roughnessMap = pack.roughnessMap;
        }
        if (opts.roughness !== undefined) mat.roughness = opts.roughness;
        if (opts.metalness !== undefined) mat.metalness = opts.metalness;
        mat.needsUpdate = true;
      };

      if (mn.includes('brakerotor')) {
        applyPack(pbrPacks.brakeRotor, { roughness: 0.36, metalness: 0.88, normalScale: 1.0 });
      } else if (mn.includes('carbonfiber')) {
        applyPack(pbrPacks.carbon, { roughness: 0.28, metalness: 0.25, normalScale: 0.9 });
      } else if (mn.includes('tunnelconcrete')) {
        applyPack(pbrPacks.concreteTunnel, { roughness: 0.88, metalness: 0.04, normalScale: 1.15 });
      } else if (mn.includes('prisonconcrete')) {
        applyPack(pbrPacks.prisonConcrete, { roughness: 0.90, metalness: 0.02, normalScale: 1.1 });
      } else if (mn.includes('baysteel')) {
        applyPack(pbrPacks.corrugated, { roughness: 0.35, metalness: 0.82, normalScale: 0.4 });
      } else if (mn.includes('bayconcrete')) {
        applyPack(pbrPacks.prisonConcrete, { roughness: 0.88, metalness: 0.02 });
      } else if (mn.includes('barrierconc') || mn.includes('stonetrim')) {
        applyPack(pbrPacks.masonry, { roughness: 0.88, metalness: 0.02, normalScale: 1.1 });
      } else if (mn.includes('stuccowall')) {
        applyPack(pbrPacks.stucco, { roughness: 0.92, metalness: 0.0, normalScale: 0.9 });
      } else if (mn.includes('terracottaroof')) {
        applyPack(pbrPacks.terracotta, { roughness: 0.78, metalness: 0.02, normalScale: 1.1 });
      } else if (mn.includes('corrugatedshutter')) {
        applyPack(pbrPacks.corrugated, { roughness: 0.42, metalness: 0.78, normalScale: 1.0 });
      } else if (mn.includes('cliffrock')) {
        applyPack(pbrPacks.cliffSingle, { roughness: 0.94, metalness: 0.02, normalScale: 1.25 });
      } else if (mn.includes('barkmat')) {
        applyPack(pbrPacks.bark, { roughness: 0.92, metalness: 0.0, normalScale: 1.2 });
      } else if (mn.includes('rampsteel')) {
        applyPack(pbrPacks.corrugated, { roughness: 0.38, metalness: 0.82, normalScale: 0.5 });
      }

      // Upgrade anisotropy & colorSpace on any already-embedded GLB textures
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = anisoMap;
      }
      if (mat.normalMap) {
        mat.normalMap.colorSpace = THREE.NoColorSpace;
        mat.normalMap.anisotropy = anisoDetail;
      }
      if (mat.roughnessMap) {
        mat.roughnessMap.colorSpace = THREE.NoColorSpace;
        mat.roughnessMap.anisotropy = anisoDetail;
      }
    });
  });
}

export async function loadAllAssets(onProgress) {
  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);
  const anisoRoad = isMobile ? 2 : 8;
  const anisoStd = isMobile ? 1 : 4;

  // Preload REAL CC0 Poly Haven 1K photoscanned PBR texture sets (plus C99 specialty maps!)
  const textures = {
    asphaltDry: {
      map: loadTexture('./textures/cc0/asphalt/albedo.jpg', { srgb: true, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/asphalt/normal.jpg', { srgb: false, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/asphalt/rough.jpg', { srgb: false, anisotropy: anisoStd }),
    },
    asphaltAlpine: {
      map: loadTexture('./textures/cc0/asphalt/albedo.jpg', { srgb: true, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/asphalt/normal.jpg', { srgb: false, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/asphalt/rough.jpg', { srgb: false, anisotropy: anisoStd }),
    },
    dirt: {
      map: loadTexture('./textures/cc0/gravel/albedo.jpg', { srgb: true, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/gravel/normal.jpg', { srgb: false, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/gravel/rough.jpg', { srgb: false, anisotropy: anisoStd }),
    },
    masonry: {
      map: loadTexture('./textures/stone_masonry_albedo.png', { srgb: true, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/stone_masonry_normal.png', { srgb: false, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/stone_masonry_rough.png', { srgb: false, anisotropy: anisoStd }),
    },
    cliff: {
      map: loadTexture('./textures/cc0/cliff_rock/albedo.jpg', { srgb: true, repeatX: 1, repeatY: 1, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/cliff_rock/normal.jpg', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/cliff_rock/rough.jpg', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
    },
    cliffSingle: {
      map: loadTexture('./textures/cc0/cliff_rock/albedo.jpg', { srgb: true, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/cc0/cliff_rock/normal.jpg', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/cliff_rock/rough.jpg', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
    },
    grass: {
      map: loadTexture('./textures/cc0/grass/albedo.jpg', { srgb: true, repeatX: 1, repeatY: 1, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/grass/normal.jpg', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/grass/rough.jpg', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
    },
    snow: {
      map: loadTexture('./textures/cc0/snow/albedo.jpg', { srgb: true, repeatX: 1, repeatY: 1, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/snow/normal.jpg', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/snow/rough.jpg', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
    },
    carbon: {
      map: loadTexture('./textures/carbon_weave_albedo.png', { srgb: true, repeatX: 4, repeatY: 4, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/carbon_weave_normal.png', { srgb: false, repeatX: 4, repeatY: 4, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/carbon_weave_rough.png', { srgb: false, repeatX: 4, repeatY: 4, anisotropy: anisoStd }),
    },
    brakeRotor: {
      map: loadTexture('./textures/brake_rotor_albedo.png', { srgb: true, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/brake_rotor_normal.png', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/brake_rotor_rough.png', { srgb: false, repeatX: 1, repeatY: 1, anisotropy: anisoStd }),
    },
    concreteTunnel: {
      map: loadTexture('./textures/cc0/concrete/albedo.jpg', { srgb: true, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/cc0/concrete/normal.jpg', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/concrete/rough.jpg', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
    },
    stucco: {
      map: loadTexture('./textures/stucco_wall_albedo.png', { srgb: true, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/stucco_wall_normal.png', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
    },
    terracotta: {
      map: loadTexture('./textures/terracotta_roof_albedo.png', { srgb: true, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/terracotta_roof_normal.png', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
    },
    corrugated: {
      map: loadTexture('./textures/corrugated_steel_albedo.png', { srgb: true, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/corrugated_steel_normal.png', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
    },
    bark: {
      map: loadTexture('./textures/cc0/bark/albedo.jpg', { srgb: true, repeatX: 2, repeatY: 4, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/cc0/bark/normal.jpg', { srgb: false, repeatX: 2, repeatY: 4, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/bark/rough.jpg', { srgb: false, repeatX: 2, repeatY: 4, anisotropy: anisoStd }),
    },
    iceCrystal: {
      map: loadTexture('./textures/ice_crystal_albedo.png', { srgb: true, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      normalMap: loadTexture('./textures/ice_crystal_normal.png', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/ice_crystal_rough.png', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
    },
    prisonConcrete: {
      map: loadTexture('./textures/cc0/concrete/albedo.jpg', { srgb: true, repeatX: 3, repeatY: 3, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/concrete/normal.jpg', { srgb: false, repeatX: 3, repeatY: 3, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/concrete/rough.jpg', { srgb: false, repeatX: 3, repeatY: 3, anisotropy: anisoStd }),
    },
    offroadMud: {
      map: loadTexture('./textures/cc0/gravel/albedo.jpg', { srgb: true, repeatX: 2, repeatY: 2, anisotropy: anisoRoad }),
      normalMap: loadTexture('./textures/cc0/gravel/normal.jpg', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
      roughnessMap: loadTexture('./textures/cc0/gravel/rough.jpg', { srgb: false, repeatX: 2, repeatY: 2, anisotropy: anisoStd }),
    },
    waterNormal: loadTexture('./textures/water_normal.png', { srgb: false, repeatX: 18, repeatY: 18, anisotropy: anisoStd }),
    gantryBanner: loadTexture('./textures/decal_gantry_banner.png', { srgb: true, anisotropy: anisoStd }),
    chevron: loadTexture('./textures/decal_chevron.png', { srgb: true, anisotropy: anisoStd }),
    hazard: loadTexture('./textures/decal_hazard.png', { srgb: true, anisotropy: anisoStd }),
    smoke: loadTexture('./textures/smoke_puff.png', { srgb: true, anisotropy: anisoStd }),
    grassTuft: makeGrassTuftTexture(),
  };

  // Clamp gantry & chevron decals to prevent edge bleeding
  [textures.gantryBanner, textures.chevron, textures.hazard].forEach((t) => {
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
  });

  const entries = [
    ['car_gt_coupe', './models/car_gt_coupe.glb'],
    ['car_hyper_v12', './models/car_hyper_v12.glb'],
    ['car_muscle_rs', './models/car_muscle_rs.glb'],
    ['car_police_interceptor', './models/car_police_interceptor.glb'],
    ['traffic_sedan', './models/traffic_sedan.glb'],
    ['tree_stone_pine', './models/tree_stone_pine.glb'],
    ['tree_cypress', './models/tree_cypress.glb'],
    ['tree_alpine_pine', './models/tree_alpine_pine.glb'],
    ['tunnel_portal', './models/tunnel_portal.glb'],
    ['town_building', './models/town_building.glb'],
    ['barrier_jersey', './models/barrier_jersey.glb'],
    ['rock_cliff_a', './models/rock_cliff_a.glb'],
    ['ramp_flat', './models/ramp_flat.glb'],
    ['prison_compound', './models/prison_compound.glb'],
    ['bush_stealth_cluster', './models/bush_stealth_cluster.glb'],
    ['service_bay', './models/service_bay.glb'],
    ['prop_traffic_cone', './models/prop_traffic_cone.glb'],
    ['prop_oil_drum', './models/prop_oil_drum.glb'],
    ['prop_nitro_bottle', './models/prop_nitro_bottle.glb'],
    ['prop_barricade', './models/prop_barricade.glb'],
    ['terrain_riviera', './models/terrain_riviera.glb'],
    ['terrain_alpine', './models/terrain_alpine.glb'],
  ];

  const models = {};
  let done = 0;

const MERGEABLE_STATIC_KEYS = new Set([
  'town_building',
  'traffic_sedan',
  'service_bay',
  'barrier_jersey',
  'ramp_flat',
  'bush_stealth_cluster',
  'prop_traffic_cone',
  'prop_oil_drum',
  'prop_nitro_bottle',
  'prop_barricade',
]);

function mergeStaticByMaterial(root) {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const toRemove = [];

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || Array.isArray(obj.material)) return;
    const mat = obj.material;
    const key = mat.uuid;
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    const rel = new THREE.Matrix4().multiplyMatrices(rootInv, obj.matrixWorld);
    g.applyMatrix4(rel);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    // Strip extra mismatched attributes so mergeGeometries never fails
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv' && attr !== 'color') {
        g.deleteAttribute(attr);
      }
    }
    if (!groups.has(key)) groups.set(key, { mat, geos: [] });
    groups.get(key).geos.push(g);
    toRemove.push(obj);
  });

  if (toRemove.length <= groups.size) return root;
  const merged = new THREE.Group();
  merged.name = `${root.name || 'Merged'}_Batched`;
  for (const { mat, geos } of groups.values()) {
    // Normalize optional color attribute presence across the batch
    const allHaveCol = geos.every((g) => Boolean(g.attributes.color));
    if (!allHaveCol) geos.forEach((g) => { if (g.attributes.color) g.deleteAttribute('color'); });
    const outGeo = mergeGeometries(geos, false);
    if (!outGeo) continue;
    const m = new THREE.Mesh(outGeo, mat);
    m.castShadow = false;
    m.receiveShadow = true;
    merged.add(m);
    geos.forEach((g) => g.dispose());
  }
  return merged;
}

  await Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const scene = await loadGLB(url);
        bindPBRMapsToScene(scene, textures, isMobile);
        models[key] = MERGEABLE_STATIC_KEYS.has(key) ? mergeStaticByMaterial(scene) : scene;
      } catch (err) {
        console.warn(`[Assets] Failed to load ${url}`, err);
        models[key] = null;
      }
      done++;
      onProgress?.(done / entries.length, key);
    })
  );

  return { models, textures };
}
