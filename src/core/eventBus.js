/**
 * Lightweight Decoupled Pub/Sub Event Bus
 * Lets Audio, VFX, Economy, Perks, HUD, & future Multiplayer/Replay systems
 * subscribe to game events cleanly without tight coupling in main.js.
 *
 * Canonical Events:
 *   'input:deviceChanged'  -> { device: 'keyboard'|'touch'|'gamepad' }
 *   'input:action'         -> { action: string, device: string }
 *   'car:gearShift'        -> { from, to }
 *   'car:jump'             -> { isBarrel }
 *   'car:land'             -> { airTime, isBarrel }
 *   'car:wallHit'          -> { impact }
 *   'car:surfaceChanged'   -> { from, to }
 *   'pursuit:spotted'      -> { targetId, copId }
 *   'pursuit:evaded'       -> { targetId }
 *   'pursuit:empStart'     -> { copId, targetId, duration }
 *   'pursuit:empBreak'     -> { copId, targetId, reason }
 *   'pursuit:arrest'       -> { copId, targetId }
 *   'pursuit:freeze'       -> { attackerId, targetId, duration }
 *   'pursuit:radarSweep'   -> { originCopId }
 *   'prison:escapeStart'   -> { actorId }
 *   'prison:escapeDone'    -> { actorId, freedCount }
 *   'prison:taskDone'      -> { taskId, cr }
 *   'economy:earned'       -> { amount, reason }
 *   'economy:spent'        -> { amount, itemId }
 *   'perk:earned'          -> { perk }
 */
export function createEventBus() {
  const listeners = new Map();

  function on(event, handler) {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  function emit(event, payload = undefined) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.warn(`[EventBus] Error in listener for "${event}":`, err);
      }
    }
  }

  function clear() {
    listeners.clear();
  }

  return { on, emit, clear };
}
