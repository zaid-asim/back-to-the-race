# Back To The Race — System Architecture & Expansion Guide

> Designed for **zero-spaghetti modularity**, **device-agnostic input**, **single-player smart AI today**, and **clean drop-in expansion** (WebRTC/WebSocket multiplayer, steering wheels, gyro/tilt, replay recording, new gadgets, new districts, new perks).

---

## 1. End-to-End Frame Data Flow

```mermaid
flowchart LR
    subgraph Input["Device-Agnostic Input Hub (src/core/inputSystem.js)"]
      K["KeyboardProvider (Remappable)"]
      G["GamepadProvider (W3C + Rumble)"]
      T["TouchProvider (Wheel / Slider / Buttons)"]
      F["Future: Gyro / Wheel / Net / Replay"]
    end

    subgraph Core["Core Simulation & Decoupled Bus"]
      BUS["EventBus (src/core/eventBus.js)"]
      MS["MatchState & Perks (src/core/matchState.js)"]
      EC["Economy & Coin Gen (src/core/economy.js)"]
      VS["VehicleSim 120Hz (src/physics/vehicleSim.js)"]
      RP["Rapier3D WASM (src/physics/rapierWorld.js)"]
      PS["PursuitSystem (src/systems/pursuitSystem.js)"]
      AI["PursuitAI Vision-Cone (src/vehicles/pursuitAI.js)"]
    end

    subgraph World["World & Presentation"]
      TD["TrackData + 100m Grid (src/world/trackData.js)"]
      TB["TrackBuilder (src/world/trackBuilder.js)"]
      WX["TSL Sky & VFX (src/effects/weatherAndParticles.js)"]
      AU["EngineAudio + Pursuit SFX (src/audio/engineAudio.js)"]
      UI["HUD, Minimap, Prison Overlay"]
    end

    K --> Input
    G --> Input
    T --> Input
    F -.-> Input
    Input --> VS
    Input --> PS
    VS --> TD
    VS --> BUS
    PS --> AI
    PS --> MS
    PS --> BUS
    AI --> TD
    MS --> EC
    BUS --> AU
    BUS --> WX
    BUS --> EC
    BUS --> UI
    RP --> TB
```

---

## 2. How to Plug In New Input Devices (Zero Changes to Physics!)

All physics & gameplay read **semantic actions**, never raw keys/touches:
- Continuous axes: `throttle` (`0..1`), `brake` (`0..1`), `steer` (`-1..+1`, **`+1 = LEFT`, `-1 = RIGHT`**)
- Boolean hold: `handbrake`
- Rising-edge actions: `'nitro'`, `'gadget1'`, `'gadget2'`, `'lights'`, `'escape'`, `'pitShop'`, `'camCycle'`, `'weatherCycle'`, `'muteToggle'`, `'pause'`

To add a **Gyroscope, USB Steering Wheel, AI Auto-Driver, or Network Remote Player**:

```js
inputSystem.registerProvider({
  id: 'my_device',
  read(dt) {
    return {
      throttle: 0..1,
      brake: 0..1,
      steer: -1..1, // +1 left, -1 right
      handbrake: false,
      pressed: [],  // e.g. ['nitro'] once on rising edge
      active: true,
    };
  },
  reset() {},
  destroy() {},
});
```

---

## 3. Directory & Contract Map

| File | Responsibility | Key Extension Point |
| :--- | :--- | :--- |
| `src/core/eventBus.js` | Pub/sub event bus decouples Audio, VFX, Economy, & UI | Subscribe with `bus.on('pursuit:arrest', fn)` |
| `src/core/inputSystem.js` | Action arbitration, deadzone/expo curves, Keyboard + Gamepad + Rumble | `registerProvider()` / `rebindKey()` |
| `src/ui/touchControls.js` | Touch-only provider (Analog Wheel, Slider, Progressive Buttons, Pedals) | Plugs directly into `inputSystem` |
| `src/core/matchState.js` | Pure state reducer for Lockdown / Free Roam / Race & Perk Draft Pool | Add perks to `RUNNER_PERKS` / `POLICE_PERKS` |
| `src/core/economy.js` | Single-currency `CR` save, Coin Generator `/s`, heat/anti-camp/rubberband | Add shop items to `MATCH_SHOP_ITEMS` |
| `src/physics/vehicleSim.js` | 120 Hz torque curve, 6-speed + Reverse `R`, surface drag, bush crawl | Tune `SURFACE_PROPS` / `GEAR_MAX_SPEEDS` |
| `src/world/trackData.js` | 1.84 km basin heightfield, dirt cuts, Prison pad, bushes, `100m` Spatial Grid | Add districts/maps to `TRACK_CONFIGS` |
| `src/world/trackBuilder.js` | Instanced scene builder, animated `PrisonGate`, Service Bays, foliage | Uses Blender GLBs + C99 PBR maps |
| `src/systems/pursuitSystem.js` | Vision cones + LOS, 8s EMP tether beam, Cryo, Radar Sweep, Spike Strips | Plug new gadgets cleanly here |
| `src/vehicles/pursuitAI.js` | Behavior-tree Police (LKP search, prison defense) & Runners (stealth, rescue) | Swap AI provider for WebRTC remote state |
| `src/ui/prisonOverlay.js` | 4-tab Sector-4 Detention UI (Solo Buffs, Team Assist, Shop, Spectator) | Add more micro-tasks in `renderBody()` |
| `src/ui/minimap.js` | Tactical basin radar (shortcuts, bushes, Prison alarm, stealth masking) | Mirrors exact `trackData` coordinates |
| `src/audio/engineAudio.js` | Web Audio V12 combustion + gear shifts + Doppler siren + EMP/Cryo SFX | Reacts directly to EventBus & physics state |
| `src/effects/weatherAndParticles.js` | TSL Rayleigh+Mie volumetric-cloud sky + smoke/dust/spark pools | Compatible with WebGPU (WGSL) & WebGL2 |
| `tools/texgen.c` | Standalone C99 pure-mathematical seamless PBR map generator | Run `./tools/texgen public/textures` |
| `blender/builders/*.py` | Blender 4.0.2 pure-shading `.glb` model generators (zero cartoon PNGs) | Add new cars/buildings/props cleanly |

---

## 4. Future Multiplayer Plug-In Path
When adding a real server (e.g., PartyKit / WebSocket / WebRTC):
1. Keep **one authoritative host** running `matchState`, `pursuitSystem`, and `economy`.
2. Each remote client simply registers a **`NetProvider`** for its own car input and mirrors peer `pos / yaw / speed / nitroTier / frozenTimer / jailed` snapshots onto cloned `buildPlayableCar()` rigs.
3. Because all local visuals/audio subscribe to **`EventBus`**, networked arrests, freezes, prison alarms, and jailbreaks animate identically with zero duplicated UI code!
