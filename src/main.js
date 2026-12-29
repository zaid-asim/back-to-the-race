import * as THREE from 'three';
import { WebGPURenderer, PostProcessing, PMREMGenerator } from 'three/webgpu';
import { pass, uniform } from 'three/tsl';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';

import { loadAllAssets, loadHDR, CAR_CATALOG, PAINT_SWATCHES } from './core/assets.js';
import { createEventBus } from './core/eventBus.js';
import { createInputSystem } from './core/inputSystem.js';
import {
  MATCH_MODES,
  LOCKDOWN_DURATION,
  createMatchState,
  drawPerkChoices,
  applyPerk,
  getEscapeDuration,
  getEmpLockDuration,
  updateHeat,
  addHeat,
  updateContract,
  advanceContract,
  startNextContract,
} from './core/matchState.js';
import {
  CAR_UNLOCK_COSTS,
  TUNE_UPGRADES,
  MATCH_SHOP_ITEMS,
  loadSave,
  persistSave,
  createEconomySession,
  getUpgradeCost,
  getRigCost,
  awardCredits,
  spendCredits,
  tickCoinGenerator,
  registerComboEvent,
  tickCombo,
} from './core/economy.js';
import { createTrackRuntime, TRACK_CONFIGS, ROAD_SAMPLES } from './world/trackData.js';
import { buildTrackWorld } from './world/trackBuilder.js';
import { buildPlayableCar } from './vehicles/vehicleBuilder.js';
import {
  createVehicleState,
  stepVehiclePhysics,
  resolveVehicleCollisions,
  addNearMissNitro,
  SURFACE_PROPS,
} from './physics/vehicleSim.js';
import { buildPursuitAI } from './vehicles/pursuitAI.js';
import { createPursuitSystem } from './systems/pursuitSystem.js';
import { buildAtmosphereAndVFX, createTSLSkyMaterial, WEATHER_PRESETS } from './effects/weatherAndParticles.js';
import { RapierPhysicsWorld } from './physics/rapierWorld.js';
import { EngineAudio } from './audio/engineAudio.js';
import { renderMinimap } from './ui/minimap.js';
import { createTouchControls } from './ui/touchControls.js';
import { createPrisonOverlay } from './ui/prisonOverlay.js';

// --- Constants ---
const FIXED_DT = 1 / 120;
const TOTAL_LAPS = 2;
const CAMERA_MODES = ['CHASE', 'ACTION', 'HOOD', 'ORBIT'];
const STEER_MODE_LABELS = { wheel: 'WHEEL', slider: 'SLIDER', buttons: 'KEYS' };

// --- Helpers ---
function $id(id) { return document.getElementById(id); }

function formatClock(sec) {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTimeMs(sec) {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function ordinal(n) {
  return n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH';
}

function disposeObjectTree(root) {
  root.traverse((obj) => {
    if (obj.geometry && !obj.geometry.userData?.sharedGeo) {
      obj.geometry.dispose();
    }
  });
}

// --- DOM References ---
const canvas = $id('game-canvas');
const speedLines = $id('speed-lines');
const shockwaveVignette = $id('shockwave-vignette');
const stealthVignette = $id('stealth-vignette');
const freezeVignette = $id('freeze-vignette');
const empVignette = $id('emp-vignette');

const loadingScreen = $id('loading-screen');
const loadingBar = $id('loading-bar');
const loadingStatus = $id('loading-status');

const garageScreen = $id('garage-screen');
const engineBadge = $id('engine-badge');
const garageCreditsEl = $id('garage-credits');
const modeSelectorEl = $id('mode-selector');
const roleSelectorEl = $id('role-selector');
const carSelectorEl = $id('car-selector');
const tuneUpgradesEl = $id('tune-upgrades');
const paintSelectorEl = $id('paint-selector');
const paintNameEl = $id('paint-name');
const trackSelectorEl = $id('track-selector');
const weatherSelectorEl = $id('weather-selector');
const showroomCarTag = $id('showroom-car-tag');
const showroomCarName = $id('showroom-car-name');
const btnStartRace = $id('btn-start-race');
const btnFreeRoam = $id('btn-free-roam');
const btnGarageAudio = $id('btn-garage-audio');

const hud = $id('hud');
const btnPause = $id('btn-pause');
const hudRoleBadge = $id('hud-role-badge');
const hudPosLabel = $id('hud-pos-label');
const hudPos = $id('hud-pos');
const hudPosDenom = $id('hud-pos-denom');
const hudDistPct = $id('hud-dist-pct');
const hudLapBadge = $id('hud-lap-badge');
const hudStealthBadge = $id('hud-stealth-badge');
const hudHeatBadge = $id('hud-heat-badge');
const hudComboBadge = $id('hud-combo-badge');
const hudContractCard = $id('hud-contract-card');
const hudContractTitle = $id('hud-contract-title');
const hudContractTime = $id('hud-contract-time');
const hudContractFill = $id('hud-contract-fill');
const hudContractProgress = $id('hud-contract-progress');
const hudContractReward = $id('hud-contract-reward');
const minimapCanvas = $id('minimap-canvas');
const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

const nitroShell = $id('nitro-shell');
const nitroFillEl = $id('hud-nitro-fill');
const nitroPerfectZone = $id('nitro-perfect-zone');
const nitroStateLabel = $id('nitro-state-label');
const nitroPctEl = $id('nitro-pct');
const empBarWrap = $id('emp-bar-wrap');
const empBarLabel = $id('emp-bar-label');
const empBarFill = $id('emp-bar-fill');
const escapeBarWrap = $id('escape-bar-wrap');
const escapeBarLabel = $id('escape-bar-label');
const escapeBarFill = $id('escape-bar-fill');
const stuntStackEl = $id('stunt-stack');

const hudSpeed = $id('hud-speed');
const hudGear = $id('hud-gear');
const timerPill = $id('timer-pill');
const hudCreditsEl = $id('hud-credits');
const hudCrRateEl = $id('hud-cr-rate');
const hudSurfacePill = $id('hud-surface-pill');
const objectivesListEl = $id('objectives-list');
const hudFps = $id('hud-fps');

const btnHudCam = $id('btn-hud-cam');
const btnHudSteer = $id('btn-hud-steer');
const btnHudWeather = $id('btn-hud-weather');
const btnHudAudio = $id('btn-hud-audio');

const centerBanner = $id('center-banner');
const driftPill = $id('drift-pill');
const driftMetersEl = $id('drift-meters');
const driftScoreEl = $id('drift-score');
const btnEscapeGate = $id('btn-escape-gate');
const btnPitShop = $id('btn-pit-shop');

const btnGadget1 = $id('btn-gadget-1');
const gadget1Label = $id('gadget-1-label');
const gadget1Meta = $id('gadget-1-meta');
const btnGadget2 = $id('btn-gadget-2');
const gadget2Label = $id('gadget-2-label');
const gadget2Meta = $id('gadget-2-meta');
const btnLights = $id('btn-lights');
const btnTouchDrift = $id('btn-touch-drift');
const btnTouchNitro = $id('btn-touch-nitro');

const prisonOverlayEl = $id('prison-overlay');
const perkModal = $id('perk-modal');
const perkChoicesEl = $id('perk-choices');
const pitModal = $id('pit-modal');
const pitShopList = $id('pit-shop-list');
const pitCreditsEl = $id('pit-credits');
const btnPitClose = $id('btn-pit-close');

const pauseModal = $id('pause-modal');
const pauseTrackName = $id('pause-track-name');
const btnPauseSteer = $id('btn-pause-steer');
const btnPauseAudio = $id('btn-pause-audio');

const finishModal = $id('finish-modal');
const finishKicker = $id('finish-kicker');
const finishPosEl = $id('finish-pos');
const finishOrdEl = $id('finish-ord');
const finishTrackEl = $id('finish-track');
const finishTimeEl = $id('finish-time');
const finishObjectivesEl = $id('finish-objectives');

function spawnStuntPopup(text, color = '#ffcf24', duration = 1250) {
  if (!stuntStackEl) return;
  const el = document.createElement('div');
  el.className = 'stunt-pop';
  el.textContent = text;
  el.style.borderLeftColor = color;
  stuntStackEl.appendChild(el);
  while (stuntStackEl.children.length > 3) {
    stuntStackEl.removeChild(stuntStackEl.firstChild);
  }
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 240);
  }, duration);
}

