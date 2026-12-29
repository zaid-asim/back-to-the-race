/**
 * Multi-Touch & Desktop Mouse Input Provider ("Back To The Race").
 *
 * Plugs directly into src/core/inputSystem.js via:
 *   inputSystem.registerProvider(createTouchControls(elements, { onFirstInteract }));
 *
 * Keyboard and Gamepad inputs are owned by inputSystem.js — this module binds
 * ZERO keydown/keyup listeners to prevent duplicate events.
 *
 * Conventions (matches src/physics/vehicleSim.js & src/core/inputSystem.js):
 * - steer: +1 = LEFT, -1 = RIGHT
 * - throttle: 0..1 (dedicated Gas pedal — no forced auto-gas)
 * - brake: 0..1 (dedicated Brake/Reverse pedal)
 * - handbrake: boolean (Drift button)
 * - pressed: array of rising-edge action names drained once per read(dt):
 *   'nitro' | 'gadget1' | 'gadget2' | 'lights' | 'escape' | 'pitShop'
 *
 * Touch/mouse collision safety:
 * - Native touchstart/touchmove/touchend/touchcancel ({ passive: false }) tracking
 *   exact touch.identifier values in Sets for full simultaneous multi-touch.
 * - Separate desktop mousedown/mousemove/mouseup fallback that completely ignores
 *   synthetic mouse events emitted within 800ms of any touch event.
 */

const STORAGE_KEY = 'btr_steer_mode';
const VALID_MODES = ['wheel', 'slider', 'buttons'];
const DEFAULT_MODE = 'wheel';

const MOUSE_SUPPRESS_MS = 800;
const MAX_WHEEL_DEG = 135;
const WHEEL_DEAD_RADIUS_PX = 10;
const WHEEL_RETURN_RATE = 10.5;   // exponential spring return (1/s)
const SLIDER_RETURN_RATE = 12.0;  // exponential spring return (1/s)
const SLIDER_HALF_TRAVEL_RATIO = 0.44;
const SLIDER_THUMB_HALF_PCT = 42; // maps [+1, -1] -> [8%, 92%] inside track

// Progressive steering ramp rates (units/s) for button steering mode
const STEER_RAMP_IN = 6.2;
const STEER_RAMP_COUNTER = 9.5;
const STEER_RAMP_OUT = 8.5;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function shortestAngleDeltaDeg(fromDeg, toDeg) {
  let delta = (toDeg - fromDeg) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

function rampValue(current, target, dt, rateIn, rateCounter, rateOut) {
  if (dt <= 0 || current === target) return current;
  let rate = rateOut;
  if (target !== 0) {
    // Reversing across zero ramps faster for crisp counter-steer.
    rate = current !== 0 && Math.sign(current) !== Math.sign(target) ? rateCounter : rateIn;
  }
  const step = rate * dt;
  if (Math.abs(target - current) <= step) return target;
  return current + Math.sign(target - current) * step;
}

function loadSavedMode() {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (saved && VALID_MODES.includes(saved)) return saved;
  } catch {
    // Ignore storage access errors (private browsing / sandboxed iframes).
  }
  return DEFAULT_MODE;
}

function saveMode(mode) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors.
  }
}

function detectTouchDevice() {
  if (typeof window === 'undefined') return false;
  if ('ontouchstart' in window) return true;
  if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse)').matches;
  }
  return false;
}

