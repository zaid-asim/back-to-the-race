/**
 * Deterministic Match State, Heat 1->5 Escalation, Live Dynamic Contracts & Perk Draft Pool
 * Clean reducer-style state ready for future WebRTC/WebSocket multiplayer sync.
 */

export const MATCH_MODES = {
  LOCKDOWN: 'lockdown',
  FREE_ROAM: 'free_roam',
  RACE: 'race',
};

export const LOCKDOWN_DURATION = 360; // 6:00 minutes

export const HEAT_TIERS = [
  {
    level: 1,
    name: 'HEAT 1',
    label: 'PATROL',
    minElapsed: 0,
    maxElapsed: 45,
    policeCount: 2,
    bountyMult: 1.0,
    empHeatDelta: 0,
    radarCooldownMin: 28,
    radarCooldownMax: 40,
    roadblocks: false,
    heliActive: false,
    pincer: false,
  },
  {
    level: 2,
    name: 'HEAT 2',
    label: 'ENFORCER',
    minElapsed: 45,
    maxElapsed: 105,
    policeCount: 3,
    bountyMult: 1.4,
    empHeatDelta: 0,
    radarCooldownMin: 24,
    radarCooldownMax: 34,
    roadblocks: false,
    heliActive: false,
    pincer: false,
  },
  {
    level: 3,
    name: 'HEAT 3',
    label: 'ROADBLOCK',
    minElapsed: 105,
    maxElapsed: 180,
    policeCount: 4,
    bountyMult: 1.9,
    empHeatDelta: -0.15,
    radarCooldownMin: 20,
    radarCooldownMax: 28,
    roadblocks: true,
    heliActive: false,
    pincer: false,
  },
  {
    level: 4,
    name: 'HEAT 4',
    label: 'AIR SUPPORT',
    minElapsed: 180,
    maxElapsed: 270,
    policeCount: 5,
    bountyMult: 2.6,
    empHeatDelta: -0.35,
    radarCooldownMin: 16,
    radarCooldownMax: 24,
    roadblocks: true,
    heliActive: true,
    pincer: false,
  },
  {
    level: 5,
    name: 'HEAT 5',
    label: 'BLACKOUT',
    minElapsed: 270,
    maxElapsed: LOCKDOWN_DURATION,
    policeCount: 5,
    bountyMult: 3.5,
    empHeatDelta: -0.65,
    radarCooldownMin: 11,
    radarCooldownMax: 16,
    roadblocks: true,
    heliActive: true,
    pincer: true,
  },
];

export const CONTRACT_DEFS = {
  gate_run: {
    type: 'gate_run',
    title: 'GATE RUN',
    target: 4,
    duration: 32,
    rewardCr: 120,
    rewardNitro: 1.0,
    rewardCryo: 1,
  },
  speed_trap: {
    type: 'speed_trap',
    title: 'SPEED TRAP 170+',
    target: 1,
    duration: 28,
    rewardCr: 90,
    rewardNitro: 0.65,
  },
  drift_zone: {
    type: 'drift_zone',
    title: 'DRIFT 120M',
    target: 120,
    duration: 30,
    rewardCr: 100,
    rewardNitro: 0.75,
  },
  smash_spree: {
    type: 'smash_spree',
    title: 'SMASH 5 PROPS',
    target: 5,
    duration: 25,
    rewardCr: 80,
    rewardNitro: 0.35,
  },
  emp_escape: {
    type: 'emp_escape',
    title: 'BREAK EMP LOCK',
    target: 1,
    duration: 30,
    rewardCr: 130,
    rewardNitro: 0.5,
    rewardEmpShield: 4.0,
  },
  air_show: {
    type: 'air_show',
    title: 'AIR SHOW 2.5S',
    target: 2.5,
    duration: 30,
    rewardCr: 90,
    rewardNitro: 0.5,
  },
  cash_drop: {
    type: 'cash_drop',
    title: 'CASH DROP',
    target: 1,
    duration: 32,
    rewardCr: 220,
    rewardNitro: 0.4,
  },
  rescue_team: {
    type: 'rescue_team',
    title: 'RESCUE TEAM',
    target: 1,
    duration: 36,
    rewardCr: 250,
    rewardNitro: 0.75,
    priority: true,
  },
};

const ROTATING_CONTRACT_POOL = [
  'gate_run',
  'speed_trap',
  'drift_zone',
  'smash_spree',
  'emp_escape',
  'air_show',
  'cash_drop',
];

let contractSeq = 1;