async function init() {
  loadingStatus.textContent = 'INITIALIZING WEBGPU + INPUT HUB + RAPIER3D...';
  loadingBar.style.width = '12%';

  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    Boolean(window.matchMedia?.('(pointer: coarse)').matches);

  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

  const renderer = new WebGPURenderer({
    canvas,
    antialias: !isMobile,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.0 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  await renderer.init();

  const isWebGPU = Boolean(renderer.backend?.isWebGPUBackend);
  const usePostFX = !isMobile && isWebGPU;
  const rapierWorld = new RapierPhysicsWorld();
  const rapierVersion = await rapierWorld.init();
  if (engineBadge) {
    engineBadge.textContent = `${isWebGPU ? 'WEBGPU' : 'WEBGL2'} • RAPIER ${rapierVersion}${isMobile ? ' • FAST' : ''}`;
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe6d2ba, 0.00058);

  // Far plane >= 2200 so our 1850m volumetric TSL sky dome is NEVER clipped!
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, isMobile ? 2200 : 2600);

  let postProcessing = null;
  const uSpeedFX = uniform(0);
  const uNitroFX = uniform(0);
  if (usePostFX) {
    postProcessing = new PostProcessing(renderer);
    const scenePass = pass(scene, camera);
    const scenePassColor = scenePass.getTextureNode('output');
    const bloomNode = bloom(scenePassColor, 0.22, 0.40, 0.90);
    // Crisp selective HDR bloom + subtle filmic lift (auto-compiles to WGSL on WebGPU!)
    postProcessing.outputNode = scenePassColor.add(bloomNode).mul(uSpeedFX.mul(0.06).add(1.0));
  }

  // Sunlit Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0x9ec9f5, 0x625840, 1.22);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe0b0, 3.4);
  sunLight.castShadow = true;
  const smSize = isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(smSize, smSize);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = isMobile ? 290 : 480;
  const sd = isMobile ? 62 : 110;
  sunLight.shadow.camera.left = -sd;
  sunLight.shadow.camera.right = sd;
  sunLight.shadow.camera.top = sd;
  sunLight.shadow.camera.bottom = -sd;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Core Decoupled Event Bus + Device-Agnostic Input System + Audio + Save
  const bus = createEventBus();
  const inputSystem = createInputSystem(bus);
  const audio = new EngineAudio();
  const save = loadSave();

  loadingStatus.textContent = 'LOADING BLENDER 4.0 MODELS & C99 PBR MAPS...';
  const assets = await loadAllAssets((p, key) => {
    loadingBar.style.width = `${18 + Math.round(p * 64)}%`;
    loadingStatus.textContent = `LOADING ${key.toUpperCase()}...`;
  });

  loadingStatus.textContent = 'BAKING VOLUMETRIC SKY & RIVIERA BASIN...';
  loadingBar.style.width = '88%';

  const weather = buildAtmosphereAndVFX(scene, assets.textures.smoke);

  // PMREM Sky Reflections baked directly from our upgraded Rayleigh/Mie/Cumulus TSL shader!
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSkyUniforms = {
    uTopColor: uniform(new THREE.Color(0x11458a)),
    uMidColor: uniform(new THREE.Color(0x4584c7)),
    uHorizonColor: uniform(new THREE.Color(0xf4cfa0)),
    uCloudColor: uniform(new THREE.Color(0xfff6e5)),
    uCloudShadow: uniform(new THREE.Color(0x7c8ea8)),
    uSunDir: uniform(new THREE.Vector3(0.65, 0.35, -0.6).normalize()),
    uTime: uniform(0.0),
  };
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(60, 24, 14), createTSLSkyMaterial(envSkyUniforms)));
  const HDR_URLS = {
    golden: './hdr/golden_coast.hdr',
    noon: './hdr/noon_clear.hdr',
    alpine: './hdr/alpine_crisp.hdr',
    dusk: './hdr/amber_dusk.hdr',
  };
  const hdrCache = new Map();
  let envRT = null;
  let sunOffsetDir = new THREE.Vector3(0.6, 0.35, -0.6).normalize();

  function applyWeatherPreset(idx) {
    const p = WEATHER_PRESETS[idx % WEATHER_PRESETS.length];
    weather.setPreset(p);
    scene.fog.color.setHex(p.fogColor);
    scene.fog.density = p.fogDensity;
    sunLight.color.setHex(p.sunColor);
    sunLight.intensity = p.sunIntensity;
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;
    renderer.toneMappingExposure = p.exposure;

    sunOffsetDir.copy(p.sunPos).normalize();
    for (const u of [weather.skyUniforms, envSkyUniforms]) {
      u.uTopColor.value.setHex(p.skyTop);
      u.uMidColor.value.setHex(p.skyMid);
      u.uHorizonColor.value.setHex(p.skyHorizon);
      u.uCloudColor.value.setHex(p.cloudLight);
      u.uCloudShadow.value.setHex(p.cloudShadow);
      u.uSunDir.value.copy(sunOffsetDir);
    }

    // Use REAL CC0 Poly Haven Pure Sky HDRI when available (fallback to TSL dome while loading!)
    const hdrUrl = HDR_URLS[p.id];
    const applyHDR = (hdrTex) => {
      if (envRT) envRT.dispose();
      envRT = pmrem.fromEquirectangular(hdrTex);
      scene.environment = envRT.texture;
      scene.background = hdrTex;
      if (weather.skyDome) weather.skyDome.visible = false;
    };

    if (hdrUrl && hdrCache.has(p.id)) {
      applyHDR(hdrCache.get(p.id));
    } else {
      if (envRT) envRT.dispose();
      envRT = pmrem.fromScene(envScene, 0.025);
      scene.environment = envRT.texture;
      scene.background = null;
      if (weather.skyDome) weather.skyDome.visible = true;
      if (hdrUrl) {
        loadHDR(hdrUrl).then((tex) => {
          hdrCache.set(p.id, tex);
          if (weather.getPreset()?.id === p.id) applyHDR(tex);
        }).catch(() => {});
      }
    }
  }

  // --- Game Selection & Persistent State ---
  let mode = 'garage'; // 'garage' | 'playing' | 'paused' | 'finished' | 'perk' | 'pit'
  let selectedMode = MATCH_MODES.LOCKDOWN;
  let selectedRole = 'runner'; // 'runner' | 'police' | 'random'
  let selectedCarId = save.unlockedCars.includes('gt_coupe') ? 'gt_coupe' : save.unlockedCars[0];
  let selectedPaint = CAR_CATALOG[0].defaultPaint;
  let selectedTrackId = 'riviera';
  let selectedWeatherIdx = 0;
  let camMode = 0;
  let hitstopTimer = 0;
  let camBank = 0;
  let camLandThud = 0;
  let camPullback = 0;
  let wasAirborneCam = false;
  const nearMissCooldowns = new Map();

  // Lightweight drifting cloud puffs visible even when HDRI skybox is active
  const driftingClouds = new THREE.Group();
  const cloudPuffMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const cloudPuffGeo = new THREE.SphereGeometry(1, 7, 5);
  for (let i = 0; i < 18; i++) {
    const cg = new THREE.Group();
    const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.17;
    const rad = 260 + (i % 4) * 140;
    const cy = 145 + (i % 5) * 28;
    cg.position.set(Math.cos(ang) * rad, cy, Math.sin(ang) * rad);
    for (let j = 0; j < 3; j++) {
      const puff = new THREE.Mesh(cloudPuffGeo, cloudPuffMat);
      puff.position.set((j - 1) * 28, (j === 1 ? 6 : 0), (j % 2) * 10);
      puff.scale.set(42 + j * 10, 8 + (j === 1 ? 5 : 2), 24 + j * 6);
      cg.add(puff);
    }
    cg.userData = { speed: 2.8 + (i % 4) * 1.1, baseX: cg.position.x };
    driftingClouds.add(cg);
  }
  scene.add(driftingClouds);

  // World-space beacon pillar pointing players toward the active Contract objective
  const contractBeacon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 4.2, 85, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffcf24,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  contractBeacon.visible = false;
  scene.add(contractBeacon);

  let track = null;
  let trackWorld = null;
  let pursuit = null;
  let pursuitAI = null;
  let playerCar = null;
  let carState = null;
  let match = createMatchState(selectedMode, selectedRole);
  let econ = createEconomySession(save, match.playerRole);

  // Player Gadget Ammo & Timers
  let g1Charges = 2;
  let g1Max = 2;
  let g1Cooldown = 0;
  let g2Charges = 2;
  let g2Max = 2;
  let g2Cooldown = 0;

  // Stealth & Prison Buff tracking
  let bushHideTimer = 0;
  let bushIdleTime = 0;
  let prevSpotted = false;
  let prisonerBuff = { nitro: 0, shield: 0 };
  let spectateIdx = 0;
  let countdown = 0;
  let prevCountdownInt = 4;
  let hasPassedMidpoint = false;
  let raceTime = 0;
  let stats = { airTimeTotal: 0, driftMetersTotal: 0, smashed: 0, knockdowns: 0 };
  let elapsedTime = 0;
  let garageOrbitYaw = 0.72;
  let garageOrbitPitch = 0.19;
  let isDraggingGarage = false;
  let dragLastX = 0;
  let dragLastY = 0;
  let alarmSfxTimer = 0;
  let lastSurface = 'asphalt';

  // --- Wire EventBus -> Audio / Rumble / Popups ---
  bus.on('car:gearShift', () => inputSystem.rumble(0.18, 0.08, 45));
  bus.on('car:jump', () => audio.playNitroIgnite(1));
  bus.on('car:land', ({ airTime, isBarrel }) => {
    audio.playLanding(Math.min(1.0, Math.max(0.32, airTime * 0.6)));
    inputSystem.rumble(0.45, 0.2, 110);
    if (isBarrel) {
      carState.nitro = Math.min(1, carState.nitro + 0.36);
      spawnStuntPopup('BARREL ROLL! +36% NITRO', '#ffcf24', 1200);
      awardCredits(econ, 35);
    } else if (airTime > 0.35) {
      const gain = Math.min(0.45, airTime * 0.26);
      carState.nitro = Math.min(1, carState.nitro + gain);
      spawnStuntPopup(`AIRTIME ${airTime.toFixed(1)}s`, '#ffcf24', 1000);
      awardCredits(econ, 18);
    }
  });
  bus.on('car:wallHit', ({ impact }) => {
    audio.playBump(Math.min(1.0, impact / 28));
    inputSystem.rumble(Math.min(0.85, impact / 22), 0.3, 120);
  });
  bus.on('car:surfaceChanged', ({ to }) => {
    if (to === 'bush') audio.playBushRustle();
  });
  bus.on('economy:earned', ({ amount, reason }) => {
    if (amount >= 40) spawnStuntPopup(`+${amount} CR • ${reason}`, '#ffd426', 1100);
  });
  bus.on('perk:earned', ({ perk }) => {
    audio.playPerkChime();
    spawnStuntPopup(`PERK: ${perk.name}`, '#42f0ff', 1400);
  });

  // --- Player Specs Helper (Car + Permanent Garage Ranks + Mid-Round Perks!) ---
  function getPlayerSpecs() {
    const carSpec = CAR_CATALOG.find((c) => c.id === selectedCarId) || CAR_CATALOG[0];
    const r = save.ranks;
    return {
      speedScale: 0.94 + (carSpec.stats.speed - 80) * 0.0048 + r.engine * 0.025,
      accelScale: 0.94 + (carSpec.stats.accel - 80) * 0.0052 + r.engine * 0.032,
      handleScale: 0.95 + (carSpec.stats.handling - 80) * 0.0045 + r.grip * 0.032,
      nitroEff: Math.max(0.65, 1.0 - (carSpec.stats.nitro - 80) * 0.006 - r.nitro * 0.045),
      offroadBonus: (match.mods.offroadBonus || 0) + r.grip * 0.04,
      driftNitroBonus: (match.mods.driftNitroBonus || 0) + r.nitro * 0.05,
    };
  }

  function buildPlayerCarMesh() {
    if (playerCar) {
      scene.remove(playerCar.root);
      disposeObjectTree(playerCar.root);
    }
    const isPol = mode !== 'garage' && match.playerRole === 'police';
    const spec = CAR_CATALOG.find((c) => c.id === selectedCarId) || CAR_CATALOG[0];
    const src = isPol
      ? (assets.models.car_police_interceptor || assets.models[spec.modelKey] || assets.models.car_muscle_rs)
      : (assets.models[spec.modelKey] || assets.models.car_gt_coupe);
    playerCar = buildPlayableCar(src, {
      paintColor: selectedPaint,
      caliperColor: isPol ? 0x1888ff : spec.caliper,
      isPlayer: true,
      isPolice: isPol,
      iceTextures: assets.textures.iceCrystal,
    });
    scene.add(playerCar.root);
  }

  function placeCarAtStart() {
    if (!track) return;
    const isPol = match.playerRole === 'police' && match.gameMode === MATCH_MODES.LOCKDOWN;
    const sIdx = isPol ? 46 : 0;
    const s0 = track.samples[sIdx];
    const yaw0 = Math.atan2(s0.tangent.x, s0.tangent.z);
    const spawn = new THREE.Vector3(s0.point.x, s0.point.y + 0.10, s0.point.z);
    carState = createVehicleState(spawn, yaw0);
    carState.t = s0.t;
    carState.prevT = s0.t;
    hasPassedMidpoint = false;
    bushHideTimer = 0;
    bushIdleTime = 0;
    prevSpotted = false;
    prisonerBuff = { nitro: 0, shield: 0 };
    if (playerCar) {
      playerCar.root.position.copy(carState.pos);
      playerCar.root.rotation.y = carState.yaw;
      playerCar.setLights(true);
      playerCar.setFrozen(false);
      playerCar.setGhost(false, 0);
      playerCar.setEmpGlow(0, false, 0);
    }
  }

  function rebuildWorld(trackId) {
    selectedTrackId = trackId;
    if (trackWorld) {
      scene.remove(trackWorld.group);
      disposeObjectTree(trackWorld.group);
    }
    if (pursuitAI) {
      scene.remove(pursuitAI.group);
      disposeObjectTree(pursuitAI.group);
    }
    if (pursuit) pursuit.resetAll();

    track = createTrackRuntime(trackId);
    trackWorld = buildTrackWorld(track, assets);
    // CRITICAL: link ramps directly so vehicleSim triggers jumps & barrel rolls!
    track.ramps = trackWorld.ramps;
    scene.add(trackWorld.group);

    pursuit = createPursuitSystem(scene, track, weather);
    pursuitAI = buildPursuitAI(track, assets.models, assets.textures.iceCrystal, {
      playerRole: match.playerRole,
      gameMode: match.gameMode,
    });
    scene.add(pursuitAI.group);

    rapierWorld.resetWorld();
    trackWorld.destructibles.forEach((d) => {
      d.alive = true; d.timer = 0; d.rapierDriven = false;
      d.mesh.position.copy(d.homePos);
      d.mesh.rotation.set(0, 0, 0);
    });

    placeCarAtStart();
  }

  // Initial Load
  rebuildWorld('riviera');
  buildPlayerCarMesh();
  applyWeatherPreset(0);

  // --- Touch Provider plugged cleanly into InputSystem Hub! ---
  const touchCtrl = createTouchControls({
    wheelWrap: $id('steer-wheel-wrap'),
    wheelDisc: $id('steer-wheel-disc'),
    steerDegEl: $id('steer-deg'),
    sliderWrap: $id('steer-slider-wrap'),
    sliderThumb: $id('steer-slider-thumb'),
    btnsWrap: $id('steer-btns-wrap'),
    btnLeft: $id('btn-touch-left'),
    btnRight: $id('btn-touch-right'),
    btnGas: $id('btn-gas'),
    btnBrake: $id('btn-brake'),
    btnDrift: btnTouchDrift,
    btnNitro: btnTouchNitro,
    btnGadget1,
    btnGadget2,
    btnLights,
    btnEscapeGate,
    btnPitShop,
  }, {
    onFirstInteract: () => { audio.init(); audio.resume(); },
  });
  inputSystem.registerProvider(touchCtrl);

  function syncSteerLabel() {
    const lbl = STEER_MODE_LABELS[touchCtrl.getMode()] || 'WHEEL';
    if (btnHudSteer) btnHudSteer.textContent = lbl;
    if (btnPauseSteer) btnPauseSteer.textContent = `STEER: ${lbl}`;
  }
  syncSteerLabel();

  // --- Sector-4 Prison Interactive Overlay ---
  const prisonOverlay = createPrisonOverlay({
    containerEl: prisonOverlayEl,
    getCredits: () => save.credits,
    getRigCost: () => getRigCost(econ.rigLevel),
    getBuffSummary: () => {
      const parts = [];
      if (prisonerBuff.nitro) parts.push('+NITRO');
      if (prisonerBuff.shield) parts.push('+SHIELD');
      return parts.length ? `BUFFS: ${parts.join(' ')}` : 'NO BUFFS YET';
    },
    onBuyItem: (itemId) => handleShopBuy(itemId),
    onSpectateCycle: (dir) => {
      const all = [...(pursuitAI?.aiRunners || []).filter((r) => !r.jailed), ...(pursuitAI?.policeUnits || [])];
      if (!all.length) return;
      spectateIdx = (spectateIdx + dir + all.length) % all.length;
    },
    onTaskReward: (taskId, info) => {
      audio.playPerkChime();
      awardCredits(econ, info.cr || 45);
      bus.emit('prison:taskDone', { taskId, cr: info.cr || 45 });
      if (taskId === 'solo_buff') {
        prisonerBuff.nitro = 1;
        prisonerBuff.shield = 1;
        spawnStuntPopup(info.label, '#28ff99', 1400);
      } else if (taskId === 'radar') {
        match.radarJamTimer = 8.0;
        spawnStuntPopup('PATROL RADAR SCRAMBLED! (8s)', '#42f0ff', 1300);
      } else if (taskId === 'emp') {
        match.empCoilDrainTimer = 15.0;
        spawnStuntPopup('EMP COILS DRAINED! (+2s)', '#ffcf24', 1300);
      } else if (taskId === 'cryo') {
        (pursuitAI?.aiRunners || []).forEach((r) => { r.cryoCharges = Math.min(3, r.cryoCharges + 1); r.cryoCooldown = 0; });
        spawnStuntPopup('ALLY FREEZERS CHARGED!', '#7ef0ff', 1300);
      }
    },
  });

  // --- Tactical Shop / Pit Bay Purchase Logic ---
  function handleShopBuy(itemId) {
    if (itemId === 'rig_upgrade') {
      const cost = getRigCost(econ.rigLevel);
      if (spendCredits(econ, cost)) {
        econ.rigLevel += 1;
        audio.playPerkChime();
        spawnStuntPopup(`COIN RIG MK.${econ.rigLevel}!`, '#ffd426', 1200);
      } else {
        spawnStuntPopup('NOT ENOUGH CR', '#ff3b5c', 900);
      }
      renderPitShop();
      return;
    }
    const item = MATCH_SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item) return;
    if (!spendCredits(econ, item.cost)) {
      spawnStuntPopup('NOT ENOUGH CR', '#ff3b5c', 900);
      return;
    }
    audio.playCoinTick();
    bus.emit('economy:spent', { amount: item.cost, itemId });
    if (itemId === 'nitro_pack') {
      carState.nitro = Math.min(1, carState.nitro + 0.75);
      spawnStuntPopup('NITRO REFILLED +75%', '#00b8ff', 1000);
    } else if (itemId === 'gadget_refill') {
      g1Charges = Math.min(g1Max + 1, g1Charges + 1);
      g1Cooldown = 0;
      spawnStuntPopup('GADGET +1 CHARGE', '#7ef0ff', 1000);
    } else if (itemId === 'emp_shield') {
      carState.empShieldTimer = 4.0;
      prisonerBuff.shield = 1;
      spawnStuntPopup('EMP SHIELD READY!', '#28ff99', 1000);
    } else if (itemId === 'repair') {
      carState.spikeTimer = 0;
      carState.frozenTimer = 0;
      g2Cooldown = 0;
      spawnStuntPopup('CHASSIS REPAIRED!', '#ffffff', 950);
    }
    renderPitShop();
  }

  function renderPitShop() {
    if (!pitShopList) return;
    if (pitCreditsEl) pitCreditsEl.textContent = `${save.credits} CR`;
    const rigCost = getRigCost(econ.rigLevel);
    const items = MATCH_SHOP_ITEMS.filter((it) => it.roles.includes(match.playerRole));
    pitShopList.innerHTML = items.map((it) => {
      const c = it.id === 'rig_upgrade' ? rigCost : it.cost;
      const disabled = !Number.isFinite(c) || save.credits < c;
      return `
        <button type="button" class="assist-card" data-pit="${it.id}" ${disabled ? 'disabled' : ''}>
          <strong>${it.name}</strong>
          <span>${it.desc}</span>
          <small>${Number.isFinite(c) ? `${c} CR` : 'MAX'}</small>
        </button>
      `;
    }).join('');
    pitShopList.querySelectorAll('[data-pit]').forEach((btn) => {
      btn.addEventListener('click', () => handleShopBuy(btn.dataset.pit));
    });
  }

  // --- Gameplay Action Triggers (Device-Agnostic: Keyboard / Gamepad / Touch!) ---
  function triggerNitro() {
    if (mode !== 'playing' || carState.jailed || carState.frozenTimer > 0) return;
    if (carState.nitro < 0.08) return;
    audio.init(); audio.resume();
    if (carState.nitroTier === 0) {
      if (carState.nitro >= 0.96) {
        carState.nitroTier = 3;
        carState.shake = Math.max(carState.shake, 0.34);
        audio.playNitroIgnite(3);
        inputSystem.rumble(0.75, 0.4, 220);
        spawnStuntPopup('SHOCKWAVE!', '#ff3366', 1100);
      } else {
        carState.nitroTier = 1;
        carState.nitroWindowTimer = 0;
        audio.playNitroIgnite(1);
        inputSystem.rumble(0.32, 0.16, 110);
      }
    } else if (carState.nitroTier === 1 && carState.nitroWindowTimer >= 0.22 && carState.nitroWindowTimer <= 1.05) {
      carState.nitroTier = 2;
      carState.shake = Math.max(carState.shake, 0.22);
      audio.playNitroIgnite(2);
      inputSystem.rumble(0.55, 0.28, 160);
      spawnStuntPopup('PERFECT NITRO!', '#18a8ff', 1000);
    } else {
      carState.nitroTier = 0;
    }
  }

  function triggerGadget1() {
    if (mode !== 'playing' || carState.jailed || carState.frozenTimer > 0) return;
    if (g1Charges <= 0 || g1Cooldown > 0) return;

    if (match.playerRole === 'runner') {
      // CRYO FREEZER: freezes Police within 24m (+ perk bonus!) & breaks active EMP tether!
      g1Charges -= 1;
      const cdBase = 16 * (1 + (match.mods.cryoCd || 0)) * (1 - save.ranks.gadget * 0.04);
      g1Cooldown = Math.max(7, cdBase);
      const range = 25 + (match.mods.cryoRange || 0);
      pursuit.triggerCryoVisual(carState.pos);
      audio.playCryoFreeze();
      inputSystem.rumble(0.6, 0.35, 160);

      let hitAny = false;
      for (const cop of pursuitAI.policeUnits) {
        if (Math.hypot(cop.pos.x - carState.pos.x, cop.pos.z - carState.pos.z) <= range) {
          cop.frozenTimer = Math.max(2.6, 4.5 * (1 - (match.mods.freezeResist || 0)));
          cop.speed *= 0.28;
          hitAny = true;
          match.freezesCount += 1;
          awardCredits(econ, 75);
          bus.emit('pursuit:freeze', { attackerId: 'player', targetId: cop.id, duration: cop.frozenTimer });
          if (pursuit.emp.active && pursuit.emp.copId === cop.id) {
            pursuit.clearEmp();
            awardCredits(econ, 60);
            spawnStuntPopup('TETHER BROKEN +60 CR!', '#28ff99', 1200);
          }
        }
      }
      spawnStuntPopup(hitAny ? 'POLICE FROZEN! +75 CR' : 'CRYO PULSE', '#7ef0ff', 1050);
    } else {
      // POLICE EMP CHARGE: starts 8s continuous electro-shock tether against closest target!
      if (pursuit.emp.active && pursuit.emp.copId === 'player') return;
      const empRange = 38 + (match.mods.empRange || 0) + save.ranks.gadget * 1.5;
      let best = null;
      let bestDist = empRange;
      for (const r of pursuitAI.aiRunners) {
        if (r.jailed || r.ghostTimer > 0) continue;
        const d = Math.hypot(r.pos.x - carState.pos.x, r.pos.z - carState.pos.z);
        if (d < bestDist && track.hasLineOfSight(carState.pos.x, carState.pos.z, r.pos.x, r.pos.z)) {
          bestDist = d; best = r;
        }
      }
      if (!best) {
        spawnStuntPopup('NO TARGET IN EMP RANGE', '#ff8c33', 900);
        return;
      }
      g1Charges -= 1;
      g1Cooldown = Math.max(12, 22 * (1 + (match.mods.gadgetCd || 0)));
      pursuit.emp.active = true;
      pursuit.emp.copId = 'player';
      pursuit.emp.targetId = best.id;
      pursuit.emp.progress = 0;
      pursuit.emp.duration = getEmpLockDuration(match, 0);
      pursuit.emp.losGrace = 0;
      audio.playLightsClick();
      spawnStuntPopup(`EMP LOCKING ${best.name}!`, '#54f0ff', 1100);
      bus.emit('pursuit:empStart', { copId: 'player', targetId: best.id, duration: pursuit.emp.duration });
    }
  }

  function triggerGadget2() {
    if (mode !== 'playing' || carState.jailed || carState.frozenTimer > 0) return;
    if (g2Charges <= 0 || g2Cooldown > 0) return;
    g2Charges -= 1;
    g2Cooldown = Math.max(12, (match.playerRole === 'runner' ? 22 : 26) * (1 + (match.mods.gadgetCd || 0)));

    if (match.playerRole === 'runner') {
      // SMOKE DECOY: rolling cloud hiding blip for 3.5s!
      carState.smokeDecoyTimer = 3.5;
      for (let i = 0; i < 12; i++) {
        weather.emitSmoke(
          new THREE.Vector3(carState.pos.x + (Math.random() - 0.5) * 6, carState.pos.y + 0.8, carState.pos.z + (Math.random() - 0.5) * 6),
          (Math.random() - 0.5) * 4, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 4,
          0xd8d2c4, 3.2, 2.2, 5.4, 0.72
        );
      }
      audio.playBushRustle();
      spawnStuntPopup('SMOKE DECOY!', '#e6e8eb', 950);
    } else {
      // POLICE THERMAL RADAR SWEEP: reveals bushed runners for 6s (+ perk)!
      const dur = 6.0 * (1 + (match.mods.radarBonus || 0));
      pursuit.triggerRadarVisual(carState.pos, dur);
      audio.playChime(920, 0.25);
      spawnStuntPopup(`RADAR SWEEP (${dur.toFixed(1)}s)`, '#ff9922', 1100);
      bus.emit('pursuit:radarSweep', { originCopId: 'player' });
    }
  }

  function triggerLights() {
    if (!carState || mode !== 'playing') return;
    carState.lightsOn = !carState.lightsOn;
    playerCar?.setLights(carState.lightsOn);
    audio.playLightsClick();
    if (btnLights) {
      btnLights.classList.toggle('on', carState.lightsOn);
      btnLights.classList.toggle('off', !carState.lightsOn);
    }
    spawnStuntPopup(carState.lightsOn ? 'HEADLIGHTS ON' : 'STEALTH LIGHTS OFF', carState.lightsOn ? '#fff2b0' : '#42ff88', 800);
  }

  function tryStartPrisonEscape() {
    if (mode !== 'playing' || match.playerRole !== 'runner' || carState.jailed) return;
    const anyJailed = pursuitAI.aiRunners.some((r) => r.jailed);
    if (!anyJailed) return;
    const d = Math.hypot(carState.pos.x - track.prison.escapeZonePos.x, carState.pos.z - track.prison.escapeZonePos.z);
    if (d <= track.prison.escapeRadius + 2 && !match.escapeActive) {
      match.escapeActive = true;
      match.escapeProgress = 0;
      match.escapeLeaveGrace = 0;
      match.escapeActorId = 'player';
      audio.playPrisonAlarm();
      spawnStuntPopup('ALARM! HOLD RING 10s!', '#ff9912', 1500);
      bus.emit('prison:escapeStart', { actorId: 'player' });
    }
  }

  function arrestRunner(runnerObj, copId) {
    if (runnerObj.jailed) return;
    runnerObj.jailed = true;
    runnerObj.speed = 0;
    runnerObj.vx = 0;
    runnerObj.vz = 0;
    match.arrestsCount += 1;
    pursuit.clearEmp();
    audio.playEmpShock();
    inputSystem.rumble(0.95, 0.7, 320);
    weather.emitSparks(runnerObj.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 22, 0x54f0ff, 18);

    if (copId === 'player') {
      const bounty = Math.round(150 * (1 + (match.mods.bountyMult || 0)));
      awardCredits(econ, bounty);
      econ.arrestStacks += 1;
      save.stats.arrests += 1;
      persistSave(save);
      spawnStuntPopup(`ELECTRO-BUSTED! +${bounty} CR (+2/s)`, '#54f0ff', 1700);
      if (match.arrestsCount % 2 === 0) triggerPerkDraft();
    } else if (runnerObj.isPlayer) {
      carState.jailed = true;
      carState.hitStop = 0.25;
      carState.pos.copy(track.prison.jailSpawn);
      carState.yaw = 0;
      prisonOverlay.show();
      spawnStuntPopup('ELECTRO-SHOCKED! LOCKED IN SECTOR-4', '#ff2e58', 2200);
    }
    bus.emit('pursuit:arrest', { copId, targetId: runnerObj.id || 'player' });
  }

  function completeJailbreak(actorId) {
    match.escapeActive = false;
    match.escapeProgress = 0;
    match.gateOpenTimer = 9.0;
    track.prison.gateOpen = true;
    let freed = 0;

    if (carState.jailed) {
      carState.jailed = false;
      carState.pos.copy(track.prison.releasePos);
      carState.yaw = track.prison.releaseYaw;
      carState.vx = 0;
      carState.vz = 24;
      carState.ghostTimer = 3.5;
      if (prisonerBuff.nitro) carState.nitro = 1.0;
      if (prisonerBuff.shield) carState.empShieldTimer = 4.5;
      prisonerBuff = { nitro: 0, shield: 0 };
      prisonOverlay.hide();
      freed++;
      awardCredits(econ, 50);
    }

    pursuitAI.aiRunners.forEach((r, idx) => {
      if (!r.jailed) return;
      r.jailed = false;
      r.pos.set(track.prison.releasePos.x + (idx % 3 - 1) * 4.5, track.prison.releasePos.y, track.prison.releasePos.z + 3);
      r.yaw = 0;
      r.speed = 24;
      r.ghostTimer = 3.5;
      freed++;
    });

    match.rescuesCount += freed;
    audio.playPerkChime();
    audio.playNitroIgnite(3);
    if (actorId === 'player') {
      match.escapesCount += 1;
      save.stats.escapes += 1;
      awardCredits(econ, 180);
      carState.nitro = Math.min(1, carState.nitro + 0.50);
      spawnStuntPopup(`PRISON BREAK! +180 CR (${freed} FREED)`, '#28ff99', 2000);
      triggerPerkDraft();
    } else {
      spawnStuntPopup(`JAILBREAK! ${freed} FREED!`, '#28ff99', 1800);
    }
    bus.emit('prison:escapeDone', { actorId, freedCount: freed });
  }

  function triggerPerkDraft() {
    const choices = drawPerkChoices(match);
    if (!choices.length || !perkModal || !perkChoicesEl) return;
    mode = 'perk';
    match.perkOfferOpen = true;
    match.perkChoices = choices;
    perkModal.classList.remove('hidden');
    perkChoicesEl.innerHTML = choices.map((pk, idx) => `
      <button type="button" class="perk-card" data-pidx="${idx}">
        <small>PERK ${idx + 1}</small>
        <strong>${pk.name}</strong>
        <span>${pk.desc}</span>
      </button>
    `).join('');
    perkChoicesEl.querySelectorAll('[data-pidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = choices[Number(btn.dataset.pidx)];
        applyPerk(match, chosen);
        bus.emit('perk:earned', { perk: chosen });
        perkModal.classList.add('hidden');
        mode = 'playing';
      });
    });
  }

  // Subscribe semantic actions from InputSystem Hub (handles Keyboard + Gamepad + Touch uniformly!)
  inputSystem.onAction('nitro', () => triggerNitro());
  inputSystem.onAction('gadget1', () => triggerGadget1());
  inputSystem.onAction('gadget2', () => triggerGadget2());
  inputSystem.onAction('lights', () => triggerLights());
  inputSystem.onAction('escape', () => tryStartPrisonEscape());
  inputSystem.onAction('pitShop', () => {
    if (mode === 'pit') {
      pitModal?.classList.add('hidden'); mode = 'playing'; return;
    }
    if (mode === 'playing') {
      const nearBay = track.serviceBays.some((b) => Math.hypot(carState.pos.x - b.x, carState.pos.z - b.z) < 16);
      if (nearBay || carState.jailed) {
        renderPitShop();
        pitModal?.classList.remove('hidden');
        mode = 'pit';
      }
    }
  });
  inputSystem.onAction('camCycle', () => { camMode = (camMode + 1) % CAMERA_MODES.length; if (btnHudCam) btnHudCam.textContent = CAMERA_MODES[camMode]; });
  inputSystem.onAction('weatherCycle', () => {
    selectedWeatherIdx = (selectedWeatherIdx + 1) % WEATHER_PRESETS.length;
    applyWeatherPreset(selectedWeatherIdx);
    renderGarageUI();
  });
  inputSystem.onAction('muteToggle', () => toggleMute());
  inputSystem.onAction('pause', () => {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame();
    else if (mode === 'pit') { pitModal?.classList.add('hidden'); mode = 'playing'; }
  });

  function toggleMute() {
    audio.init();
    const muted = audio.toggleMute();
    const txt = muted ? 'OFF' : 'ON';
    if (btnHudAudio) btnHudAudio.textContent = muted ? 'MUTED' : 'SFX';
    if (btnGarageAudio) btnGarageAudio.textContent = `SFX ${txt}`;
    if (btnPauseAudio) btnPauseAudio.textContent = `SFX ${txt}`;
  }

  function startSession(overrideMode = null) {
    audio.init(); audio.resume();
    if (overrideMode) selectedMode = overrideMode;
    match = createMatchState(selectedMode, selectedRole);
    econ = createEconomySession(save, match.playerRole);
    g1Max = 2 + (save.ranks.gadget >= 3 ? 1 : 0);
    g1Charges = match.playerRole === 'police' ? 3 : g1Max;
    g2Max = 2; g2Charges = 2;
    g1Cooldown = 0; g2Cooldown = 0;
    raceTime = 0;
    stats = { airTimeTotal: 0, driftMetersTotal: 0, smashed: 0, knockdowns: 0 };
    countdown = match.gameMode === MATCH_MODES.RACE ? 3.2 : 0;
    prevCountdownInt = 4;

    prisonOverlay.hide();
    prisonOverlay.reset();
    perkModal?.classList.add('hidden');
    pitModal?.classList.add('hidden');
    pauseModal?.classList.add('hidden');
    finishModal?.classList.add('hidden');
    garageScreen?.classList.add('hidden');
    hud?.classList.remove('hidden');

    mode = 'playing';
    rebuildWorld(selectedTrackId);
    buildPlayerCarMesh();
    placeCarAtStart();
    if (match.playerRole === 'police') {
      pursuitAI.policeUnits.forEach((c) => c.car.setSiren(true, elapsedTime));
    }
    hudRoleBadge.textContent = match.gameMode === MATCH_MODES.FREE_ROAM
      ? 'FREE ROAM' : (match.gameMode === MATCH_MODES.RACE ? 'RACE' : match.playerRole.toUpperCase());
    hudRoleBadge.className = `role-badge ${match.gameMode === MATCH_MODES.FREE_ROAM ? 'free' : (match.gameMode === MATCH_MODES.RACE ? 'race' : match.playerRole)}`;
    gadget1Label.textContent = match.playerRole === 'police' ? 'EMP CHARGE' : 'FREEZE';
    gadget2Label.textContent = match.playerRole === 'police' ? 'RADAR' : 'SMOKE';
    inputSystem.resetAll();
  }

  function pauseGame() {
    mode = 'paused';
    pauseTrackName.textContent = track.cfg.name;
    pauseModal?.classList.remove('hidden');
    inputSystem.resetAll();
  }

  function resumeGame() {
    pauseModal?.classList.add('hidden');
    mode = 'playing';
    inputSystem.resetAll();
  }

  function openGarage() {
    mode = 'garage';
    prisonOverlay.hide();
    perkModal?.classList.add('hidden');
    pitModal?.classList.add('hidden');
    pauseModal?.classList.add('hidden');
    finishModal?.classList.add('hidden');
    hud?.classList.add('hidden');
    garageScreen?.classList.remove('hidden');
    pursuit.resetAll();
    buildPlayerCarMesh();
    placeCarAtStart();
    renderGarageUI();
    audio.stop();
  }

  function showFinishModal(headline, isWin) {
    mode = 'finished';
    match.phase = 'ended';
    prisonOverlay.hide();
    hud?.classList.add('hidden');
    finishModal?.classList.remove('hidden');
    if (isWin) { save.stats.wins += 1; awardCredits(econ, 220); }
    else awardCredits(econ, 85);

    finishKicker.textContent = headline;
    finishPosEl.textContent = isWin ? '1' : '2';
    finishOrdEl.textContent = ordinal(isWin ? 1 : 2);
    finishTrackEl.textContent = track.cfg.name;
    finishTimeEl.textContent = formatTimeMs(match.elapsed);
    $id('fin-stat-1-lbl').textContent = match.playerRole === 'police' ? 'ARRESTS' : 'RESCUES';
    $id('fin-stat-1').textContent = String(match.playerRole === 'police' ? match.arrestsCount : match.rescuesCount);
    $id('fin-stat-2-lbl').textContent = 'FREEZES';
    $id('fin-stat-2').textContent = String(match.freezesCount);
    $id('fin-stat-3-lbl').textContent = 'DRIFT';
    $id('fin-stat-3').textContent = `${Math.round(stats.driftMetersTotal)}m`;
    $id('fin-stat-4-lbl').textContent = 'EARNED';
    $id('fin-stat-4').textContent = `+${econ.matchEarned} CR`;
    finishObjectivesEl.innerHTML = match.activePerks.map((p) => `<span class="obj-chip done">${p.name}</span>`).join('');
  }

  // --- Garage UI Rendering ---
  function renderGarageUI() {
    if (garageCreditsEl) garageCreditsEl.textContent = `${save.credits} CR`;
    if (modeSelectorEl) {
      modeSelectorEl.innerHTML = [
        ['lockdown', 'LOCKDOWN'],
        ['free_roam', 'FREE ROAM'],
        ['race', 'RACE'],
      ].map(([id, lbl]) => `<button type="button" data-mode="${id}" class="mode-btn ${selectedMode === id ? 'active' : ''}">${lbl}</button>`).join('');
      modeSelectorEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => { selectedMode = b.dataset.mode; renderGarageUI(); });
      });
    }
    if (roleSelectorEl) {
      roleSelectorEl.classList.toggle('hidden', selectedMode !== MATCH_MODES.LOCKDOWN);
      roleSelectorEl.innerHTML = ['runner', 'police', 'random']
        .map((r) => `<button type="button" data-role="${r}" class="role-btn ${selectedRole === r ? 'active' : ''}">${r.toUpperCase()}</button>`).join('');
      roleSelectorEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => { selectedRole = b.dataset.role; renderGarageUI(); });
      });
    }
    if (carSelectorEl) {
      carSelectorEl.innerHTML = CAR_CATALOG.map((c) => {
        const unlocked = save.unlockedCars.includes(c.id);
        const cost = CAR_UNLOCK_COSTS[c.id] || 0;
        return `<button type="button" data-car="${c.id}" class="car-card ${selectedCarId === c.id ? 'active' : ''} ${unlocked ? '' : 'locked'}">
          <span class="car-card-name">${c.name}</span><small class="car-card-tag">${unlocked ? (selectedCarId === c.id ? 'EQUIPPED' : 'OWNED') : `${cost} CR`}</small>
        </button>`;
      }).join('');
      carSelectorEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          const cid = b.dataset.car;
          if (!save.unlockedCars.includes(cid)) {
            const cost = CAR_UNLOCK_COSTS[cid] || 1500;
            if (save.credits >= cost) {
              save.credits -= cost;
              save.unlockedCars.push(cid);
              persistSave(save);
              audio.playPerkChime();
            } else return;
          }
          selectedCarId = cid;
          const spec = CAR_CATALOG.find((x) => x.id === cid);
          selectedPaint = spec.defaultPaint;
          buildPlayerCarMesh();
          placeCarAtStart();
          renderGarageUI();
        });
      });
    }
    const spec = CAR_CATALOG.find((c) => c.id === selectedCarId) || CAR_CATALOG[0];
    showroomCarTag.textContent = spec.tag;
    showroomCarName.textContent = spec.name;
    $id('stat-speed').style.width = `${Math.min(100, spec.stats.speed + save.ranks.engine * 2)}%`;
    $id('stat-speed-val').textContent = String(spec.stats.speed + save.ranks.engine * 2);
    $id('stat-accel').style.width = `${Math.min(100, spec.stats.accel + save.ranks.engine * 2)}%`;
    $id('stat-accel-val').textContent = String(spec.stats.accel + save.ranks.engine * 2);
    $id('stat-handling').style.width = `${Math.min(100, spec.stats.handling + save.ranks.grip * 2)}%`;
    $id('stat-handling-val').textContent = String(spec.stats.handling + save.ranks.grip * 2);
    $id('stat-nitro').style.width = `${Math.min(100, spec.stats.nitro + save.ranks.nitro * 2)}%`;
    $id('stat-nitro-val').textContent = String(spec.stats.nitro + save.ranks.nitro * 2);

    if (tuneUpgradesEl) {
      tuneUpgradesEl.innerHTML = TUNE_UPGRADES.map((u) => {
        const rk = save.ranks[u.id] || 0;
        const c = getUpgradeCost(u, rk);
        return `<button type="button" data-upg="${u.id}" class="tune-btn" ${!Number.isFinite(c) || save.credits < c ? 'disabled' : ''}>
          <strong>${u.name.split(' ')[0]}</strong><small>LV ${rk}/${u.maxRank} • ${Number.isFinite(c) ? `${c}` : 'MAX'}</small>
        </button>`;
      }).join('');
      tuneUpgradesEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          const u = TUNE_UPGRADES.find((x) => x.id === b.dataset.upg);
          const c = getUpgradeCost(u, save.ranks[u.id] || 0);
          if (save.credits >= c && Number.isFinite(c)) {
            save.credits -= c;
            save.ranks[u.id] = (save.ranks[u.id] || 0) + 1;
            persistSave(save);
            audio.playPerkChime();
            renderGarageUI();
          }
        });
      });
    }
    if (paintSelectorEl) {
      paintSelectorEl.innerHTML = PAINT_SWATCHES.map((sw) =>
        `<button type="button" class="swatch-btn ${sw.hex === selectedPaint ? 'active' : ''}" data-hex="${sw.hex}" style="background:#${sw.hex.toString(16).padStart(6, '0')}" title="${sw.name}"></button>`
      ).join('');
      paintSelectorEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          selectedPaint = Number(b.dataset.hex);
          playerCar?.setPaint(selectedPaint);
          paintNameEl.textContent = PAINT_SWATCHES.find((s) => s.hex === selectedPaint)?.name || 'CUSTOM';
          renderGarageUI();
        });
      });
    }
    if (trackSelectorEl) {
      trackSelectorEl.innerHTML = Object.values(TRACK_CONFIGS).map((t) =>
        `<button type="button" data-tr="${t.id}" class="track-card ${selectedTrackId === t.id ? 'active' : ''}"><span class="track-card-name">${t.name}</span></button>`
      ).join('');
      trackSelectorEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          rebuildWorld(b.dataset.tr);
          renderGarageUI();
        });
      });
    }
    if (weatherSelectorEl) {
      weatherSelectorEl.innerHTML = WEATHER_PRESETS.map((w, idx) =>
        `<button type="button" data-wi="${idx}" class="weather-btn ${selectedWeatherIdx === idx ? 'active' : ''}">${w.name}</button>`
      ).join('');
      weatherSelectorEl.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          selectedWeatherIdx = Number(b.dataset.wi);
          applyWeatherPreset(selectedWeatherIdx);
          renderGarageUI();
        });
      });
    }
    if (btnStartRace) {
      btnStartRace.querySelector('span').textContent = selectedMode === MATCH_MODES.LOCKDOWN
        ? `PLAY LOCKDOWN (${selectedRole.toUpperCase()})`
        : selectedMode === MATCH_MODES.FREE_ROAM ? 'ENTER FREE ROAM' : 'PLAY RACE';
    }
  }
  renderGarageUI();

  // Bind UI Buttons cleanly
  btnStartRace?.addEventListener('click', () => startSession(selectedMode));
  btnFreeRoam?.addEventListener('click', () => startSession(MATCH_MODES.FREE_ROAM));
  btnPause?.addEventListener('click', pauseGame);
  btnHudCam?.addEventListener('click', () => { camMode = (camMode + 1) % CAMERA_MODES.length; btnHudCam.textContent = CAMERA_MODES[camMode]; });
  btnHudSteer?.addEventListener('click', () => { touchCtrl.cycleMode(); syncSteerLabel(); });
  btnHudWeather?.addEventListener('click', () => { selectedWeatherIdx = (selectedWeatherIdx + 1) % WEATHER_PRESETS.length; applyWeatherPreset(selectedWeatherIdx); });
  btnHudAudio?.addEventListener('click', toggleMute);
  btnGarageAudio?.addEventListener('click', toggleMute);
  btnPitClose?.addEventListener('click', () => { pitModal?.classList.add('hidden'); mode = 'playing'; });
  $id('btn-pause-resume')?.addEventListener('click', resumeGame);
  $id('btn-pause-restart')?.addEventListener('click', () => startSession(selectedMode));
  $id('btn-pause-garage')?.addEventListener('click', openGarage);
  $id('btn-pause-steer')?.addEventListener('click', () => { touchCtrl.cycleMode(); syncSteerLabel(); });
  $id('btn-pause-audio')?.addEventListener('click', toggleMute);
  $id('btn-fin-retry')?.addEventListener('click', () => startSession(selectedMode));
  $id('btn-fin-next')?.addEventListener('click', () => {
    selectedTrackId = selectedTrackId === 'riviera' ? 'alpine' : 'riviera';
    startSession(selectedMode);
  });
  $id('btn-fin-garage')?.addEventListener('click', openGarage);

  // Garage orbit drag
  canvas.addEventListener('pointerdown', (e) => { if (mode === 'garage') { isDraggingGarage = true; dragLastX = e.clientX; dragLastY = e.clientY; } });
  window.addEventListener('pointermove', (e) => {
    if (!isDraggingGarage || mode !== 'garage') return;
    garageOrbitYaw -= (e.clientX - dragLastX) * 0.008;
    garageOrbitPitch = THREE.MathUtils.clamp(garageOrbitPitch + (e.clientY - dragLastY) * 0.005, 0.08, 0.52);
    dragLastX = e.clientX; dragLastY = e.clientY;
  });
  window.addEventListener('pointerup', () => { isDraggingGarage = false; });

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  // Hide loader -> show Garage!
  loadingBar.style.width = '100%';
  setTimeout(() => {
    loadingScreen?.classList.add('hidden');
    garageScreen?.classList.remove('hidden');
  }, 160);

  // --- Main Simulation Loop ---
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const tmpVec = new THREE.Vector3();
  let accumulator = 0;
  let lastFrameMs = performance.now();
  let fpsFrames = 0;
  let fpsTimer = 0;
  let lastInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  function stepFrameLogic(dt) {
    // Cooldowns & global timers
    if (g1Cooldown > 0) {
      g1Cooldown = Math.max(0, g1Cooldown - dt);
      if (g1Cooldown === 0 && g1Charges < g1Max) g1Charges += 1;
    }
    if (g2Cooldown > 0) {
      g2Cooldown = Math.max(0, g2Cooldown - dt);
      if (g2Cooldown === 0 && g2Charges < g2Max) g2Charges += 1;
    }
    if (match.radarJamTimer > 0) match.radarJamTimer = Math.max(0, match.radarJamTimer - dt);
    if (match.empCoilDrainTimer > 0) match.empCoilDrainTimer = Math.max(0, match.empCoilDrainTimer - dt);
    if (match.gateOpenTimer > 0) {
      match.gateOpenTimer = Math.max(0, match.gateOpenTimer - dt);
      if (match.gateOpenTimer === 0) track.prison.gateOpen = false;
    }

    // Player Physics ONLY is sub-stepped at 120Hz (max 4 steps — eliminates the 8x-per-frame AI/collision death spiral!)
    const canDrive = mode === 'playing' && !(match.gameMode === MATCH_MODES.RACE && countdown > 0);
    if (canDrive && !carState.jailed) {
      const pSpecs = getPlayerSpecs();
      const subSteps = Math.min(4, Math.max(1, Math.ceil(dt / FIXED_DT)));
      const subDt = dt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        stepVehiclePhysics(carState, lastInput, subDt, track, pSpecs, {
          onGearShift: (from, to) => bus.emit('car:gearShift', { from, to }),
          onJump: (isBarrel) => bus.emit('car:jump', { isBarrel }),
          onLand: (airTime, isBarrel) => bus.emit('car:land', { airTime, isBarrel }),
          onWallHit: (impact) => bus.emit('car:wallHit', { impact }),
          onDrift: (dm, amt, dustColor) => {
            stats.driftMetersTotal += dm;
            if (match.activeContract?.type === 'drift_zone' && !match.activeContract.completed) {
              advanceContract(match, 'drift_zone', dm);
            }
            carState.skidAccum += subDt;
            if (carState.skidAccum >= 0.036) {
              carState.skidAccum = 0;
              registerComboEvent(econ, 'drift', 12);
              const nFx = Math.sin(carState.yaw), nFz = Math.cos(carState.yaw);
              const nRx = Math.cos(carState.yaw), nRz = -Math.sin(carState.yaw);
              for (const side of [-0.94, 0.94]) {
                const sx = carState.pos.x - nFx * 1.42 + nRx * side;
                const sz = carState.pos.z - nFz * 1.42 + nRz * side;
                weather.stampSkid(sx, carState.pos.y - 0.02, sz, carState.yaw);
                weather.emitSmoke(tmpVec.set(sx, carState.pos.y + 0.25, sz), (Math.random() - 0.5) * 2.2, 1.0 + Math.random(), (Math.random() - 0.5) * 2.2, dustColor, 1.4 + amt * 0.8);
              }
            }
          },
        });
      }
      if (carState.surface !== lastSurface) {
        bus.emit('car:surfaceChanged', { from: lastSurface, to: carState.surface });
        lastSurface = carState.surface;
      }
    }

    // Track Race Lap Progress (only in Race mode)
    if (match.gameMode === MATCH_MODES.RACE && canDrive) {
      raceTime += dt;
      const rq = track.queryRoad(carState.pos.x, carState.pos.z);
      carState.prevT = carState.t;
      carState.t = rq.t;
      if (carState.t > 0.38 && carState.t < 0.65) hasPassedMidpoint = true;
      if (hasPassedMidpoint && carState.t < carState.prevT - 0.55) {
        hasPassedMidpoint = false;
        carState.lap += 1;
        awardCredits(econ, 120);
        if (carState.lap > TOTAL_LAPS) {
          showFinishModal('RACE COMPLETE', true);
          return;
        }
        spawnStuntPopup(`LAP ${carState.lap}/${TOTAL_LAPS} (+120 CR)`, '#ffcf24', 1400);
      }
    }

    // Collectible Sparse Nitro Bottles
    for (const nb of trackWorld.animated.nitroBottles) {
      if (!nb.active) { nb.respawn -= dt; if (nb.respawn <= 0) { nb.active = true; nb.mesh.visible = true; } continue; }
      if (!carState.jailed && Math.hypot(carState.pos.x - nb.mesh.position.x, carState.pos.z - nb.mesh.position.z) < 2.8) {
        nb.active = false; nb.respawn = 16; nb.mesh.visible = false;
        carState.nitro = Math.min(1, carState.nitro + nb.value);
        spawnStuntPopup(nb.value >= 0.45 ? 'GOLD NITRO +48%' : 'NITRO +24%', nb.value >= 0.45 ? '#ffcf24' : '#00b8ff', 900);
        audio.playPickup(nb.value >= 0.45);
      }
    }

    // Destructibles (Rapier3D WASM physics!)
    for (const d of trackWorld.destructibles) {
      if (d.alive && !carState.jailed && !carState.airborne && Math.hypot(carState.pos.x - d.mesh.position.x, carState.pos.z - d.mesh.position.z) < 2.4 && carState.speed > 5) {
        d.alive = false;
        const isBarrel = Boolean(d.isBarrel);
        const mass = isBarrel ? 4.5 : 1.4;
        const imp = new THREE.Vector3(carState.vx * mass * 0.5, (9 + carState.speed * 0.14) * mass * 0.5, carState.vz * mass * 0.5);
        const trq = new THREE.Vector3((Math.random() - 0.5) * 10 * mass, (Math.random() - 0.5) * 8 * mass, (Math.random() - 0.5) * 10 * mass);
        d.rapierDriven = rapierWorld.spawnDebrisBody(d, imp, trq, carState.pos.y - 0.12);
        stats.smashed += 1;
        carState.nitro = Math.min(1, carState.nitro + 0.12);
        registerComboEvent(econ, 'smash');
        if (match.activeContract?.type === 'smash_spree') advanceContract(match, 'smash_spree', 1);
        addHeat(match, 2.5);
        audio.playSmash(isBarrel);
        awardCredits(econ, isBarrel ? 18 : 10);
      }
    }
    rapierWorld.step(dt);

    // Real Vehicle-to-Vehicle Collisions (Player <-> Police / Runners / Traffic & AI <-> Traffic)
    if (pursuitAI && mode === 'playing') {
      const activeCops = pursuitAI.policeUnits.filter((c) => c.active !== false);
      const aiList = [...activeCops, ...pursuitAI.aiRunners.filter((r) => !r.jailed)];
      const colEvents = resolveVehicleCollisions(carState, aiList, pursuitAI.traffic);
      for (const ev of colEvents) {
        if (ev.aType === 'player' || ev.bType === 'player') {
          const other = ev.aType === 'player' ? ev.b : ev.a;
          const impact = ev.impactSpeed || 0;
          if (impact > 4) {
            carState.shake = Math.min(1.0, carState.shake + Math.min(0.85, impact * 0.032));
            audio.playSmash(impact > 14);
            inputSystem.rumble(Math.min(0.9, impact * 0.04), 0.35, 130);
            weather.emitSmoke(tmpVec.set(ev.pos.x, ev.pos.y + 0.6, ev.pos.z), ev.nx * 5, 3.5, ev.nz * 5, 0xffd27a, 1.3);
          }
          if (ev.isTakedown && other && other.role === 'police') {
            carState.hitStop = Math.max(carState.hitStop || 0, 0.065);
            carState.nitro = Math.min(1, carState.nitro + 0.35);
            other.speed *= 0.25;
            other.frozenTimer = Math.max(other.frozenTimer || 0, 2.2);
            awardCredits(econ, 150);
            registerComboEvent(econ, 'takedown');
            addHeat(match, 12);
            spawnStuntPopup('TAKEDOWN! +150 CR', '#ffcf24', 1400);
          }
        }
      }

      // Near-Miss Detection (passing active traffic or police <5.8m at >110 km/h)
      if (!carState.jailed && carState.speed > 30.5) {
        for (const [k, cd] of nearMissCooldowns) {
          if (cd - dt <= 0) nearMissCooldowns.delete(k);
          else nearMissCooldowns.set(k, cd - dt);
        }
        const nearTargets = [...pursuitAI.traffic, ...activeCops];
        for (let i = 0; i < nearTargets.length; i++) {
          const tgt = nearTargets[i];
          const key = tgt.id || `tc_${i}`;
          if (nearMissCooldowns.has(key)) continue;
          const d = Math.hypot(tgt.pos.x - carState.pos.x, tgt.pos.z - carState.pos.z);
          if (d > 3.6 && d < 6.0) {
            nearMissCooldowns.set(key, 3.5);
            addNearMissNitro(carState, 0.14);
            registerComboEvent(econ, 'near_miss');
            awardCredits(econ, 25);
            addHeat(match, 1.8);
            spawnStuntPopup('NEAR MISS! +14% NITRO', '#42e8ff', 950);
          }
        }
      }
    }

    // Build player entity view for Pursuit AI & EMP system
    const playerEntity = {
      id: 'player',
      isPlayer: true,
      role: match.playerRole,
      pos: carState.pos,
      vx: carState.vx,
      vz: carState.vz,
      yaw: carState.yaw,
      speed: carState.speed,
      inBush: carState.inBush,
      lightsOn: carState.lightsOn,
      jailed: carState.jailed,
      ghostTimer: carState.ghostTimer,
      smokeDecoyTimer: carState.smokeDecoyTimer,
      spotted: false,
      frozenTimer: carState.frozenTimer,
    };

    // Smart Non-Cheating Pursuit AI Update
    pursuitAI.update({
      dt,
      time: elapsedTime,
      active: mode === 'playing',
      countdownActive: match.gameMode === MATCH_MODES.RACE && countdown > 0,
      match,
      pursuit,
      playerEntity,
      autoUpdateHeat: false,
      onRoadblockRequest: () => {
        spawnStuntPopup('ROADBLOCK AHEAD!', '#ff4b3a', 1600);
        audio.playPrisonAlarm();
      },
      onAiCryoUsed: (r) => {
        pursuit.triggerCryoVisual(r.pos);
        audio.playCryoFreeze();
        if (match.playerRole === 'police' && Math.hypot(carState.pos.x - r.pos.x, carState.pos.z - r.pos.z) < 25) {
          carState.frozenTimer = Math.max(2.6, 4.5 * (1 - (match.mods.freezeResist || 0)));
          pursuit.clearEmp();
          spawnStuntPopup(`${r.name} FROZE YOU!`, '#7ef0ff', 1400);
          inputSystem.rumble(0.75, 0.45, 220);
        } else {
          for (const cop of pursuitAI.policeUnits) {
            if (Math.hypot(cop.pos.x - r.pos.x, cop.pos.z - r.pos.z) < 25) {
              cop.frozenTimer = 4.5;
              if (pursuit.emp.active && pursuit.emp.copId === cop.id) pursuit.clearEmp();
            }
          }
        }
      },
      onAiPrisonAssist: (r) => {
        if (match.playerRole === 'runner') {
          match.empCoilDrainTimer = 10;
          spawnStuntPopup(`${r.name}: EMP COILS DRAINED!`, '#ffcf24', 1200);
        }
      },
    });

    // Stealth Bush Concealment Timer & Evade Bonus!
    if (match.playerRole === 'runner' && !carState.jailed) {
      if (carState.inBush && !playerEntity.spotted) {
        bushHideTimer += dt * (1 + (match.mods.hideSpeed || 0));
      } else if (!carState.inBush) {
        bushHideTimer = Math.max(0, bushHideTimer - dt * 1.4);
      }
      if (carState.inBush && carState.speed < 3.5) bushIdleTime += dt;
      else bushIdleTime = 0;

      if (prevSpotted && !playerEntity.spotted && bushHideTimer >= 1.8) {
        match.stealthEvades += 1;
        awardCredits(econ, 90);
        spawnStuntPopup('EVADED POLICE! +90 CR', '#42ff88', 1300);
      }
      prevSpotted = playerEntity.spotted;
    }

    // --- 8-Second EMP Tether Logic (Both Player Cop & AI Cop!) ---
    if (match.gameMode === MATCH_MODES.LOCKDOWN) {
      // AI Police initiates EMP when closing inside 34m
      if (!pursuit.emp.active) {
        for (const cop of pursuitAI.policeUnits) {
          if (cop.frozenTimer > 0 || cop.empCooldown > 0) continue;
          const candidates = [...pursuitAI.aiRunners];
          if (match.playerRole === 'runner') candidates.push(playerEntity);
          for (const tgt of candidates) {
            if (tgt.jailed || tgt.ghostTimer > 0 || tgt.inBush) continue;
            const d = Math.hypot(tgt.pos.x - cop.pos.x, tgt.pos.z - cop.pos.z);
            if (d < 34 && track.hasLineOfSight(cop.pos.x, cop.pos.z, tgt.pos.x, tgt.pos.z)) {
              cop.empCooldown = 18;
              pursuit.emp.active = true;
              pursuit.emp.copId = cop.id;
              pursuit.emp.targetId = tgt.id;
              pursuit.emp.progress = 0;
              pursuit.emp.duration = getEmpLockDuration(match, tgt.isPlayer ? (match.mods.empResist || 0) : 0);
              pursuit.emp.losGrace = 0;
              if (tgt.isPlayer) spawnStuntPopup('EMP LOCKED ON! BREAK RANGE / FREEZE!', '#ff3b5c', 1500);
              break;
            }
          }
          if (pursuit.emp.active) break;
        }
      }

      if (pursuit.emp.active) {
        const copObj = pursuit.emp.copId === 'player'
          ? playerEntity
          : pursuitAI.policeUnits.find((c) => c.id === pursuit.emp.copId);
        const tgtObj = pursuit.emp.targetId === 'player'
          ? playerEntity
          : pursuitAI.aiRunners.find((r) => r.id === pursuit.emp.targetId);

        if (!copObj || !tgtObj || tgtObj.jailed || copObj.frozenTimer > 0) {
          pursuit.clearEmp();
        } else {
          const dist = Math.hypot(tgtObj.pos.x - copObj.pos.x, tgtObj.pos.z - copObj.pos.z);
          const maxR = (pursuit.emp.copId === 'player' ? 44 + (match.mods.empRange || 0) : 42);
          const shieldBlock = tgtObj.isPlayer && carState.empShieldTimer > 0;
          const hiddenOk = tgtObj.inBush && dist > 14;
          const losOk = track.hasLineOfSight(copObj.pos.x, copObj.pos.z, tgtObj.pos.x, tgtObj.pos.z);

          if (dist > maxR || hiddenOk || !losOk) {
            pursuit.emp.losGrace += dt;
            if (pursuit.emp.losGrace > 1.4) {
              pursuit.clearEmp();
              if (tgtObj.isPlayer) {
                awardCredits(econ, 60);
                registerComboEvent(econ, 'emp_break');
                advanceContract(match, 'emp_escape', 1);
                spawnStuntPopup('EMP BROKEN! +60 CR', '#28ff99', 1100);
              }
            }
          } else {
            pursuit.emp.losGrace = 0;
            if (!shieldBlock) {
              pursuit.emp.progress += dt;
            }
            if (tgtObj.isPlayer) carState.empStutter = pursuit.emp.progress / pursuit.emp.duration;
          }

          pursuit.updateArcVisual(copObj.pos, tgtObj.pos, elapsedTime, pursuit.emp.progress / pursuit.emp.duration);
          if (pursuit.emp.progress >= pursuit.emp.duration) {
            arrestRunner(tgtObj, pursuit.emp.copId);
          }
        }
      } else {
        carState.empStutter = 0;
        pursuit.updateArcVisual(null, null, elapsedTime, 0);
      }

      // 10-Second Prison Liberation Ring Progress!
      const anyJailed = carState.jailed || pursuitAI.aiRunners.some((r) => r.jailed);
      if (anyJailed) {
        const freeList = [...pursuitAI.aiRunners.filter((r) => !r.jailed)];
        if (match.playerRole === 'runner' && !carState.jailed) freeList.push(playerEntity);
        const insideActor = freeList.find((a) =>
          Math.hypot(a.pos.x - track.prison.escapeZonePos.x, a.pos.z - track.prison.escapeZonePos.z) <= track.prison.escapeRadius
        );
        if (!match.escapeActive && insideActor && !insideActor.isPlayer) {
          match.escapeActive = true;
          match.escapeProgress = 0;
          match.escapeActorId = insideActor.id;
          audio.playPrisonAlarm();
          spawnStuntPopup(`${insideActor.name} BREACHING PRISON!`, '#ff9912', 1400);
        }
        if (match.escapeActive) {
          alarmSfxTimer -= dt;
          if (alarmSfxTimer <= 0) { alarmSfxTimer = 2.4; audio.playPrisonAlarm(); }
          const escDur = getEscapeDuration(match);
          if (insideActor) {
            match.escapeLeaveGrace = 0;
            match.escapeProgress += dt;
            if (match.escapeProgress >= escDur) {
              completeJailbreak(insideActor.isPlayer ? 'player' : insideActor.id);
            }
          } else {
            match.escapeLeaveGrace += dt;
            if (match.escapeLeaveGrace > 2.2) {
              match.escapeActive = false;
              match.escapeProgress = 0;
            }
          }
        }
      } else {
        match.escapeActive = false;
        match.escapeProgress = 0;
      }

      // Check Lockdown Win / Loss Conditions
      match.elapsed += dt;
      match.timeLeft = Math.max(0, LOCKDOWN_DURATION - match.elapsed);
      const totalRunnersFree = (match.playerRole === 'runner' && !carState.jailed ? 1 : 0) +
        pursuitAI.aiRunners.filter((r) => !r.jailed).length;
      if (totalRunnersFree === 0) {
        showFinishModal('ALL RUNNERS LOCKED DOWN', match.playerRole === 'police');
        return;
      }
      if (match.timeLeft <= 0) {
        showFinishModal('TIME EXPIRED — RUNNERS SURVIVED', match.playerRole === 'runner');
        return;
      }

      // Scheduled Mid-Round Perk Draft!
      if (match.elapsed >= match.nextPerkAt && !carState.jailed) {
        match.nextPerkAt += 95;
        triggerPerkDraft();
      }
    }

    // Balanced Coin Generator + Heat 1-5 + Combo + Live Contracts Tick!
    const nearestCopDist = pursuitAI.policeUnits.reduce(
      (minD, c) => (c.active === false ? minD : Math.min(minD, Math.hypot(c.pos.x - carState.pos.x, c.pos.z - carState.pos.z))),
      999
    );
    const freeRunnersNow = (match.playerRole === 'runner' && !carState.jailed ? 1 : 0) +
      pursuitAI.aiRunners.filter((r) => !r.jailed).length;
    const anyJailedNow = pursuitAI.aiRunners.some((r) => r.jailed) || carState.jailed;
    const nearPrisonIdle = match.playerRole === 'police' &&
      Math.hypot(carState.pos.x - track.prison.center.x, carState.pos.z - track.prison.center.z) < 42 &&
      !match.escapeActive;

    // Escalating Heat 1-5 + Live Rotating Contracts
    if (match.gameMode === MATCH_MODES.LOCKDOWN && !carState.jailed) {
      const hEvt = updateHeat(match, dt, {
        inChase: prevSpotted || nearestCopDist < 110,
        speedKmh: carState.speed * 3.6,
      });
      if (hEvt?.changed) {
        spawnStuntPopup(`HEAT ${hEvt.heatLevel}! ${hEvt.heatLevel >= 4 ? 'HELI DEPLOYED!' : 'REINFORCEMENTS!'}`, '#ff4b3a', 1500);
        audio.playPrisonAlarm();
      }
      if (pursuit.setHeliActive) pursuit.setHeliActive(Boolean(match.heliActive));

      // Auto-advance air_show & beacon-based contracts
      const ct = match.activeContract;
      if (ct && !ct.completed) {
        if (ct.type === 'air_show' && carState.airborne) {
          advanceContract(match, 'air_show', dt);
        } else if (ct.anchorX != null && ct.anchorZ != null) {
          const dAnchor = Math.hypot(carState.pos.x - ct.anchorX, carState.pos.z - ct.anchorZ);
          if (ct.type === 'speed_trap' && dAnchor < 22 && carState.speed * 3.6 >= 170) {
            advanceContract(match, 'speed_trap', 1);
          } else if (ct.type === 'cash_drop' && dAnchor < 14) {
            advanceContract(match, 'cash_drop', 1);
          } else if (ct.type === 'gate_run' && dAnchor < 20) {
            advanceContract(match, 'gate_run', 1);
            // Advance anchor to next road segment ahead
            if (match.activeContract && !match.activeContract.completed && track?.samples) {
              const q = track.queryRoad(carState.pos.x, carState.pos.z);
              const nIdx = (q.idx + 38) % ROAD_SAMPLES;
              const ns = track.samples[nIdx];
              match.activeContract.anchorX = ns.point.x;
              match.activeContract.anchorZ = ns.point.z;
            }
          }
        }
      }
      const cRes = updateContract(match, dt, track, anyJailedNow);
      if (cRes?.completedContract) {
        const done = cRes.completedContract;
        awardCredits(econ, done.rewardCr || 90);
        carState.nitro = Math.min(1, carState.nitro + (done.rewardNitro || 0.35));
        if (done.rewardCryo) carState.cryoCharges = (carState.cryoCharges || 0) + done.rewardCryo;
        if (done.rewardEmpShield) carState.empShieldTimer = Math.max(carState.empShieldTimer || 0, done.rewardEmpShield);
        registerComboEvent(econ, 'contract');
        audio.playPickup(true);
        spawnStuntPopup(`${done.title} DONE! +${done.rewardCr} CR`, '#28ff99', 1450);
      }
    }
    tickCombo(econ, dt);

    tickCoinGenerator(econ, dt, {
      role: match.playerRole,
      speed: carState.speed,
      inBush: carState.inBush,
      bushIdleTime,
      jailed: carState.jailed,
      nearestPoliceDist: nearestCopDist,
      nearPrisonIdle,
      lastStand: match.playerRole === 'runner' && freeRunnersNow === 1 && pursuitAI.aiRunners.some((r) => r.jailed),
      perkCoinMult: 1.0 + (match.mods.coinMult || 0),
      arrestedCap: 12 + (match.mods.genCapBonus || 0),
      heatLevel: match.heatLevel || 1,
      combo: econ.combo || 1,
    });
    if (econ.pendingTick) {
      econ.pendingTick = false;
      if (Math.random() < 0.25) audio.playCoinTick();
    }

    // Update Player Car 3D Transforms & Visual Effects
    if (playerCar) {
      playerCar.root.position.copy(carState.pos);
      playerCar.root.rotation.y = carState.yaw;
      playerCar.bodyPivot.rotation.set(carState.pitch, 0, carState.barrelRolling ? carState.barrelAngle : carState.roll);
      playerCar.bodyPivot.position.y = carState.squash;
      playerCar.setBraking(lastInput.brake > 0.1 || lastInput.handbrake, dt, carState.gear === -1);
      playerCar.setNitro(carState.nitroTier, elapsedTime);
      playerCar.setFrozen(carState.frozenTimer > 0);
      playerCar.setGhost(carState.ghostTimer > 0, elapsedTime);
      playerCar.setEmpGlow(
        pursuit.emp.active && pursuit.emp.targetId === 'player' ? pursuit.emp.progress / pursuit.emp.duration : 0,
        carState.empShieldTimer > 0,
        elapsedTime
      );
      if (match.playerRole === 'police') playerCar.setSiren(true, elapsedTime);
      playerCar.spinWheels(carState.wheelSpin, carState.steerAngle * 0.85);
      const gd = track.getDriveSurface(carState.pos.x, carState.pos.z, carState.yaw);
      playerCar.setShadowHeight(Math.max(0, carState.pos.y - (gd.y + 0.10)));
    }

    // Audio Loops (Engine + Reverse + EMP Whine + Doppler Police Siren!)
    audio.updateEmpWhine(
      pursuit.emp.active && (pursuit.emp.copId === 'player' || pursuit.emp.targetId === 'player')
        ? pursuit.emp.progress / pursuit.emp.duration
        : 0
    );
    const sirenProx = match.playerRole === 'runner' && nearestCopDist < 120
      ? Math.max(0, 1 - nearestCopDist / 120)
      : (match.playerRole === 'police' ? 0.35 : 0);
    audio.updateSiren(sirenProx, elapsedTime);
    prisonOverlay.tick(dt);
  }

  function updateHUD() {
    if (mode !== 'playing' && mode !== 'pit') return;
    hudSpeed.textContent = String(Math.round(carState.speed * 3.6));
    hudGear.textContent = carState.gear === -1 ? 'R' : (carState.gear === 0 ? 'N' : `G${carState.gear}`);
    timerPill.textContent = match.gameMode === MATCH_MODES.LOCKDOWN ? formatClock(match.timeLeft) : formatTimeMs(raceTime);

    const freeRunners = (match.playerRole === 'runner' && !carState.jailed ? 1 : 0) +
      pursuitAI.aiRunners.filter((r) => !r.jailed).length;
    const totalR = pursuitAI.aiRunners.length + (match.playerRole === 'runner' ? 1 : 0);
    if (match.gameMode === MATCH_MODES.LOCKDOWN) {
      hudPosLabel.textContent = match.playerRole === 'police' ? 'BUSTED' : 'FREE';
      hudPos.textContent = String(match.playerRole === 'police' ? (totalR - freeRunners) : freeRunners);
      hudPosDenom.textContent = `/${totalR}`;
      hudLapBadge.textContent = `ARRESTS ${match.arrestsCount}`;
    } else {
      hudPosLabel.textContent = 'LAP';
      hudPos.textContent = String(Math.min(carState.lap, TOTAL_LAPS));
      hudPosDenom.textContent = `/${TOTAL_LAPS}`;
      hudLapBadge.textContent = `${Math.round(carState.t * 100)}%`;
    }

    // Stealth Eye Badge
    hudStealthBadge.classList.toggle('hidden', match.playerRole !== 'runner' || carState.jailed);
    if (match.playerRole === 'runner') {
      const hidden = carState.inBush && !prevSpotted;
      hudStealthBadge.className = `stealth-badge ${hidden ? 'hidden-stealth' : (carState.inBush ? 'searching' : 'spotted')}`;
      hudStealthBadge.querySelector('span').textContent = hidden ? 'HIDDEN' : (carState.inBush ? 'HIDING...' : (prevSpotted ? 'SPOTTED' : 'CLEAR'));
    }

    // Heat 1-5 Badge & Combo Multiplier Pill
    if (hudHeatBadge) {
      const showHeat = match.gameMode === MATCH_MODES.LOCKDOWN;
      hudHeatBadge.classList.toggle('hidden', !showHeat);
      if (showHeat) {
        const hl = match.heatLevel || 1;
        hudHeatBadge.textContent = hl >= 5 ? 'HEAT 5 • MAX' : `HEAT ${hl}`;
        hudHeatBadge.className = `heat-badge heat-${hl}`;
      }
    }
    if (hudComboBadge) {
      const showCombo = (econ.combo || 1) > 1 && econ.comboTimer > 0;
      hudComboBadge.classList.toggle('hidden', !showCombo);
      if (showCombo) hudComboBadge.textContent = `x${econ.combo}`;
    }

    // Live Rotating Contract Card
    if (hudContractCard) {
      const ct = match.gameMode === MATCH_MODES.LOCKDOWN && !carState.jailed ? match.activeContract : null;
      hudContractCard.classList.toggle('hidden', !ct);
      if (ct) {
        hudContractTitle.textContent = ct.title || 'CONTRACT';
        hudContractTime.textContent = `${Math.max(0, Math.ceil(ct.timeLeft || 0))}s`;
        const pct = Math.min(100, Math.round(((ct.progress || 0) / Math.max(1, ct.target || 1)) * 100));
        hudContractFill.style.width = `${pct}%`;
        hudContractProgress.textContent = `${Math.min(ct.target, ct.type === 'air_show' ? (ct.progress || 0).toFixed(1) : Math.floor(ct.progress || 0))} / ${ct.target}`;
        hudContractReward.textContent = `+${ct.rewardCr || 90} CR`;
      }
    }

    // Credits & Surface Pills
    hudCreditsEl.textContent = `${save.credits} CR`;
    hudCrRateEl.textContent = `+${econ.ratePerSec.toFixed(1)}/s`;
    const sp = SURFACE_PROPS[carState.surface] || SURFACE_PROPS.asphalt;
    hudSurfacePill.textContent = sp.label;
    hudSurfacePill.className = `surface-pill ${carState.surface}`;

    // Earned Nitro Bar
    const nPct = Math.round(carState.nitro * 100);
    nitroFillEl.style.width = `${nPct}%`;
    nitroPctEl.textContent = `${nPct}%`;
    const inPerf = carState.nitroTier === 1 && carState.nitroWindowTimer >= 0.22 && carState.nitroWindowTimer <= 1.05;
    nitroPerfectZone.style.opacity = inPerf ? '1' : '0';
    nitroShell.classList.toggle('perfect', carState.nitroTier === 2);
    nitroShell.classList.toggle('shockwave', carState.nitroTier === 3);
    nitroStateLabel.textContent = carState.nitroTier === 3 ? 'SHOCKWAVE!' : (carState.nitroTier === 2 ? 'PERFECT NITRO' : (inPerf ? 'TAP NITRO!' : 'NITRO'));

    // EMP & Escape Bars
    empBarWrap.classList.toggle('hidden', !pursuit.emp.active);
    if (pursuit.emp.active) {
      const ratio = Math.min(1, pursuit.emp.progress / pursuit.emp.duration);
      empBarFill.style.width = `${Math.round(ratio * 100)}%`;
      empBarLabel.textContent = `EMP LOCK ${pursuit.emp.progress.toFixed(1)} / ${pursuit.emp.duration.toFixed(1)}s`;
    }
    escapeBarWrap.classList.toggle('hidden', !match.escapeActive);
    if (match.escapeActive) {
      const dur = getEscapeDuration(match);
      escapeBarFill.style.width = `${Math.round(Math.min(1, match.escapeProgress / dur) * 100)}%`;
      escapeBarLabel.textContent = `JAILBREAK ${match.escapeProgress.toFixed(1)} / ${dur.toFixed(1)}s`;
    }

    // Gadget Chips
    gadget1Meta.textContent = g1Cooldown > 0 ? `${Math.ceil(g1Cooldown)}s` : `x${g1Charges}`;
    btnGadget1.classList.toggle('cooling', g1Cooldown > 0 || g1Charges <= 0);
    gadget2Meta.textContent = g2Cooldown > 0 ? `${Math.ceil(g2Cooldown)}s` : `x${g2Charges}`;
    btnGadget2.classList.toggle('cooling', g2Cooldown > 0 || g2Charges <= 0);
    btnTouchNitro.classList.toggle('ready', carState.nitro >= 0.96);

    // Contextual Escape & Pit Prompts
    const nearEsc = match.playerRole === 'runner' && !carState.jailed &&
      pursuitAI.aiRunners.some((r) => r.jailed) && !match.escapeActive &&
      Math.hypot(carState.pos.x - track.prison.escapeZonePos.x, carState.pos.z - track.prison.escapeZonePos.z) <= track.prison.escapeRadius + 2;
    btnEscapeGate.classList.toggle('hidden', !nearEsc);

    const nearPit = !carState.jailed && track.serviceBays.some((b) => Math.hypot(carState.pos.x - b.x, carState.pos.z - b.z) < 16);
    btnPitShop.classList.toggle('hidden', !nearPit);

    // Status Vignettes
    stealthVignette.classList.toggle('active', carState.inBush && !carState.jailed);
    freezeVignette.classList.toggle('active', carState.frozenTimer > 0);
    empVignette.classList.toggle('active', pursuit.emp.active && pursuit.emp.targetId === 'player');
    const speedNorm = THREE.MathUtils.clamp((carState.speed * 3.6 - 200) / 180, 0, 1);
    speedLines.style.opacity = String(Math.min(0.65, speedNorm * 0.4 + (carState.nitroTier > 0 ? 0.22 : 0)));
    shockwaveVignette.style.opacity = carState.nitroTier === 3 ? '0.78' : (carState.nitroTier === 2 ? '0.45' : '0');

    if (carState.driftComboTime > 0 && carState.driftMetersCurrent > 2) {
      driftPill.classList.remove('hidden');
      driftMetersEl.textContent = `${Math.floor(carState.driftMetersCurrent)}m`;
      driftScoreEl.textContent = `+${carState.driftScore.toLocaleString()}`;
    } else {
      driftPill.classList.add('hidden');
    }

    if (minimapCtx && (minimapFrameCount++ % 3 === 0)) {
      renderMinimap(minimapCtx, track, {
        playerX: carState.pos.x,
        playerZ: carState.pos.z,
        playerYaw: carState.yaw,
        playerRole: match.playerRole,
        rivals: pursuitAI.aiRunners,
        police: pursuitAI.policeUnits,
        nitroBottles: trackWorld.animated.nitroBottles,
        escapeActive: match.escapeActive,
        radarSweepActive: pursuit.getRadarSweepTimer() > 0,
        radarJamActive: match.radarJamTimer > 0,
        time: elapsedTime,
      });
    }
  }

  let minimapFrameCount = 0;

  let animErrorLogged = false;
  function animate() {
    requestAnimationFrame(animate);
    try {
    const nowMs = performance.now();
    const rawDt = Math.min((nowMs - lastFrameMs) / 1000, 0.05);
    lastFrameMs = nowMs;
    elapsedTime += rawDt;

    fpsFrames++; fpsTimer += rawDt;
    if (fpsTimer >= 0.5) {
      hudFps.textContent = String(Math.round(fpsFrames / fpsTimer));
      fpsFrames = 0; fpsTimer = 0;
    }

    // Sample unified InputSystem Hub once per frame (Keyboard + Gamepad + Touch!)
    if (mode === 'playing') {
      lastInput = inputSystem.sample(rawDt);

      if (match.gameMode === MATCH_MODES.RACE && countdown > 0) {
        countdown -= rawDt;
        const ci = Math.ceil(countdown);
        if (ci > 0) {
          centerBanner.classList.remove('hidden');
          centerBanner.textContent = String(ci);
          if (ci < prevCountdownInt) { audio.playCountdown(false); prevCountdownInt = ci; }
        } else {
          centerBanner.textContent = 'GO!';
          audio.playCountdown(true);
          setTimeout(() => centerBanner.classList.add('hidden'), 600);
          prevCountdownInt = 4;
        }
      }

      if (carState.hitStop > 0) {
        carState.hitStop -= rawDt;
      } else {
        stepFrameLogic(rawDt);
        accumulator = 0;
      }
      updateHUD();
    } else if (mode === 'garage' && pursuitAI) {
      pursuitAI.update({ dt: rawDt, time: elapsedTime, active: false, countdownActive: false, match, pursuit, playerEntity: null });
    }

    // Animate World Landmarks (Prison Gate slide, Liberation Ring pulse, Tunnel Fans, Service Bays, Water)
    if (trackWorld) {
      const a = trackWorld.animated;
      for (const f of a.tunnelFans) f.rotation.z += rawDt * 2.8;
      for (const nb of a.nitroBottles) {
        if (!nb.active) continue;
        nb.mesh.position.y = nb.baseY + Math.sin(elapsedTime * 3.1 + nb.phase) * 0.28;
        nb.mesh.rotation.y += rawDt * 2.2;
      }
      if (a.prisonGate) {
        const targetX = track.prison.gateOpen ? a.prisonGateHomeX + 13.5 : a.prisonGateHomeX;
        a.prisonGate.position.x = THREE.MathUtils.lerp(a.prisonGate.position.x, targetX, rawDt * 3.5);
      }
      if (a.escapeRingMat) {
        a.escapeRingMat.color.setHex(match.escapeActive ? (Math.sin(elapsedTime * 14) > 0 ? 0x20ff88 : 0xff3344) : 0xffa012);
        a.escapeRingMat.opacity = match.escapeActive ? 0.78 : 0.42;
      }
      if (a.waterNormal) {
        a.waterNormal.offset.x += rawDt * 0.022;
        a.waterNormal.offset.y += rawDt * 0.030;
      }
      if (a.waterMesh) {
        a.waterMesh.position.y = track.cfg.seaY + Math.sin(elapsedTime * 1.15) * 0.25;
      }
      if (a.turbines) {
        for (const tb of a.turbines) tb.rotor.rotation.z += rawDt * tb.speed;
      }
      if (a.birds) {
        for (const bd of a.birds) {
          const ang = elapsedTime * bd.speed + bd.phase;
          const bx = bd.cx + Math.cos(ang) * bd.radius;
          const bz = bd.cz + Math.sin(ang) * bd.radius;
          bd.mesh.position.set(bx, bd.cy + Math.sin(ang * 2.0) * 2.2, bz);
          bd.mesh.rotation.y = -ang;
          bd.mesh.rotation.z = Math.sin(elapsedTime * 5.2 + bd.phase) * 0.28;
        }
      }
      if (a.boats) {
        for (const bt of a.boats) {
          bt.mesh.position.x += bt.dir * bt.speed * rawDt;
          if (bt.mesh.position.x > bt.xMax) { bt.dir = -1; bt.mesh.rotation.y = -Math.PI * 0.5; }
          if (bt.mesh.position.x < bt.xMin) { bt.dir = 1; bt.mesh.rotation.y = Math.PI * 0.5; }
          bt.mesh.position.y = track.cfg.seaY + 0.35 + Math.sin(elapsedTime * 1.8 + bt.z) * 0.18;
        }
      }
      if (a.radarDish) {
        a.radarDish.rotation.y += rawDt * (match.radarJamTimer > 0 ? 4.5 : 0.9);
      }
      if (a.beacons) {
        for (const bc of a.beacons) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 6.5 + bc.phase);
          if (bc.mat.emissiveIntensity !== undefined) bc.mat.emissiveIntensity = 0.4 + pulse * 2.2;
          else bc.mat.opacity = 0.35 + pulse * 0.65;
        }
      }
      if (a.flags) {
        for (const fl of a.flags) {
          fl.mesh.rotation.y = Math.sin(elapsedTime * 4.2 + fl.phase) * 0.22;
        }
      }
      if (a.heli && a.heli.group) {
        const showHeli = Boolean(match.heliActive && mode === 'playing');
        a.heli.group.visible = showHeli;
        if (showHeli) {
          const hang = elapsedTime * 0.55;
          const hx = carState.pos.x + Math.cos(hang) * 38;
          const hz = carState.pos.z + Math.sin(hang) * 38;
          const hy = Math.max(carState.pos.y, 8) + 34 + Math.sin(elapsedTime * 1.2) * 2.5;
          a.heli.group.position.set(hx, hy, hz);
          a.heli.group.lookAt(carState.pos.x, carState.pos.y + 1, carState.pos.z);
          if (a.heli.mainRotor) a.heli.mainRotor.rotation.y += rawDt * 24;
          if (a.heli.tailRotor) a.heli.tailRotor.rotation.x += rawDt * 30;
          if (a.heli.cone) {
            a.heli.cone.lookAt(carState.pos.x, carState.pos.y, carState.pos.z);
          }
        }
      }
    }

    // Drifting high-altitude clouds visible over HDRI skybox
    for (const cg of driftingClouds.children) {
      cg.position.x += cg.userData.speed * rawDt;
      if (cg.position.x > 760) cg.position.x = -760;
    }

    // Active Contract world beacon pillar
    const ctAnchor = mode === 'playing' && match.activeContract && !match.activeContract.completed && match.activeContract.anchorX != null
      ? match.activeContract
      : null;
    contractBeacon.visible = Boolean(ctAnchor);
    if (ctAnchor) {
      const by = track.getTerrainHeight(ctAnchor.anchorX, ctAnchor.anchorZ);
      contractBeacon.position.set(ctAnchor.anchorX, by + 42, ctAnchor.anchorZ);
      contractBeacon.rotation.y += rawDt * 1.6;
      contractBeacon.material.opacity = 0.20 + Math.sin(elapsedTime * 4.5) * 0.08;
    }

    pursuit?.updateVisuals(rawDt, elapsedTime);
    weather.update(elapsedTime, rawDt);

    // Shadow Frustum follows player smoothly
    const alpha = THREE.MathUtils.clamp(accumulator / FIXED_DT, 0, 1);
    const interpX = THREE.MathUtils.lerp(carState.prevPos.x, carState.pos.x, alpha);
    const interpY = THREE.MathUtils.lerp(carState.prevPos.y, carState.pos.y, alpha);
    const interpZ = THREE.MathUtils.lerp(carState.prevPos.z, carState.pos.z, alpha);
    let dyaw = carState.yaw - carState.prevYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const interpYaw = carState.prevYaw + dyaw * alpha;
    const interpPitch = THREE.MathUtils.lerp(carState.prevPitch, carState.pitch, alpha);
    const interpRoll = THREE.MathUtils.lerp(carState.prevRoll, carState.roll, alpha);

    if (playerCar && mode === 'playing') {
      playerCar.root.position.set(interpX, interpY, interpZ);
      playerCar.root.rotation.y = interpYaw;
      playerCar.bodyPivot.rotation.set(
        interpPitch,
        0,
        carState.barrelRolling ? carState.barrelAngle : interpRoll
      );
    }

    sunLight.target.position.set(interpX, interpY, interpZ);
    sunLight.position.set(
      interpX + sunOffsetDir.x * 165,
      interpY + Math.max(90, sunOffsetDir.y * 165),
      interpZ + sunOffsetDir.z * 165
    );

    audio.update({
      speedKmh: carState.speed * 3.6,
      throttle: lastInput.throttle,
      driftAmount: carState.driftAmount,
      nitroTier: carState.nitroTier,
      isAlpine: Boolean(track?.cfg.isAlpine),
      airborne: carState.airborne,
      gear: carState.gear,
      inMenu: mode !== 'playing',
      dt: rawDt,
    });

    // Dynamic Camera Rig (ZERO white-noise jitter — smooth damped spring impulse on hard impacts only!)
    carState.shake = Math.max(0, carState.shake - rawDt * 2.1);
    const renderPos = tmpVec.set(interpX, interpY, interpZ);
    let focusPos = renderPos;
    let focusYaw = interpYaw;

    if (carState.jailed && mode === 'playing') {
      const specs = [...(pursuitAI?.aiRunners || []).filter((r) => !r.jailed), ...(pursuitAI?.policeUnits || [])];
      if (specs.length) {
        const sp = specs[spectateIdx % specs.length];
        focusPos = sp.pos;
        focusYaw = sp.yaw;
      }
    }

    const nFx = Math.sin(focusYaw), nFz = Math.cos(focusYaw);
    const nRx = Math.cos(focusYaw), nRz = -Math.sin(focusYaw);

    if (mode === 'garage') {
      if (!isDraggingGarage) garageOrbitYaw += rawDt * 0.14;
      desiredCamPos.set(
        focusPos.x + Math.sin(garageOrbitYaw + focusYaw) * Math.cos(garageOrbitPitch) * 7.6,
        focusPos.y + Math.sin(garageOrbitPitch) * 7.6 + 0.72,
        focusPos.z + Math.cos(garageOrbitYaw + focusYaw) * Math.cos(garageOrbitPitch) * 7.6
      );
      desiredLook.set(focusPos.x - nRx * 1.15, focusPos.y + 0.78, focusPos.z - nRz * 1.15);
      camPos.lerp(desiredCamPos, 1 - Math.exp(-6.0 * rawDt));
      camLook.lerp(desiredLook, 1 - Math.exp(-7.5 * rawDt));
      camera.fov = THREE.MathUtils.lerp(camera.fov, 50, 1 - Math.exp(-5.0 * rawDt));
    } else if (camMode === 0) {
      const revSign = (!carState.jailed && carState.gear === -1 && carState.forwardVel < -2) ? -1 : 1;
      // Landing compression thud
      if (wasAirborneCam && !carState.airborne) camLandThud = 0.75;
      wasAirborneCam = Boolean(carState.airborne);
      camLandThud = Math.max(0, camLandThud - rawDt * 3.8);

      // Velocity-aligned drift swing-out so car kicks tail visibly toward apex!
      const spd = carState.speed;
      const vBlend = spd > 10 && revSign > 0 ? Math.min(0.45, (spd - 10) * 0.012) : 0;
      let camFx = nFx, camFz = nFz;
      if (vBlend > 0.01 && Math.hypot(carState.vx, carState.vz) > 1) {
        const vxN = carState.vx / Math.hypot(carState.vx, carState.vz);
        const vzN = carState.vz / Math.hypot(carState.vx, carState.vz);
        camFx = THREE.MathUtils.lerp(nFx, vxN, vBlend);
        camFz = THREE.MathUtils.lerp(nFz, vzN, vBlend);
        const fLen = Math.hypot(camFx, camFz) || 1;
        camFx /= fLen; camFz /= fLen;
      }

      const targetPull = (carState.nitroTier === 3 ? 2.1 : (carState.nitroTier === 2 ? 1.3 : (carState.nitroTier === 1 ? 0.7 : 0))) - (lastInput.brake > 0.25 ? 0.65 : 0);
      camPullback = THREE.MathUtils.lerp(camPullback, targetPull, 1 - Math.exp(-6.0 * rawDt));
      const camBack = 8.1 + Math.min(2.4, spd * 0.025) + camPullback;
      const camHeight = 2.85 - (lastInput.brake > 0.25 ? 0.22 : 0) + (carState.airborne ? 0.75 : 0) - camLandThud * 0.42;
      const sideSwing = THREE.MathUtils.clamp(-carState.lateralVel * 0.085, -1.8, 1.8);

      desiredCamPos.set(
        focusPos.x - camFx * camBack * revSign + nRx * sideSwing,
        focusPos.y + camHeight,
        focusPos.z - camFz * camBack * revSign + nRz * sideSwing
      );
      desiredLook.set(
        focusPos.x + (camFx * 16 + nRx * THREE.MathUtils.clamp(carState.steerAngle * 4.5, -2.5, 2.5)) * revSign,
        focusPos.y + 1.25 - camLandThud * 0.18,
        focusPos.z + (camFz * 16 + nRz * THREE.MathUtils.clamp(carState.steerAngle * 4.5, -2.5, 2.5)) * revSign
      );
      const followRateXZ = 1 - Math.exp(-13.0 * rawDt);
      const followRateY = 1 - Math.exp(-(carState.airborne ? 6.5 : 11.5) * rawDt);
      camPos.x = THREE.MathUtils.lerp(camPos.x, desiredCamPos.x, followRateXZ);
      camPos.z = THREE.MathUtils.lerp(camPos.z, desiredCamPos.z, followRateXZ);
      camPos.y = THREE.MathUtils.lerp(camPos.y, desiredCamPos.y, followRateY);
      camLook.lerp(desiredLook, 1 - Math.exp(-16.0 * rawDt));

      const targetFov = 58 + Math.min(18, spd * 0.21) + carState.nitroTier * 5.2 + (carState.airborne ? 3.5 : 0);
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-7.0 * rawDt));
      const targetBank = THREE.MathUtils.clamp(-carState.lateralVel * 0.0022 - carState.steerAngle * 0.04, -0.058, 0.058);
      camBank = THREE.MathUtils.lerp(camBank, targetBank, 1 - Math.exp(-8.0 * rawDt));
    } else if (camMode === 1) {
      desiredCamPos.set(focusPos.x - nFx * 6.4, focusPos.y + 1.85, focusPos.z - nFz * 6.4);
      desiredLook.set(focusPos.x + nFx * 18, focusPos.y + 0.95, focusPos.z + nFz * 18);
      camPos.lerp(desiredCamPos, 1 - Math.exp(-14 * rawDt));
      camLook.lerp(desiredLook, 1 - Math.exp(-18 * rawDt));
      camera.fov = THREE.MathUtils.lerp(camera.fov, 70 + carState.nitroTier * 5, 1 - Math.exp(-6.5 * rawDt));
      camBank = THREE.MathUtils.lerp(camBank, 0, 1 - Math.exp(-8.0 * rawDt));
    } else if (camMode === 2) {
      desiredCamPos.set(focusPos.x + nFx * 0.45, focusPos.y + 1.18, focusPos.z + nFz * 0.45);
      desiredLook.set(focusPos.x + nFx * 32, focusPos.y + 1.05, focusPos.z + nFz * 32);
      camPos.copy(desiredCamPos);
      camLook.copy(desiredLook);
      camera.fov = 74;
      camBank = 0;
    } else {
      const a = elapsedTime * 0.35;
      desiredCamPos.set(focusPos.x + Math.sin(a) * 8.4, focusPos.y + 2.8, focusPos.z + Math.cos(a) * 8.4);
      desiredLook.set(focusPos.x, focusPos.y + 0.95, focusPos.z);
      camPos.lerp(desiredCamPos, 1 - Math.exp(-6.0 * rawDt));
      camLook.lerp(desiredLook, 1 - Math.exp(-7.5 * rawDt));
      camera.fov = 52;
      camBank = 0;
    }

    camera.position.copy(camPos);
    if (carState.shake > 0.015) {
      // Smooth harmonic impact recoil (NOT chaotic random white noise!)
      const decay = carState.shake * carState.shake;
      camera.position.x += Math.sin(elapsedTime * 38.0) * decay * 0.45;
      camera.position.y += Math.sin(elapsedTime * 46.0 + 1.2) * decay * 0.32;
    } else if (mode === 'playing' && !carState.airborne && carState.speed > 28) {
      // Subtle speed & surface-aware road micro-rumble
      const isRough = carState.surface === 'gravel' || carState.surface === 'grass' || carState.surface === 'bush';
      const amp = (isRough ? 0.032 : 0.008) * Math.min(1, (carState.speed - 28) / 40);
      camera.position.y += Math.sin(elapsedTime * 42.0) * amp;
    }
    camera.lookAt(camLook);
    if (Math.abs(camBank) > 0.001) camera.rotation.z += camBank;
    camera.updateProjectionMatrix();
    weather.skyDome.position.copy(camera.position);

    if (usePostFX && postProcessing) {
      uSpeedFX.value = THREE.MathUtils.clamp((carState.speed * 3.6 - 120) / 180, 0, 1);
      uNitroFX.value = carState.nitroTier > 0 ? carState.nitroTier / 3 : 0;
      postProcessing.render();
    } else renderer.render(scene, camera);
    } catch (err) {
      if (!animErrorLogged) {
        animErrorLogged = true;
        console.error('[Back To The Race] Frame error:', err);
      }
    }
  }

  const s0 = track.samples[0];
  camPos.set(s0.point.x + 6, s0.point.y + 2.6, s0.point.z + 6);
  camLook.copy(carState.pos);
  animate();
}

init().catch((err) => {
  console.error('[Back To The Race] Fatal init error:', err);
  if (loadingStatus) loadingStatus.textContent = `ERROR: ${err.message}`;
});
