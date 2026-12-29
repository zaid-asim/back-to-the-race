/**
 * AAA Device-Agnostic Action Input System
 *
 * Architecture:
 *   [KeyboardProvider] ─┐
 *   [GamepadProvider]  ─┼──► InputSystem Hub ──► Normalized Frame State:
 *   [TouchProvider]    ─┤     (Arbitration,       { throttle: 0..1, brake: 0..1,
 *   [Future Gyro/Net]  ─┘      Deadzone, Curve,     steer: -1..1 (+1 LEFT),
 *                              Multi-Bind, Edges)   handbrake: bool,
 *                                                   held: Set, pressed: Set }
 *
 * Multi-Binding Support:
 *   Every semantic action accepts MULTIPLE keyboard codes AND MULTIPLE gamepad
 *   button indices (e.g., Nitro = ShiftLeft | ShiftRight | KeyX | Gamepad A | RB/R1).
 *   Bindings persist automatically in localStorage (`btr_bindings_v1`).
 *
 * Adding a new input device later (Steering Wheel, WebXR, Gyro, Network Remote,
 * Replay Playback) requires ZERO changes to physics or main.js — just call:
 *   inputSystem.registerProvider({ id, read(dt) { return partialState; }, reset() {} });
 */

const BINDINGS_STORAGE_KEY = 'btr_bindings_v1';

export const DEFAULT_KEY_BINDINGS = {
  throttle:     ['KeyW', 'ArrowUp'],
  brake:        ['KeyS', 'ArrowDown'],
  steerLeft:    ['KeyA', 'ArrowLeft'],
  steerRight:   ['KeyD', 'ArrowRight'],
  handbrake:    ['Space'],
  nitro:        ['ShiftLeft', 'ShiftRight', 'KeyX'],
  gadget1:      ['KeyE', 'KeyF'],   // Cryo Freezer (Runner) / EMP Charge (Police)
  gadget2:      ['KeyQ'],           // Smoke Decoy (Runner) / Radar Sweep (Police)
  lights:       ['KeyH'],           // Headlights / Stealth toggle
  escape:       ['KeyG'],           // 10s Jailbreak Hold at Prison Gate
  pitShop:      ['KeyB'],           // Open Pit / Service Bay Shop
  camCycle:     ['KeyC'],
  weatherCycle: ['KeyT'],
  muteToggle:   ['KeyM'],
  pause:        ['Escape', 'KeyP'],
};

/**
 * Standard W3C Gamepad API Mapping (Xbox / PlayStation / DualSense / Switch Pro)
 *   Analog Axes:   Left Stick X (axes[0]) -> steering (+1 LEFT, -1 RIGHT)
 *                  RT/R2 (buttons[7])     -> analog throttle (0..1)
 *                  LT/L2 (buttons[6])     -> analog brake/reverse (0..1)
 *   Multi-Buttons: Nitro = A/Cross (0) OR RB/R1 (5)
 *                  Handbrake/Drift = B/Circle (1)
 *                  Gadget 1 (Freeze/EMP) = X/Square (2)
 *                  Gadget 2 (Smoke/Radar) = Y/Triangle (3)
 *                  Lights/Stealth = LB/L1 (4)
 *                  Escape Gate = D-Pad Up (12) OR L3 (10)
 *                  Pit Shop = D-Pad Down (13)
 *                  Camera = View/Share (8), Pause = Menu/Options (9), Time = R3 (11)
 */
export const DEFAULT_GAMEPAD_BINDINGS = {
  handbrake:    [1],
  nitro:        [0, 5],
  gadget1:      [2],
  gadget2:      [3],
  lights:       [4],
  escape:       [12, 10],
  pitShop:      [13],
  camCycle:     [8],
  weatherCycle: [11],
  pause:        [9],
};

const EDGE_ACTIONS = [
  'nitro', 'gadget1', 'gadget2', 'lights', 'escape',
  'pitShop', 'camCycle', 'weatherCycle', 'muteToggle', 'pause',
];

function applyDeadzone(val, deadzone = 0.14, expo = 1.35) {
  const mag = Math.abs(val);
  if (mag <= deadzone) return 0;
  const norm = (mag - deadzone) / (1 - deadzone);
  return Math.sign(val) * Math.pow(Math.min(1, norm), expo);
}