export const RUNNER_PERKS = [
  { id: 'deep_foliage',    name: 'DEEP FOLIAGE',    desc: 'Hide 40% faster in bushes',         mod: { hideSpeed: 0.40 } },
  { id: 'cryo_cap',        name: 'CRYO CAPACITOR',  desc: 'Freezer CD -25% & +5m range',       mod: { cryoCd: -0.25, cryoRange: 5 } },
  { id: 'insulated_frame', name: 'INSULATED FRAME', desc: 'Police need +1.8s longer to shock', mod: { empResist: 1.8 } },
  { id: 'all_terrain',     name: 'ALL-TERRAIN GRIP',desc: 'Off-road drag reduced 38%',         mod: { offroadBonus: 0.40 } },
  { id: 'drift_dynamo',    name: 'DRIFT DYNAMO',    desc: 'Drifts fill +35% more Nitro',       mod: { driftNitroBonus: 0.35 } },
  { id: 'mint_rig',        name: 'MINT RIG',        desc: 'Coin Generator +35%',               mod: { coinMult: 0.35 } },
  { id: 'silent_exhaust',  name: 'SILENT EXHAUST',  desc: 'Engine noise detection -40%',       mod: { noiseScale: -0.40 } },
  { id: 'escape_artist',   name: 'ESCAPE ARTIST',   desc: 'Prison release takes only 8.0s',    mod: { escapeTimeDelta: -2.0 } },
];

export const POLICE_PERKS = [
  { id: 'overclock_coil',  name: 'OVERCLOCK COIL',  desc: 'EMP locks 1.0s faster (4.8s base)', mod: { empTimeDelta: -1.0 } },
  { id: 'long_tether',     name: 'LONG TETHER',     desc: 'EMP range 38m -> 46m',              mod: { empRange: 8 } },
  { id: 'thermal_optic',   name: 'THERMAL OPTIC',   desc: 'Radar sweep +35% duration',         mod: { radarBonus: 0.35 } },
  { id: 'bounty_rig',      name: 'BOUNTY RIG',      desc: 'Arrest payout +30% & cap +4 CR/s',  mod: { bountyMult: 0.30, genCapBonus: 4 } },
  { id: 'heated_core',     name: 'HEATED CORE',     desc: 'Cryo freeze duration 4.5s -> 3.0s', mod: { freezeResist: 0.33 } },
  { id: 'intercept_torq',  name: 'INTERCEPT TORQUE',desc: 'Off-road chase drag -35%',          mod: { offroadBonus: 0.35 } },
  { id: 'quick_reload',    name: 'QUICK RELOAD',    desc: 'Gadget cooldowns -22%',             mod: { gadgetCd: -0.22 } },
  { id: 'lockdown_surge',  name: 'LOCKDOWN SURGE',  desc: 'Drifts fill +35% Pursuit Nitro',    mod: { driftNitroBonus: 0.35 } },
];

export function getHeatConfig(heatLevel = 1) {
  const idx = Math.max(0, Math.min(HEAT_TIERS.length - 1, Math.floor(heatLevel) - 1));
  return HEAT_TIERS[idx];
}

export function getHeatBountyMultiplier(match) {
  return getHeatConfig(match?.heatLevel || 1).bountyMult;
}

export function createMatchState(gameMode = MATCH_MODES.LOCKDOWN, requestedRole = 'runner') {
  const playerRole = requestedRole === 'random'
    ? (Math.random() < 0.5 ? 'police' : 'runner')
    : requestedRole;

  return {
    gameMode,
    playerRole,
    timeLeft: gameMode === MATCH_MODES.LOCKDOWN ? LOCKDOWN_DURATION : 9999,
    elapsed: 0,
    phase: 'active', // 'active' | 'ended'
    winner: null,    // 'police' | 'runners' | null
    winReason: '',
    arrestsCount: 0,
    rescuesCount: 0,
    escapesCount: 0,
    freezesCount: 0,
    stealthEvades: 0,

    // Heat 1 -> 5 Escalation & Director flags
    heatLevel: 1,
    heatProgress: 0,         // 0..1 progress within current heat tier
    heatBonusSeconds: 0,     // extra pressure from speed/near-misses/smashes/contracts/arrests
    heliActive: false,       // true at Heat 4 & 5 for circling spotlight
    roadblockCooldown: 28,   // cooldown before next tactical roadblock request (Heat 3+)
    roadblockRequests: 0,
    lastRoadblockPos: null,

    // Live combo state (mirrors economy combo for easy HUD/state reading)
    combo: 1,
    comboScore: 0,
    comboTimer: 0,

    // Live rotating Dynamic Contract
    activeContract: null,
    contractsCompleted: 0,
    lastContractType: null,
    contractCooldown: 0,

    // Mid-round Perk Draft tracking
    activePerks: [],
    perkOfferOpen: false,
    perkChoices: [],
    nextPerkAt: 65, // first perk draft after 65s surviving / patrolling!

    // Prison liberation state (10.0s hold!)
    escapeActive: false,
    escapeProgress: 0,     // 0..escapeDuration
    escapeLeaveGrace: 0,
    escapeActorId: null,
    gateOpenTimer: 0,      // stays visually open for 9s after jailbreak!

    // Prison team-assist global effects
    radarJamTimer: 0,      // hides free runners from Police minimap
    empCoilDrainTimer: 0,  // adds +2s to Police EMP lock requirement

    // Accumulated perk modifiers
    mods: {
      hideSpeed: 0,
      cryoCd: 0,
      cryoRange: 0,
      empResist: 0,
      empTimeDelta: 0,
      empRange: 0,
      radarBonus: 0,
      offroadBonus: 0,
      driftNitroBonus: 0,
      coinMult: 0,
      noiseScale: 0,
      escapeTimeDelta: 0,
      bountyMult: 0,
      genCapBonus: 0,
      freezeResist: 0,
      gadgetCd: 0,
    },
  };
}

