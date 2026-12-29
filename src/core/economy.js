/**
 * Balanced Single-Currency Economy ("CR"), Combo Multiplier & Progression State
 * - Persists coins, permanent car unlocks, & Lv 1-5 tuning ranks in localStorage
 * - Live combo system (1x..5x, 4.5s decay) rewarding risky street action
 * - Tracks live match Coin Generator (/sec) with Heat 1-5 multiplier (up to 3.5x),
 *   Police arrest stacks, anti-camp Prison guard penalty, Last Stand rubberband, & Rig Mk.II-IV upgrades!
 */

const STORAGE_KEY = 'btr_save_v2';

export const COMBO_DECAY_TIME = 4.5;
export const COMBO_MAX = 5;

export const COMBO_POINTS = {
  near_miss: 120,
  drift: 45,
  smash: 75,
  air: 100,
  takedown: 300,
  contract: 260,
  emp_break: 220,
};

export const CAR_UNLOCK_COSTS = {
  gt_coupe: 0,
  hyper_v12: 1400,
  muscle_rs: 2200,
};

export const TUNE_UPGRADES = [
  { id: 'engine', name: 'ENGINE TORQUE', baseCost: 240, step: 220, maxRank: 5 },
  { id: 'grip',   name: 'ALL-TERRAIN GRIP', baseCost: 220, step: 200, maxRank: 5 },
  { id: 'nitro',  name: 'NITRO INJECTOR', baseCost: 260, step: 220, maxRank: 5 },
  { id: 'gadget', name: 'TACTICAL CAPACITOR', baseCost: 280, step: 240, maxRank: 5 },
];

export const MATCH_SHOP_ITEMS = [
  { id: 'nitro_pack',  name: 'NITRO CANISTER',    desc: 'Fill +75% earned Nitro', cost: 50, roles: ['runner', 'police'] },
  { id: 'gadget_refill', name: 'GADGET REFILL',   desc: '+1 Cryo / Radar charge', cost: 65, roles: ['runner', 'police'] },
  { id: 'emp_shield',  name: 'EMP SHIELD',        desc: 'Blocks EMP lock for 4s', cost: 80, roles: ['runner'] },
  { id: 'repair',      name: 'TIRE & COIL RESET', desc: 'Fixes spikes / unfreeze', cost: 45, roles: ['runner', 'police'] },
  { id: 'rig_upgrade', name: 'COIN RIG UPGRADE',  desc: '+1.5 CR/s this match',   cost: 120, roles: ['runner', 'police'] },
];

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        credits: Number.isFinite(parsed.credits) ? Math.max(0, Math.floor(parsed.credits)) : 320,
        unlockedCars: Array.isArray(parsed.unlockedCars) ? parsed.unlockedCars : ['gt_coupe'],
        ranks: { engine: 0, grip: 0, nitro: 0, gadget: 0, ...(parsed.ranks || {}) },
        stats: { arrests: 0, escapes: 0, wins: 0, ...(parsed.stats || {}) },
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    credits: 320, // generous starter purse so players can try Pit Bay right away!
    unlockedCars: ['gt_coupe'],
    ranks: { engine: 0, grip: 0, nitro: 0, gadget: 0 },
    stats: { arrests: 0, escapes: 0, wins: 0 },
  };
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore quota errors
  }
}

export function createEconomySession(save, role) {
  return {
    save,
    role,
    matchEarned: 0,
    lastPersistAt: 0,
    rigLevel: 1,         // Mk.1 -> Mk.4 (+1.5 CR/s per level in match)
    arrestStacks: 0,     // Police permanent +2 CR/s per arrest (cap +12 CR/s!)
    ratePerSec: role === 'police' ? 3.0 : 2.5,
    accum: 0,
    pendingTick: false,

    // Live Risk-Reward Combo state
    combo: 1,
    comboScore: 0,
    comboTimer: 0,
    comboEvents: 0,
    maxCombo: 1,
    lastComboKind: null,
  };
}

export function getUpgradeCost(upg, currentRank) {
  if (currentRank >= upg.maxRank) return Infinity;
  return upg.baseCost + currentRank * upg.step;
}

export function getRigCost(rigLevel) {
  if (rigLevel === 1) return 120;
  if (rigLevel === 2) return 240;
  if (rigLevel === 3) return 380;
  return Infinity;
}

export function awardCredits(econ, amount) {
  if (!Number.isFinite(amount)) return 0;
  const n = Math.max(0, Math.round(amount));
  if (n <= 0) return 0;
  econ.save.credits += n;
  econ.matchEarned += n;
  econ.lastPersistAt = econ.matchEarned;
  persistSave(econ.save);
  return n;
}

export function spendCredits(econ, cost) {
  if (cost <= 0 || !Number.isFinite(cost)) return false;
  if (econ.save.credits < cost) return false;
  econ.save.credits -= cost;
  persistSave(econ.save);
  return true;
}

/**
 * Registers a risky gameplay event to build the live 1x..5x Combo Multiplier.
 * Kinds: 'near_miss' | 'drift' | 'smash' | 'air' | 'takedown' | 'contract' | 'emp_break'
 * Works with either an `econ` session or `match` state object.
 */