function loadBindings() {
  try {
    const raw = localStorage.getItem(BINDINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        keys: { ...DEFAULT_KEY_BINDINGS, ...(parsed.keys || {}) },
        gamepad: { ...DEFAULT_GAMEPAD_BINDINGS, ...(parsed.gamepad || {}) },
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    keys: structuredClone ? structuredClone(DEFAULT_KEY_BINDINGS) : JSON.parse(JSON.stringify(DEFAULT_KEY_BINDINGS)),
    gamepad: structuredClone ? structuredClone(DEFAULT_GAMEPAD_BINDINGS) : JSON.parse(JSON.stringify(DEFAULT_GAMEPAD_BINDINGS)),
  };
}

function saveBindings(keyBindings, padBindings) {
  try {
    localStorage.setItem(BINDINGS_STORAGE_KEY, JSON.stringify({ keys: keyBindings, gamepad: padBindings }));
  } catch {
    // ignore quota errors
  }
}

/**
 * Built-in Multi-Binding Remappable Keyboard Provider
 */
export function createKeyboardProvider(bindings) {
  const heldCodes = new Set();
  const pendingEdges = new Set();
  const codeToActions = new Map();

  function rebuildMap() {
    codeToActions.clear();
    for (const [action, codes] of Object.entries(bindings)) {
      for (const c of codes) {
        let list = codeToActions.get(c);
        if (!list) { list = []; codeToActions.set(c, list); }
        list.push(action);
      }
    }
  }
  rebuildMap();

  const onKeyDown = (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    const isFirst = !heldCodes.has(e.code);
    heldCodes.add(e.code);
    if (isFirst) {
      const acts = codeToActions.get(e.code);
      if (acts) {
        for (const act of acts) {
          if (EDGE_ACTIONS.includes(act)) pendingEdges.add(act);
        }
      }
    }
  };

  const onKeyUp = (e) => { heldCodes.delete(e.code); };
  const clear = () => { heldCodes.clear(); pendingEdges.clear(); };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);

  const hasAny = (action) => (bindings[action] || []).some((c) => heldCodes.has(c));

  return {
    id: 'keyboard',
    read() {
      const throttle = hasAny('throttle') ? 1 : 0;
      const brake = hasAny('brake') ? 1 : 0;
      const steer = (hasAny('steerLeft') ? 1 : 0) - (hasAny('steerRight') ? 1 : 0);
      const handbrake = hasAny('handbrake');
      const held = [];
      for (const act of EDGE_ACTIONS) {
        if (hasAny(act)) held.push(act);
      }
      const pressed = Array.from(pendingEdges);
      pendingEdges.clear();
      const active = throttle > 0 || brake > 0 || steer !== 0 || handbrake || pressed.length > 0 || held.length > 0;
      return { throttle, brake, steer, handbrake, held, pressed, active };
    },
    rebind(action, codes) {
      bindings[action] = Array.isArray(codes) ? codes : [codes];
      rebuildMap();
    },
    reset: clear,
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
    },
  };
}

/**
 * Built-in Native W3C Gamepad API Provider (Multi-Binding + Analog + Rumble!)
 */
export function createGamepadProvider(bindings) {
  const prevActionHeld = new Set();
  let lastIndex = -1;

  function getActivePad() {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        lastIndex = i;
        return pads[i];
      }
    }
    return null;
  }

  return {
    id: 'gamepad',
    read() {
      const pad = getActivePad();
      if (!pad) return { throttle: 0, brake: 0, steer: 0, handbrake: false, held: [], pressed: [], active: false };

      // Analog stick steering (+ optional D-pad L/R buttons 14/15)
      let steer = applyDeadzone(-(pad.axes[0] || 0), 0.14, 1.35);
      if (Math.abs(steer) < 0.05) {
        const dl = pad.buttons[14]?.pressed ? 1 : 0;
        const dr = pad.buttons[15]?.pressed ? 1 : 0;
        steer = dl - dr;
      }

      const throttle = Math.min(1, Math.max(0, pad.buttons[7]?.value || 0));
      const brake = Math.min(1, Math.max(0, pad.buttons[6]?.value || 0));
      const handbrake = (bindings.handbrake || []).some((idx) => Boolean(pad.buttons[idx]?.pressed));

      const held = [];
      const pressed = [];
      for (const action of EDGE_ACTIONS) {
        const indices = bindings[action] || [];
        const isDown = indices.some((idx) => Boolean(pad.buttons[idx]?.pressed));
        if (isDown) {
          held.push(action);
          if (!prevActionHeld.has(action)) pressed.push(action);
          prevActionHeld.add(action);
        } else {
          prevActionHeld.delete(action);
        }
      }

      const active = throttle > 0.05 || brake > 0.05 || Math.abs(steer) > 0.05 || handbrake || pressed.length > 0;
      return { throttle, brake, steer, handbrake, held, pressed, active };
    },
    rebind(action, buttonIndices) {
      bindings[action] = Array.isArray(buttonIndices) ? buttonIndices : [buttonIndices];
    },
    rumble(strong = 0.4, weak = 0.2, durationMs = 120) {
      const pad = lastIndex >= 0 ? navigator.getGamepads?.()[lastIndex] : null;
      const act = pad?.vibrationActuator;
      if (act?.playEffect) {
        act.playEffect('dual-rumble', {
          duration: durationMs,
          strongMagnitude: Math.min(1, Math.max(0, strong)),
          weakMagnitude: Math.min(1, Math.max(0, weak)),
        }).catch(() => {});
      }
    },
    reset() { prevActionHeld.clear(); },
    destroy() {},
  };
}