/**
 * Adds pressure toward the next Heat tier (e.g., near-miss, smash, contract, arrest, high speed).
 */
export function addHeat(match, bonusSeconds = 0) {
  if (!match || !Number.isFinite(bonusSeconds) || bonusSeconds <= 0) return;
  match.heatBonusSeconds = Math.min(240, (match.heatBonusSeconds || 0) + bonusSeconds);
}

/**
 * Updates Heat 1 -> 5 from elapsed time + pressure bonus.
 * Returns { changed, prevHeat, heatLevel, heliActive, roadblockTrigger }.
 */
export function updateHeat(match, dt, ctx = {}) {
  const prevHeat = match.heatLevel || 1;
  if (match.gameMode === MATCH_MODES.RACE) {
    match.heatLevel = 1;
    match.heatProgress = 0;
    match.heliActive = false;
    return { changed: false, prevHeat, heatLevel: 1, heliActive: false, roadblockTrigger: false };
  }

  // Passive heat drip for high-speed driving or active chase
  if (dt > 0) {
    const speedKmh = ctx.speedKmh || 0;
    if (speedKmh > 190) match.heatBonusSeconds += dt * 0.28;
    else if (speedKmh > 130) match.heatBonusSeconds += dt * 0.10;
    if (ctx.inChase) match.heatBonusSeconds += dt * 0.22;
  }

  const effectiveTime = Math.max(0, (match.elapsed || 0) + (match.heatBonusSeconds || 0));
  let newTier = HEAT_TIERS[0];
  for (const tier of HEAT_TIERS) {
    if (effectiveTime >= tier.minElapsed) newTier = tier;
  }

  const span = Math.max(1, newTier.maxElapsed - newTier.minElapsed);
  match.heatLevel = newTier.level;
  match.heatProgress = newTier.level === 5
    ? Math.min(1, (effectiveTime - newTier.minElapsed) / span)
    : Math.max(0, Math.min(1, (effectiveTime - newTier.minElapsed) / span));
  match.heliActive = newTier.heliActive;

  // Tactical roadblock request cadence starting at Heat 3+
  let roadblockTrigger = false;
  if (newTier.roadblocks && dt > 0) {
    match.roadblockCooldown = (match.roadblockCooldown || 0) - dt;
    if ((prevHeat < 3 && newTier.level >= 3) || match.roadblockCooldown <= 0) {
      roadblockTrigger = true;
      match.roadblockRequests = (match.roadblockRequests || 0) + 1;
      match.roadblockCooldown = newTier.level >= 5 ? 24 : newTier.level >= 4 ? 30 : 38;
    }
  }

  return {
    changed: match.heatLevel !== prevHeat,
    prevHeat,
    heatLevel: match.heatLevel,
    heliActive: match.heliActive,
    roadblockTrigger,
  };
}

function pickContractAnchor(track, preferT = null) {
  if (!track || !track.curve) return { x: 0, z: 0 };
  const t = preferT != null ? ((preferT % 1) + 1) % 1 : Math.random();
  try {
    const p = track.curve.getPointAt(t);
    return { x: p.x, z: p.z };
  } catch {
    return { x: 0, z: 0 };
  }
}

/**
 * Starts the next dynamic rotating contract.
 */