export function registerComboEvent(target, kind, basePoints = null) {
  if (!target) {
    return { combo: 1, comboScore: 0, pointsAwarded: 0, bonusCr: 0, comboTimer: 0 };
  }

  const pts = Number.isFinite(basePoints) && basePoints > 0
    ? basePoints
    : (COMBO_POINTS[kind] || 60);

  const curCombo = Math.max(1, Math.min(COMBO_MAX, target.combo || 1));
  const curEvents = (target.comboEvents || 0) + 1;

  // Major events step combo immediately; steady events ramp smoothly every 2 actions
  const majorEvent = kind === 'takedown' || kind === 'contract' || kind === 'emp_break' || kind === 'near_miss';
  const nextCombo = Math.min(
    COMBO_MAX,
    majorEvent ? curCombo + 1 : Math.min(COMBO_MAX, 1 + Math.floor(curEvents / 2))
  );

  const pointsAwarded = Math.round(pts * nextCombo);
  target.combo = nextCombo;
  target.comboEvents = curEvents;
  target.comboScore = (target.comboScore || 0) + pointsAwarded;
  target.comboTimer = COMBO_DECAY_TIME;
  target.maxCombo = Math.max(target.maxCombo || 1, nextCombo);
  target.lastComboKind = kind;

  const bonusCr = Math.max(0, Math.round((pointsAwarded / 14)));
  if (target.save && bonusCr > 0) {
    awardCredits(target, bonusCr);
  }

  return {
    combo: target.combo,
    comboScore: target.comboScore,
    pointsAwarded,
    bonusCr,
    comboTimer: target.comboTimer,
    kind,
  };
}

/**
 * Decays the combo timer after 4.5s without action, resetting combo back to 1x.
 */
export function tickCombo(target, dt) {
  if (!target || !Number.isFinite(dt) || dt <= 0) return false;
  if ((target.comboTimer || 0) <= 0) return false;
  target.comboTimer = Math.max(0, target.comboTimer - dt);
  if (target.comboTimer <= 0) {
    target.combo = 1;
    target.comboScore = 0;
    target.comboEvents = 0;
    target.lastComboKind = null;
    return true; // combo expired
  }
  return false;
}

/**
 * Computes Heat 1->5 bounty multiplier scaling up to 3.5x at Heat 5.
 */
export function getHeatMultiplier(heatLevel = 1) {
  const table = [1.0, 1.4, 1.9, 2.6, 3.5];
  const idx = Math.max(0, Math.min(table.length - 1, Math.floor(heatLevel) - 1));
  return table[idx];
}

/**
 * Updates passive Coin Generator (/s) every frame with Heat 1->5 multiplier (up to 3.5x),
 * fair anti-camp & rubberband multipliers!
 */
export function tickCoinGenerator(econ, dt, ctx) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  // ctx: { role, speed, inBush, bushIdleTime, jailed, nearestPoliceDist, nearPrisonIdle, lastStand, perkCoinMult, arrestedCap, heatLevel, heatMultiplier, combo }
  tickCombo(econ, dt);

  let base = ctx.role === 'police' ? 3.0 : 2.5;
  base += (econ.rigLevel - 1) * 1.5;

  const heatMult = Number.isFinite(ctx.heatMultiplier)
    ? ctx.heatMultiplier
    : getHeatMultiplier(ctx.heatLevel || 1);

  if (ctx.role === 'police') {
    const cap = ctx.arrestedCap || 12;
    base += Math.min(cap, econ.arrestStacks * 2.0);
    base *= (1 + (heatMult - 1) * 0.55); // scales police pay with Heat pressure
    if (ctx.nearPrisonIdle) base *= 0.40; // anti-camp gate penalty!
  } else {
    if (ctx.jailed) {
      base = 0.8 + (econ.rigLevel - 1) * 0.4;
    } else {
      if (ctx.speed < 2.5 && !ctx.inBush) base *= 0.55;
      else if (ctx.inBush && (ctx.bushIdleTime || 0) > 25) base *= 0.35; // reward bold movement!

      // Heat Multiplier: closer chase & higher Heat = richer payout (up to 3.5x at Heat 5!)
      let pressureMult = 1.0;
      if (ctx.nearestPoliceDist < 48) pressureMult = Math.max(2.4, heatMult);
      else if (ctx.nearestPoliceDist < 95) pressureMult = Math.max(1.6, 1.0 + (heatMult - 1.0) * 0.72);
      else pressureMult = 1.0 + (heatMult - 1.0) * 0.35;
      base *= pressureMult;
    }
    if (ctx.lastStand) base *= 2.0; // dramatic rubberband comeback economy!
  }

  // Subtle combo flow bonus (up to +25% passive CR/s at 5x combo)
  const comboFactor = 1.0 + (Math.max(1, Math.min(COMBO_MAX, ctx.combo || econ.combo || 1)) - 1) * 0.0625;
  base *= comboFactor;

  base *= (ctx.perkCoinMult || 1.0);
  econ.ratePerSec = base;
  econ.accum += base * dt;
  if (econ.accum >= 1.0) {
    const whole = Math.floor(econ.accum);
    econ.accum -= whole;
    econ.save.credits += whole;
    econ.matchEarned += whole;
    econ.pendingTick = true;
    if (econ.matchEarned - econ.lastPersistAt >= 15) {
      econ.lastPersistAt = econ.matchEarned;
      persistSave(econ.save);
    }
  }
}
