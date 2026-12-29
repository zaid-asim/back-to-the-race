import * as THREE from 'three';
import { MeshStandardNodeMaterial, MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  texture,
  uv,
  positionWorld,
  positionLocal,
  normalWorld,
  mix,
  smoothstep,
  clamp,
  dot,
  normalize,
  pow,
  sin,
  cos,
  mul,
  add,
  sub,
  vec2,
  vec3,
  color,
  float,
  time,
  cameraPosition,
  max,
  abs,
} from 'three/tsl';

/**
 * WebGPU-native TSL Multi-Biome Terrain Material (auto-compiles to WGSL on WebGPU & GLSL3 on WebGL2!).
 * Blends 4 real CC0 Poly Haven 1K PBR sets (grass, gravel/dirt, cliff_rock, snow) by:
 *   - World-space slope (normalWorld.y) -> razor-sharp granite cliffs on steep walls!
 *   - World-space elevation (positionWorld.y) -> wet sand/gravel shoreline + alpine snow caps!
 *   - Macro trigonometric noise breakup -> eliminates obvious tiling repetition!
 *   - Subtle triplanar-style rock UVs so vertical mountain walls stay crisp!
 */
export function createTerrainBiomeMaterial({
  grassTex,
  gravelTex,
  rockTex,
  snowTex,
  isAlpine = false,
  seaY = -6.5,
}) {
  const mat = new MeshStandardNodeMaterial({
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  // World-space planar UVs for ground + high-scale detail & side-projected UVs for cliffs
  const baseUV = positionWorld.xz.mul(0.042); // ~24m tile
  const macroUV = positionWorld.xz.mul(0.011); // ~91m anti-tile variation
  const cliffUVx = vec2(positionWorld.z.mul(0.048), positionWorld.y.mul(0.048));
  const cliffUVz = vec2(positionWorld.x.mul(0.048), positionWorld.y.mul(0.048));

  // Sample real CC0 PBR textures
  const grassCol = texture(grassTex.map, baseUV);
  const grassMacro = texture(grassTex.map, macroUV);
  const gravelCol = texture(gravelTex.map, baseUV.mul(1.25));
  const snowCol = texture(snowTex.map, baseUV.mul(0.9));

  // Triplanar-style blend for cliffs so steep canyon walls NEVER stretch!
  const wx = abs(normalWorld.x);
  const wz = abs(normalWorld.z);
  const triW = clamp(wx.div(add(wx, wz).add(0.001)), 0.0, 1.0);
  const rockColX = texture(rockTex.map, cliffUVx);
  const rockColZ = texture(rockTex.map, cliffUVz);
  const rockCol = mix(rockColZ, rockColX, triW);

  // Sample roughness channels (fall back cleanly to float if missing)
  const grassRough = grassTex.roughnessMap ? texture(grassTex.roughnessMap, baseUV).g : float(0.92);
  const gravelRough = gravelTex.roughnessMap ? texture(gravelTex.roughnessMap, baseUV).g : float(0.88);
  const rockRough = rockTex.roughnessMap ? mix(
    texture(rockTex.roughnessMap, cliffUVz).g,
    texture(rockTex.roughnessMap, cliffUVx).g,
    triW
  ) : float(0.82);
  const snowRough = snowTex.roughnessMap ? texture(snowTex.roughnessMap, baseUV).g : float(0.58);

  // Subtle world-space macro breakup noise (zero extra texture fetch!)
  const macroN = sin(positionWorld.x.mul(0.017)).mul(cos(positionWorld.z.mul(0.015))).mul(0.5).add(0.5);
  const detailN = sin(positionWorld.x.mul(0.053).add(positionWorld.z.mul(0.041))).mul(0.5).add(0.5);

  // 1. Base ground albedo (anti-tiled grass + warm/cool variation)
  const grassRich = mix(grassCol.rgb, grassMacro.rgb, 0.35);
  const dryTint = color(isAlpine ? 0x808c84 : 0x9b8c5e);
  let groundAlb = mix(grassRich, gravelCol.rgb.mul(dryTint), macroN.mul(isAlpine ? 0.35 : 0.42));
  let groundRough = mix(grassRough, gravelRough, macroN.mul(0.4));

  // 2. Riviera coastal wet sand / gravel shoreline
  if (!isAlpine) {
    const shoreMask = float(1.0).sub(smoothstep(seaY - 1.0, seaY + 4.5, positionWorld.y));
    const sandCol = color(0xc9b086).mul(mix(float(0.62), float(1.0), smoothstep(seaY - 0.5, seaY + 1.8, positionWorld.y)));
    groundAlb = mix(groundAlb, sandCol, shoreMask.mul(0.88));
    groundRough = mix(groundRough, float(0.36), shoreMask.mul(0.8));
  }

  // 3. Steep cliff rock splat (normalWorld.y < 0.85 -> crisp triplanar rock!)
  const ny = clamp(normalWorld.y, 0.0, 1.0);
  const cliffMask = smoothstep(isAlpine ? 0.86 : 0.84, isAlpine ? 0.54 : 0.56, ny);
  const rockTint = color(isAlpine ? 0xc2cbd6 : 0xd6c3a8);
  let finalAlb = mix(groundAlb, rockCol.rgb.mul(rockTint), cliffMask);
  let finalRough = mix(groundRough, rockRough, cliffMask);

  // 4. High-elevation Alpine snow / Riviera sun-bleached ridge peaks
  if (isAlpine) {
    const altMask = smoothstep(14.0, 48.0, positionWorld.y);
    const slopeOk = smoothstep(0.50, 0.84, ny);
    const snowMask = clamp(altMask.mul(slopeOk).add(smoothstep(0.76, 0.96, ny).mul(0.55)), 0.0, 1.0);
    finalAlb = mix(finalAlb, snowCol.rgb.mul(color(0xf4f7fc)), snowMask);
    finalRough = mix(finalRough, snowRough.mul(0.72), snowMask);
  } else {
    const peakDust = smoothstep(68.0, 128.0, positionWorld.y).mul(smoothstep(0.58, 0.9, ny)).mul(0.55);
    finalAlb = mix(finalAlb, color(0xd8c8b0), peakDust);
  }

  // Subtle macro contrast & ambient depth
  finalAlb = finalAlb.mul(mix(float(0.88), float(1.10), detailN.mul(0.5).add(macroN.mul(0.5))));

  mat.colorNode = finalAlb;
  mat.roughnessNode = clamp(finalRough, 0.25, 0.98);
  return mat;
}

/**
 * WebGPU-native TSL Animated Coastal Ocean Material.
 * Features Fresnel turquoise-to-cobalt depth shift, dual-scrolling wave ripples,
 * sparkling sun path, and animated shoreline foam!
 */
export function createOceanWaterMaterial({ waterNormalTex, sunDirVec = new THREE.Vector3(0.4, 0.55, -0.7) }) {
  const mat = new MeshPhysicalNodeMaterial({
    roughness: 0.14,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });

  // Dual opposing scrolling wave UVs driven directly on GPU via TSL time!
  const uv1 = positionWorld.xz.mul(0.032).add(vec2(time.mul(0.032), time.mul(0.018)));
  const uv2 = positionWorld.xz.mul(0.051).add(vec2(time.mul(-0.022), time.mul(0.029)));
  const w1 = waterNormalTex ? texture(waterNormalTex, uv1).rgb : vec3(0.5, 0.5, 1.0);
  const w2 = waterNormalTex ? texture(waterNormalTex, uv2).rgb : vec3(0.5, 0.5, 1.0);
  const waveMix = w1.add(w2).mul(0.5);
  const waveCrest = smoothstep(0.60, 0.90, waveMix.r.add(waveMix.g).mul(0.5));

  // Fresnel view reflection factor
  const viewDir = normalize(sub(cameraPosition, positionWorld));
  const fresnel = pow(float(1.0).sub(clamp(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0, 1.0)), float(3.2));

  // Sun specular glitter
  const sunN = normalize(vec3(sunDirVec.x, Math.max(0.18, sunDirVec.y), sunDirVec.z));
  const perturbN = normalize(vec3(waveMix.r.sub(0.5).mul(0.45), float(1.0), waveMix.g.sub(0.5).mul(0.45)));
  const halfVec = normalize(add(viewDir, sunN));
  const glint = pow(max(dot(perturbN, halfVec), float(0.0)), float(96.0));

  const deepCol = color(0x064363);
  const shallowCol = color(0x1398ad);
  const skyCol = color(0xaed9f5);
  const foamCol = color(0xeaf7fc);

  let waterCol = mix(shallowCol, deepCol, clamp(positionWorld.z.mul(-0.0022).sub(0.75), 0.0, 1.0));
  waterCol = mix(waterCol, skyCol, fresnel.mul(0.65));
  waterCol = add(waterCol, foamCol.mul(waveCrest.mul(0.28)));
  waterCol = add(waterCol, color(0xfff1cc).mul(glint.mul(1.8)));

  mat.colorNode = waterCol;
  mat.roughnessNode = mix(float(0.08), float(0.32), waveCrest);
  return mat;
}

/**
 * WebGPU-native TSL Grass Tuft Material with 100% GPU vertex wind sway!
 */
export function createGrassWindMaterial(grassTuftTex) {
  const mat = new MeshStandardNodeMaterial({
    map: grassTuftTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    depthWrite: true,
    roughness: 0.90,
    metalness: 0.0,
  });

  // Gentle wind sway on upper blade vertices only (zero CPU cost per frame!)
  const swayMask = clamp(uv().y, 0.0, 1.0);
  const gust = sin(time.mul(2.1).add(positionWorld.x.mul(0.14)).add(positionWorld.z.mul(0.11)));
  const swayX = gust.mul(0.16).mul(swayMask).mul(swayMask);
  const swayZ = cos(time.mul(1.6).add(positionWorld.x.mul(0.09))).mul(0.09).mul(swayMask).mul(swayMask);
  mat.positionNode = add(positionLocal, vec3(swayX, float(0.0), swayZ));
  return mat;
}