export function startNextContract(match, track = null, options = {}) {
  if (!match) return null;
  let chosenType = options.type || null;

  if (!chosenType) {
    if (options.hasJailedRunner) {
      chosenType = 'rescue_team';
    } else {
      const candidates = ROTATING_CONTRACT_POOL.filter((t) => t !== match.lastContractType);
      chosenType = candidates[Math.floor(Math.random() * candidates.length)] || 'gate_run';
    }
  }

  const def = CONTRACT_DEFS[chosenType] || CONTRACT_DEFS.gate_run;
  const anchor = chosenType === 'rescue_team' && track?.prison?.escapeZonePos
    ? { x: track.prison.escapeZonePos.x, z: track.prison.escapeZonePos.z }
    : pickContractAnchor(track, options.preferT ?? null);

  const contract = {
    id: `ct_${contractSeq++}`,
    type: def.type,
    title: def.title,
    target: def.target,
    progress: 0,
    rewardCr: def.rewardCr,
    rewardNitro: def.rewardNitro || 0,
    rewardCryo: def.rewardCryo || 0,
    rewardEmpShield: def.rewardEmpShield || 0,
    timeLeft: def.duration || 30,
    completed: false,
    anchorX: anchor.x,
    anchorZ: anchor.z,
  };

  match.activeContract = contract;
  match.lastContractType = def.type;
  return contract;
}

/**
 * Advances active contract progress when matching event type fires.
 * Returns the completed contract object on the tick it completes, otherwise null.
 */
export function advanceContract(match, type, amount = 1) {
  const c = match?.activeContract;
  if (!c || c.completed || c.type !== type) return null;
  if (!Number.isFinite(amount) || amount <= 0) return null;

  c.progress = Math.min(c.target, c.progress + amount);
  if (c.progress >= c.target) {
    c.completed = true;
    match.contractsCompleted = (match.contractsCompleted || 0) + 1;
    addHeat(match, 6);
    return c;
  }
  return null;
}

/**
 * Updates active contract countdown, priority rescue promotion, and rotation.
 * Returns `{ rotated, completedContract, expired, contract }`.
 */
export function updateContract(match, dt, track = null, hasJailedRunner = false) {
  if (!match || match.gameMode === MATCH_MODES.RACE) {
    return { rotated: false, completedContract: null, expired: false, contract: null };
  }

  // Promote priority rescue_team contract immediately if a runner is jailed
  if (hasJailedRunner && (!match.activeContract || match.activeContract.type !== 'rescue_team')) {
    const next = startNextContract(match, track, { type: 'rescue_team' });
    return { rotated: true, completedContract: null, expired: false, contract: next };
  }

  // Ensure 1 active contract is always running
  if (!match.activeContract) {
    const next = startNextContract(match, track, { hasJailedRunner });
    return { rotated: true, completedContract: null, expired: false, contract: next };
  }

  const c = match.activeContract;

  // Rotate immediately on completion
  if (c.completed) {
    const done = c;
    const next = startNextContract(match, track, { hasJailedRunner });
    return { rotated: true, completedContract: done, expired: false, contract: next };
  }

  if (dt > 0) c.timeLeft -= dt;
  if (c.timeLeft <= 0) {
    const next = startNextContract(match, track, { hasJailedRunner });
    return { rotated: true, completedContract: null, expired: true, contract: next };
  }

  return { rotated: false, completedContract: null, expired: false, contract: c };
}

export function drawPerkChoices(match) {
  const pool = match.playerRole === 'police' ? POLICE_PERKS : RUNNER_PERKS;
  const owned = new Set(match.activePerks.map((p) => p.id));
  const avail = pool.filter((p) => !owned.has(p.id));
  if (avail.length === 0) return [];
  const shuffled = [...avail].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(3, shuffled.length));
}

export function applyPerk(match, perk) {
  if (!perk) return;
  match.activePerks.push(perk);
  for (const [k, v] of Object.entries(perk.mod)) {
    match.mods[k] = (match.mods[k] || 0) + v;
  }
  match.perkOfferOpen = false;
  match.perkChoices = [];
}

export function getEscapeDuration(match) {
  return Math.max(6.5, 10.0 + (match.mods.escapeTimeDelta || 0));
}

export function getEmpLockDuration(match, targetEmpResist = 0, unitOrCop = null) {
  const isSpecialist = unitOrCop?.unitType === 'emp_specialist';
  const baseStart = isSpecialist ? 5.0 : 5.8;
  const heatDelta = getHeatConfig(match?.heatLevel || 1).empHeatDelta || 0;
  const base =
    baseStart +
    heatDelta +
    (match?.mods?.empTimeDelta || 0) +
    ((match?.empCoilDrainTimer || 0) > 0 ? 2.0 : 0) +
    targetEmpResist;
  return Math.max(4.2, base);
}