export function createTouchControls(elements = {}, callbacks = {}) {
  const {
    wheelWrap,
    wheelDisc,
    steerDegEl,
    sliderWrap,
    sliderThumb,
    btnsWrap,
    btnLeft,
    btnRight,
    btnGas,
    btnBrake,
    btnDrift,
    btnNitro,
    btnGadget1,
    btnGadget2,
    btnLights,
    btnEscapeGate,
    btnPitShop,
  } = elements;

  const isTouchDevice = detectTouchDevice();
  let mode = loadSavedMode();
  let hasInteracted = false;
  let lastTouchAt = -Infinity;

  // Listener cleanup registry
  const cleanups = [];
  function on(target, event, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(event, handler, options);
    cleanups.push(() => target.removeEventListener(event, handler, options));
  }

  function triggerFirstInteract() {
    if (!hasInteracted) {
      hasInteracted = true;
      callbacks.onFirstInteract?.();
    }
  }

  function markTouch() {
    lastTouchAt = nowMs();
    triggerFirstInteract();
  }

  function isSyntheticMouseBlocked() {
    return nowMs() - lastTouchAt < MOUSE_SUPPRESS_MS;
  }

  // --- Steering State ---
  // Wheel uses screen rotation degrees: negative = CCW (LEFT / +1), positive = CW (RIGHT / -1)
  let wheelTouchId = null;
  let wheelMouse = false;
  let wheelPrevAngleDeg = null;
  let wheelAngleDeg = 0;

  // Slider uses normalized steering directly: +1 = LEFT, -1 = RIGHT
  let sliderTouchId = null;
  let sliderMouse = false;
  let sliderVal = 0;

  // Progressive button steering ramp: +1 = LEFT, -1 = RIGHT
  let steerRamp = 0;

  // --- Pending Edge Actions (drained once per read()) ---
  const pendingEdges = new Set();

  // --- Hold State Sets (keyed by exact touch.identifier) ---
  const touchSets = new Map();    // name -> Set<touchId>
  const mouseFlags = new Map();   // name -> boolean
  const holdElements = new Map(); // name -> HTMLElement | undefined

  function registerHold(name, el) {
    touchSets.set(name, new Set());
    mouseFlags.set(name, false);
    holdElements.set(name, el);
  }

  registerHold('left', btnLeft);
  registerHold('right', btnRight);
  registerHold('gas', btnGas);
  registerHold('brake', btnBrake);
  registerHold('drift', btnDrift);
  registerHold('nitro', btnNitro);
  registerHold('gadget1', btnGadget1);
  registerHold('gadget2', btnGadget2);
  registerHold('lights', btnLights);
  registerHold('escape', btnEscapeGate);
  registerHold('pitShop', btnPitShop);

  // Cached DOM strings to avoid redundant style/text writes
  let lastWheelTransform = '';
  let lastSteerDegText = '';
  let lastSliderLeft = '';

  function isHoldActive(name) {
    return touchSets.get(name).size > 0 || Boolean(mouseFlags.get(name));
  }

  function syncHoldVisual(name) {
    const el = holdElements.get(name);
    if (!el) return;
    el.classList.toggle('active', isHoldActive(name));
  }

  function syncAllHoldVisuals() {
    for (const name of touchSets.keys()) syncHoldVisual(name);
    wheelWrap?.classList.toggle('active', wheelTouchId !== null || wheelMouse);
    sliderWrap?.classList.toggle('active', sliderTouchId !== null || sliderMouse);
  }

  function syncModeVisibility() {
    wheelWrap?.classList.toggle('hidden', mode !== 'wheel');
    sliderWrap?.classList.toggle('hidden', mode !== 'slider');
    btnsWrap?.classList.toggle('hidden', mode !== 'buttons');
  }

  function syncVisuals() {
    if (wheelDisc) {
      const transformStr = `rotate(${wheelAngleDeg.toFixed(1)}deg)`;
      if (transformStr !== lastWheelTransform) {
        wheelDisc.style.transform = transformStr;
        lastWheelTransform = transformStr;
      }
    }
    if (steerDegEl) {
      // Avoid displaying "-0°"
      const rounded = Math.round(wheelAngleDeg) || 0;
      const degStr = `${rounded}°`;
      if (degStr !== lastSteerDegText) {
        steerDegEl.textContent = degStr;
        lastSteerDegText = degStr;
      }
    }
    if (sliderThumb) {
      // +1 (left) -> 8%, 0 (center) -> 50%, -1 (right) -> 92%
      const leftStr = `${(50 - sliderVal * SLIDER_THUMB_HALF_PCT).toFixed(2)}%`;
      if (leftStr !== lastSliderLeft) {
        sliderThumb.style.left = leftStr;
        lastSliderLeft = leftStr;
      }
    }
  }

  // --- Wheel & Slider Geometry Helpers ---
  const wheelTarget = wheelWrap || wheelDisc;
  const sliderTarget = sliderWrap || sliderThumb;

  function getWheelPointerAngle(clientX, clientY) {
    if (!wheelTarget) return null;
    const rect = wheelTarget.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width * 0.5);
    const dy = clientY - (rect.top + rect.height * 0.5);
    if (Math.hypot(dx, dy) < WHEEL_DEAD_RADIUS_PX) return null;
    return (Math.atan2(dy, dx) * 180) / Math.PI;
  }

  function updateWheelFromPoint(clientX, clientY) {
    const currAngleDeg = getWheelPointerAngle(clientX, clientY);
    if (currAngleDeg === null) return;
    if (wheelPrevAngleDeg === null) {
      wheelPrevAngleDeg = currAngleDeg;
      return;
    }
    const delta = shortestAngleDeltaDeg(wheelPrevAngleDeg, currAngleDeg);
    wheelPrevAngleDeg = currAngleDeg;
    // Screen coords: dragging CCW / top-left gives negative delta -> negative CSS rotate -> positive (+1) LEFT steer.
    wheelAngleDeg = clamp(wheelAngleDeg + delta, -MAX_WHEEL_DEG, MAX_WHEEL_DEG);
    syncVisuals();
  }

  function updateSliderFromPoint(clientX) {
    if (!sliderTarget) return;
    const rect = sliderTarget.getBoundingClientRect();
    const halfSpan = Math.max(24, rect.width * SLIDER_HALF_TRAVEL_RATIO);
    const normX = (clientX - (rect.left + rect.width * 0.5)) / halfSpan;
    // Invert horizontal offset so left = +1 (LEFT), right = -1 (RIGHT).
    sliderVal = clamp(-normX, -1, 1);
    syncVisuals();
  }

  function releaseWheel() {
    wheelTouchId = null;
    wheelMouse = false;
    wheelPrevAngleDeg = null;
    wheelWrap?.classList.toggle('active', false);
  }

  function releaseSlider() {
    sliderTouchId = null;
    sliderMouse = false;
    sliderWrap?.classList.toggle('active', false);
  }

  function preventCtx(el) {
    if (!el) return;
    on(el, 'contextmenu', (e) => {
      if (e.cancelable) e.preventDefault();
    });
  }

  // --- Bind Steering Wheel ---
  if (wheelTarget) {
    preventCtx(wheelTarget);
    on(wheelTarget, 'touchstart', (e) => {
      if (e.cancelable) e.preventDefault();
      markTouch();
      if (wheelTouchId !== null) return; // keep first steering finger locked
      const t = e.changedTouches[0];
      if (!t) return;
      wheelTouchId = t.identifier;
      wheelPrevAngleDeg = getWheelPointerAngle(t.clientX, t.clientY);
      wheelWrap?.classList.toggle('active', true);
    }, { passive: false });

    on(wheelTarget, 'touchmove', (e) => {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    on(wheelTarget, 'mousedown', (e) => {
      if (e.button !== 0 || isSyntheticMouseBlocked()) return;
      triggerFirstInteract();
      if (e.cancelable) e.preventDefault();
      wheelMouse = true;
      wheelPrevAngleDeg = getWheelPointerAngle(e.clientX, e.clientY);
      wheelWrap?.classList.toggle('active', true);
    });
  }

  // --- Bind Steering Slider ---
  if (sliderTarget) {
    preventCtx(sliderTarget);
    on(sliderTarget, 'touchstart', (e) => {
      if (e.cancelable) e.preventDefault();
      markTouch();
      if (sliderTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      sliderTouchId = t.identifier;
      updateSliderFromPoint(t.clientX);
      sliderWrap?.classList.toggle('active', true);
    }, { passive: false });

    on(sliderTarget, 'touchmove', (e) => {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    on(sliderTarget, 'mousedown', (e) => {
      if (e.button !== 0 || isSyntheticMouseBlocked()) return;
      triggerFirstInteract();
      if (e.cancelable) e.preventDefault();
      sliderMouse = true;
      updateSliderFromPoint(e.clientX);
      sliderWrap?.classList.toggle('active', true);
    });
  }

  // --- Bind Multi-Touch Hold & Rising-Edge Action Buttons ---
  function bindButton(name, edgeAction = null) {
    const el = holdElements.get(name);
    if (!el) return;
    const set = touchSets.get(name);
    preventCtx(el);

    on(el, 'touchstart', (e) => {
      if (e.cancelable) e.preventDefault();
      markTouch();
      const wasPressed = set.size > 0 || Boolean(mouseFlags.get(name));
      for (let i = 0; i < e.changedTouches.length; i++) {
        set.add(e.changedTouches[i].identifier);
      }
      syncHoldVisual(name);
      if (!wasPressed && edgeAction) pendingEdges.add(edgeAction);
    }, { passive: false });

    on(el, 'touchmove', (e) => {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    on(el, 'touchend', (e) => {
      if (e.cancelable) e.preventDefault();
      lastTouchAt = nowMs();
      for (let i = 0; i < e.changedTouches.length; i++) {
        set.delete(e.changedTouches[i].identifier);
      }
      syncHoldVisual(name);
    }, { passive: false });

    on(el, 'touchcancel', (e) => {
      lastTouchAt = nowMs();
      for (let i = 0; i < e.changedTouches.length; i++) {
        set.delete(e.changedTouches[i].identifier);
      }
      syncHoldVisual(name);
    }, { passive: false });

    on(el, 'mousedown', (e) => {
      if (e.button !== 0 || isSyntheticMouseBlocked()) return;
      triggerFirstInteract();
      if (e.cancelable) e.preventDefault();
      const wasPressed = set.size > 0 || Boolean(mouseFlags.get(name));
      mouseFlags.set(name, true);
      syncHoldVisual(name);
      if (!wasPressed && edgeAction) pendingEdges.add(edgeAction);
    });
  }

  preventCtx(btnsWrap);
  bindButton('left');
  bindButton('right');
  bindButton('gas');
  bindButton('brake');
  bindButton('drift');
  bindButton('nitro', 'nitro');
  bindButton('gadget1', 'gadget1');
  bindButton('gadget2', 'gadget2');
  bindButton('lights', 'lights');
  bindButton('escape', 'escape');
  bindButton('pitShop', 'pitShop');

  // --- Global Touch Tracking (tracks drags outside bounds & guarantees clean release) ---
  function handleGlobalTouchMove(e) {
    lastTouchAt = nowMs();
    let handled = false;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (wheelTouchId !== null && t.identifier === wheelTouchId) {
        updateWheelFromPoint(t.clientX, t.clientY);
        handled = true;
      } else if (sliderTouchId !== null && t.identifier === sliderTouchId) {
        updateSliderFromPoint(t.clientX);
        handled = true;
      }
    }
    if (handled && e.cancelable) e.preventDefault();
  }

  function handleGlobalTouchEnd(e) {
    lastTouchAt = nowMs();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const id = e.changedTouches[i].identifier;
      if (id === wheelTouchId) releaseWheel();
      if (id === sliderTouchId) releaseSlider();
      for (const [name, set] of touchSets) {
        if (set.delete(id)) syncHoldVisual(name);
      }
    }
  }

  on(window, 'touchmove', handleGlobalTouchMove, { passive: false });
  on(window, 'touchend', handleGlobalTouchEnd, { passive: false });
  on(window, 'touchcancel', handleGlobalTouchEnd, { passive: false });

  // --- Global Desktop Mouse Fallback (ignores synthetic events within 800ms of touch) ---
  on(window, 'mousemove', (e) => {
    if (isSyntheticMouseBlocked()) return;
    if (wheelMouse) updateWheelFromPoint(e.clientX, e.clientY);
    if (sliderMouse) updateSliderFromPoint(e.clientX);
  });

  on(window, 'mouseup', () => {
    if (isSyntheticMouseBlocked()) return;
    if (wheelMouse) releaseWheel();
    if (sliderMouse) releaseSlider();
    for (const name of mouseFlags.keys()) {
      if (mouseFlags.get(name)) {
        mouseFlags.set(name, false);
        syncHoldVisual(name);
      }
    }
  });

  // --- Clear Stuck Inputs on Blur / Visibility Loss ---
  function clearActiveInputs() {
    pendingEdges.clear();
    releaseWheel();
    releaseSlider();
    for (const set of touchSets.values()) set.clear();
    for (const name of mouseFlags.keys()) mouseFlags.set(name, false);
    wheelAngleDeg = 0;
    sliderVal = 0;
    steerRamp = 0;
    syncAllHoldVisuals();
    syncVisuals();
  }

  on(window, 'blur', clearActiveInputs);
  if (typeof document !== 'undefined') {
    on(document, 'visibilitychange', () => {
      if (document.hidden) clearActiveInputs();
    });
  }

  function releaseSteeringOnly() {
    releaseWheel();
    releaseSlider();
    touchSets.get('left').clear();
    touchSets.get('right').clear();
    mouseFlags.set('left', false);
    mouseFlags.set('right', false);
    wheelAngleDeg = 0;
    sliderVal = 0;
    steerRamp = 0;
    syncHoldVisual('left');
    syncHoldVisual('right');
    syncVisuals();
  }

  function setMode(nextMode) {
    if (!VALID_MODES.includes(nextMode)) return mode;
    if (nextMode !== mode) {
      mode = nextMode;
      saveMode(mode);
      releaseSteeringOnly();
    }
    syncModeVisibility();
    return mode;
  }

  function cycleMode() {
    const idx = VALID_MODES.indexOf(mode);
    return setMode(VALID_MODES[(idx + 1) % VALID_MODES.length]);
  }

  function read(dt = 0) {
    const safeDt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));

    let steer = 0;
    let steerHeld = false;

    if (mode === 'wheel') {
      steerHeld = wheelTouchId !== null || wheelMouse;
      if (!steerHeld) {
        wheelAngleDeg *= Math.exp(-WHEEL_RETURN_RATE * safeDt);
        if (Math.abs(wheelAngleDeg) < 0.25) wheelAngleDeg = 0;
      }
      steer = clamp(-wheelAngleDeg / MAX_WHEEL_DEG, -1, 1);
      sliderVal = 0;
      steerRamp = 0;
    } else if (mode === 'slider') {
      steerHeld = sliderTouchId !== null || sliderMouse;
      if (!steerHeld) {
        sliderVal *= Math.exp(-SLIDER_RETURN_RATE * safeDt);
        if (Math.abs(sliderVal) < 0.005) sliderVal = 0;
      }
      steer = clamp(sliderVal, -1, 1);
      wheelAngleDeg = 0;
      steerRamp = 0;
    } else {
      const leftHeld = isHoldActive('left');
      const rightHeld = isHoldActive('right');
      steerHeld = leftHeld || rightHeld;
      const target = (leftHeld ? 1 : 0) + (rightHeld ? -1 : 0);
      steerRamp = rampValue(steerRamp, target, safeDt, STEER_RAMP_IN, STEER_RAMP_COUNTER, STEER_RAMP_OUT);
      if (target === 0 && Math.abs(steerRamp) < 0.005) steerRamp = 0;
      steer = clamp(steerRamp, -1, 1);
      wheelAngleDeg = 0;
      sliderVal = 0;
    }

    if (steer === 0) steer = 0; // normalize -0 to 0

    syncVisuals();

    const throttle = isHoldActive('gas') ? 1 : 0;
    const brake = isHoldActive('brake') ? 1 : 0;
    const handbrake = isHoldActive('drift');
    const pressed = Array.from(pendingEdges);
    pendingEdges.clear();

    const active = throttle > 0 || brake > 0 || handbrake || steerHeld || pressed.length > 0;
    return { throttle, brake, steer, handbrake, pressed, active };
  }

  function destroy() {
    clearActiveInputs();
    while (cleanups.length > 0) {
      cleanups.pop()();
    }
  }

  // Initial DOM sync
  syncModeVisibility();
  syncAllHoldVisuals();
  syncVisuals();

  return {
    id: 'touch',
    read,
    getMode: () => mode,
    setMode,
    cycleMode,
    reset: clearActiveInputs,
    destroy,
    isTouchDevice,
  };
}