/**
 * Master Action Input Hub
 */
export function createInputSystem(bus = null) {
  const saved = loadBindings();
  const providers = new Map();
  let lastActiveDevice = 'keyboard';
  const keyProvider = createKeyboardProvider(saved.keys);
  const padProvider = createGamepadProvider(saved.gamepad);
  providers.set(keyProvider.id, keyProvider);
  providers.set(padProvider.id, padProvider);

  const actionListeners = new Map();

  function registerProvider(provider) {
    if (!provider || !provider.id) return;
    providers.set(provider.id, provider);
  }

  function unregisterProvider(id) {
    const p = providers.get(id);
    if (p?.destroy) p.destroy();
    providers.delete(id);
  }

  function onAction(action, fn) {
    let set = actionListeners.get(action);
    if (!set) { set = new Set(); actionListeners.set(action, set); }
    set.add(fn);
    return () => set.delete(fn);
  }

  function triggerAction(action, device = 'ui') {
    const set = actionListeners.get(action);
    if (set) {
      for (const fn of set) fn({ action, device });
    }
    bus?.emit('input:action', { action, device });
  }

  function sample(dt) {
    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let handbrake = false;
    const heldThisFrame = new Set();
    const pressedThisFrame = new Set();

    for (const [id, prov] of providers.entries()) {
      const s = prov.read(dt);
      if (!s) continue;
      if (s.throttle > throttle) throttle = s.throttle;
      if (s.brake > brake) brake = s.brake;
      if (Math.abs(s.steer) > Math.abs(steer)) steer = s.steer;
      if (s.handbrake) handbrake = true;
      if (s.held?.length) {
        for (const a of s.held) heldThisFrame.add(a);
      }
      if (s.pressed?.length) {
        for (const a of s.pressed) {
          if (!pressedThisFrame.has(a)) {
            pressedThisFrame.add(a);
            triggerAction(a, id);
          }
        }
      }
      if (s.active && lastActiveDevice !== id) {
        lastActiveDevice = id;
        bus?.emit('input:deviceChanged', { device: id });
      }
    }

    return {
      throttle: Math.min(1, Math.max(0, throttle)),
      brake: Math.min(1, Math.max(0, brake)),
      steer: Math.min(1, Math.max(-1, steer)),
      handbrake,
      held: heldThisFrame,
      pressed: pressedThisFrame,
      activeDevice: lastActiveDevice,
    };
  }

  function rumble(strong = 0.4, weak = 0.2, durationMs = 120) {
    if (lastActiveDevice === 'gamepad') {
      padProvider.rumble(strong, weak, durationMs);
    } else if (lastActiveDevice === 'touch' && navigator.vibrate) {
      navigator.vibrate(Math.min(120, Math.round(durationMs * 0.5)));
    }
  }

  function resetAll() {
    for (const p of providers.values()) p.reset?.();
  }

  return {
    registerProvider,
    unregisterProvider,
    onAction,
    triggerAction,
    sample,
    rumble,
    resetAll,
    getActiveDevice: () => lastActiveDevice,
    getBindings: () => saved,
    rebindKey(action, codes) {
      keyProvider.rebind(action, codes);
      saveBindings(saved.keys, saved.gamepad);
    },
    rebindGamepad(action, buttonIndices) {
      padProvider.rebind(action, buttonIndices);
      saveBindings(saved.keys, saved.gamepad);
    },
    resetBindings() {
      const freshKeys = structuredClone ? structuredClone(DEFAULT_KEY_BINDINGS) : JSON.parse(JSON.stringify(DEFAULT_KEY_BINDINGS));
      const freshPad = structuredClone ? structuredClone(DEFAULT_GAMEPAD_BINDINGS) : JSON.parse(JSON.stringify(DEFAULT_GAMEPAD_BINDINGS));
      for (const k of Object.keys(saved.keys)) delete saved.keys[k];
      for (const k of Object.keys(saved.gamepad)) delete saved.gamepad[k];
      Object.assign(saved.keys, freshKeys);
      Object.assign(saved.gamepad, freshPad);
      for (const [act, codes] of Object.entries(DEFAULT_KEY_BINDINGS)) {
        keyProvider.rebind(act, [...codes]);
      }
      for (const [act, btns] of Object.entries(DEFAULT_GAMEPAD_BINDINGS)) {
        padProvider.rebind(act, [...btns]);
      }
      saveBindings(saved.keys, saved.gamepad);
    },
    getProviders: () => Array.from(providers.keys()),
  };
}
