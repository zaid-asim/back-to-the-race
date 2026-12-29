# Back To The Race — LOCKDOWN: Multi-Agent `CHAT_HISTORY.md`

> **Synced Repository:** [`zaid-asim/back-to-the-race`](https://github.com/zaid-asim/back-to-the-race) (`origin/main`)  
> **Live GitHub Pages URL:** [https://zaid-asim.github.io/back-to-the-race/](https://zaid-asim.github.io/back-to-the-race/)  
> **Last Synced Commit:** `898625a` (`2026-12-27 16:09:30 UTC`) — *before this log commit*  
> **Local Workspace:** `/home/antigravity/neo-kyoto-horizon` (source) & `/home/antigravity/neo-kyoto-horizon/dist` (git repo → `origin/main`)

> [!NOTE]
> **Log Policy:** Raw internal chain-of-thought traces are intentionally omitted in favor of concise, **high-level reasoning summaries** (why each decision was made and what trade-offs mattered), while preserving user requests, agent outcomes, artifacts, commits, root causes, and multi-agent sync rules faithfully.  
> *Note on transcript reconstruction:* `.system_generated/logs/transcript.jsonl` was not present on disk in the caller artifact directory during initialization of this log; therefore, historical entries prior to this sync were reconstructed directly from the verified `dist/` git commit log, `ARCHITECTURE.md`, and all master plan artifacts on disk. Future turns MUST append verbatim user prompts and assistant outcomes below.

---

## Multi-Agent Sync Rules (READ BEFORE EDITING)

Any AI agent or developer joining **Back To The Race — LOCKDOWN** in parallel MUST follow these 4 rules:

1. **Read First:** Before editing code or assets, read this file's **Open Bugs & Parallel Audit Findings**, **Active Workstreams**, and the latest entry in the **Chronological Session Log**, plus [`ARCHITECTURE.md`](file:///home/antigravity/neo-kyoto-horizon/ARCHITECTURE.md).
2. **Never Edit the Same File in Parallel:** Coordinate ownership by module (e.g., `blender/builders/build_terrain.py`, `src/physics/`, `src/vehicles/pursuitAI.js`, `src/world/trackBuilder.js`, `src/ui/`). If two agents touch overlapping modules, serialize edits or hand off via this log.
3. **Always Append Every Session Turn:** After any meaningful change, append a new dated entry to the **Chronological Session Log** containing:
   - Verbatim user prompt (or task delegation summary)
   - High-level reasoning summary (root cause + trade-offs)
   - Files changed & artifacts created/updated
   - Build / test / verification result & commit hash
   - Newly discovered or resolved open bugs
   - **Never leak secrets, API keys, or auth tokens.**
4. **Protect GitHub Pages (`dist/` → `origin/main`):**
   - `/home/antigravity/neo-kyoto-horizon` is currently **NOT** a git repository.
   - `/home/antigravity/neo-kyoto-horizon/dist` **IS** the git repository pushed to `origin/main` serving `https://zaid-asim.github.io/back-to-the-race/`.
   - **NEVER wipe `dist/`** (especially `.git/`, `.nojekyll`, `index.html`, `assets/`, `hdr/`, `models/`, `textures/`). Keep `dist/CHAT_HISTORY.md` in sync alongside the built site so it stays readable at [`CHAT_HISTORY.md` on GitHub](https://github.com/zaid-asim/back-to-the-race/blob/main/CHAT_HISTORY.md) without breaking `index.html`.

---

## Repository & Deployment Topology

| Location | Git Status | Purpose |
| :--- | :--- | :--- |
| `/home/antigravity/neo-kyoto-horizon/` | Not a git repo | Source workspace (`src/`, `public/`, `blender/`, `tools/`, `ARCHITECTURE.md`, `CHAT_HISTORY.md`, `vite.config.js`, `package.json`). |
| `/home/antigravity/neo-kyoto-horizon/dist/` | `main` → `origin/main` (`https://github.com/zaid-asim/back-to-the-race.git`) | Built Vite production bundle + `.nojekyll` + `CHAT_HISTORY.md` served directly by GitHub Pages. |

### Key Source & Asset Layout
- **Core / State:** `src/core/{assets,economy,eventBus,inputSystem,matchState,textures}.js`
- **Physics:** `src/physics/{rapierWorld,vehicleSim}.js`
- **World / Rendering:** `src/world/{cityBuilder,livingWorld,roadNetwork,trackBuilder,trackData}.js`, `src/effects/weatherAndParticles.js`
- **Vehicles & Pursuit AI:** `src/vehicles/{pursuitAI,trafficAndAI,vehicleBuilder}.js`, `src/systems/pursuitSystem.js`
- **UI & Audio:** `src/ui/{minimap,prisonOverlay,touchControls}.js`, `src/audio/engineAudio.js`, `src/main.js`, `src/style.css`
- **Blender 4.0.2 Builders:** `blender/builders/{build_architecture,build_cars,build_props_hd,build_pursuit,build_terrain,build_trees}.py`, `blender/{generate_assets,generate_textures}.py`
- **Tools:** `tools/fetch_cc0_assets.py` (Poly Haven CC0 HDRIs & PBR), `tools/texgen.c` (C99 procedural PBR generator)
- **Public Models (`6.9 MB` across 22 `.glb` files):** `barrier_jersey`, `bush_stealth_cluster`, `car_gt_coupe`, `car_hyper_v12`, `car_muscle_rs`, `car_police_interceptor`, `prison_compound`, `prop_barricade`, `prop_nitro_bottle`, `prop_oil_drum`, `prop_traffic_cone`, `ramp_flat`, `rock_cliff_a`, `service_bay`, `terrain_alpine`, `terrain_riviera`, `town_building`, `traffic_sedan`, `tree_alpine_pine`, `tree_cypress`, `tree_stone_pine`, `tunnel_portal`
- **Public HDRIs (`4.9 MB`):** `alpine_crisp.hdr`, `amber_dusk.hdr`, `golden_coast.hdr`, `noon_clear.hdr`

---

## Artifacts Index

Base artifact directory: `/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/`

### Design & Engineering Plans
| Artifact | Updated (UTC) | Summary |
| :--- | :--- | :--- |
| [`back_to_the_race_master_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/back_to_the_race_master_plan.md) | `2026-12-26 17:53` | Original Asphalt 9-grade blueprint derived from 4 reference screenshots (coastal, quarry tunnel, sunlit town, alpine pass). |
| [`pursuit_master_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/pursuit_master_plan.md) | `2026-12-27 08:45` | LOCKDOWN free-roam Police Pursuit & Jailbreak overhaul plan (manual gas/brake/reverse, analog steering, Sector-4 Prison, stealth bushes, 8s EMP, Cryo Freezer, Coin Generator economy, perks, vision-cone AI). |
| [`aaa_overhaul_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/aaa_overhaul_plan.md) | `2026-12-27 14:10` | Root-cause engineering audit & AAA overhaul plan (physics→render interpolation, solid ramp collisions, Poly Haven CC0 HDRIs/1K PBR, Blender 4.0.2 sculpted terrains & HD props, Police AI patrol/LKP fix). |
| [`lockdown_overhaul_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/lockdown_overhaul_plan.md) | `2026-12-27 15:47` | **Current Active Plan:** Master overhaul plan addressing all 3 parallel audit findings (inverted terrain normals, car-vs-car collision, speed/drag & nitro regen, compact ~1.0 km map, Heat 1–5 squad, live contracts, terrain splatting, instanced props/foliage, animated world life, chase camera). |

### URL Bookmarks
| Bookmark | Target URL | Description |
| :--- | :--- | :--- |
| [`Neo-Kyoto Horizon.url.json`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/Neo-Kyoto%20Horizon.url.json) | `http://localhost:5175` | Local Vite production preview card. |
| [`Play Back To The Race.url.json`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/Play%20Back%20To%20The%20Race.url.json) | `https://zaid-asim.github.io/back-to-the-race/` | Live mobile-playable GitHub Pages deployment. |

### Screenshots & Browser Verification Evidence
- [`back_to_the_race_garage.png`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/back_to_the_race_garage.png) — Garage showcase capture (`2026-12-27 07:16`).
- `browser_evidence/31339016de42d2bffe8cb3df7fc34a86/final_step_14.png`
- `browser_evidence/913bb64bc75ae4f9643c1222590bcab8/final_step_38.png`
- `browser_evidence/caa3274b2b06551faa7d17f44fd7b539/final_step_{4,16,24,34,40}.png`
- `browser_evidence/d2f4a440cfced4fb701215c210f9fd1c/final_step_{4,12}.png`
- `browser_evidence/df5c265d889fc093cb6dfefa46a8489b/final_step_11.png`

---

## Commit History (`dist/` → `origin/main`)

| Commit | Date (UTC) | Summary |
| :--- | :--- | :--- |
| `8bed46b` | `2026-12-27 07:26:17` | Deploy Back To The Race (WebGPU + TSL + Rapier3D) |
| `e97762c` | `2026-12-27 07:55:05` | Fix mobile restart crash, touch controls, 4x FPS boost, smart AI overtaking & nitro |
| `76c17b0` | `2026-12-27 08:19:54` | Fix TDZ ReferenceError for `hasPassedMidpoint` on startup |
| `e42e9c9` | `2026-12-27 08:25:59` | Upgrade realistic V12 audio, turbo BOV flutter, crackle, wind/road & unique foley SFX |
| `f78a461` | `2026-12-27 08:30:36` | Fix mobile touch controls (zero pointer/touch collision, raised HUD z-index, larger hit targets) |
| `6565c12` | `2026-12-27 09:00:39` | LOCKDOWN Pursuit Overhaul: device-agnostic multi-bind InputSystem, real Gas/Brake/Reverse + analog wheel, 1.84km Riviera Basin, TSL volumetric cloud sky, Sector-4 Prison + 10s Jailbreak, Stealth Bushes, 8s EMP tether, Cryo Freezer, Coin Generator economy, Perks & smart AI |
| `4c86957` | `2026-12-27 09:02:28` | Fix `rapierWorld.reset()` -> `resetWorld()` init crash |
| `850ea12` | `2026-12-27 09:10:21` | Export `pursuitAI.update()`, fix `rapierWorld.resetWorld()`, fix Garage CSS pill/card classes & WebGL2 rendering path |
| `bce3c95` | `2026-12-27 14:19:37` | AAA Overhaul: Poly Haven CC0 HDRI skies & 1K PBR maps, Blender 4.0.2 sculpted terrains & HD cones/drums/barricades/nitro, physics interpolation (zero jitter/shake), solid ramp incline collisions, fixed Police AI patrol & LKP |
| `24ac323` | `2026-12-27 14:28:47` | Fix `carState.prevPos` undefined crash and same-frame ramp launch cancel |
| `b97c582` | `2026-12-27 15:48:56` | Add synchronized multi-agent `CHAT_HISTORY.md` (sync rules, artifacts index, audit findings) |
| `9432805` | `2026-12-27 15:56:01` | LOCKDOWN overhaul: fix inverted terrain normals, compact 1km basin, Heat 1–5, car-vs-car collisions, speed/nitro rebalance, live contracts, combo, instanced world & animated props |
| `427b49f` | `2026-12-27 15:57:31` | Update `CHAT_HISTORY.md`: complete core file/flow map, `9432805` verification & sync checklist |
| `e637f8f` | `2026-12-27 16:04:13` | Perf surgery: batch static GLBs by material (5800→~200 draw calls), decimate trees 4–6× in Blender, right-size instances/traffic for 60 FPS |
| `60f3e03` | `2026-12-27 16:04:52` | Update `CHAT_HISTORY.md`: append Perf Surgery milestone (`e637f8f`) & `dist` copy rule |
| `898625a` | `2026-12-27 16:09:30` | Fix 8×-per-frame AI/collision/Rapier death spiral + throttle minimap + trim trees/rocks for fast FPS |

---

## Complete Core Files & Game Flow Map

### Frame-by-Frame Data Flow
```text
InputSystem (Keyboard / Gamepad / Touch)
  → vehicleSim.js (120 Hz fixed-step torque, 6-speed + R, surface drag, 4%/s passive nitro, solid ramps)
  → resolveVehicleCollisions() (Player ↔ Police ↔ Runners ↔ Traffic capsule/circle solver)
  → pursuitAI.js & pursuitSystem.js (Heat 1–5 Proximity Director, EMP tether, Cryo, roadblocks, stealth/LOS)
  → matchState.js (Heat 1–5 escalation, live rotating Contracts every 25–40s, Perks, Lockdown clock)
  → economy.js (×1→×5 Combo multiplier, Coin Generator CR/s, upgrades, persistent save)
  → trackBuilder.js & weatherAndParticles.js (Instanced world, multi-biome PBR terrain, animated life, drifting clouds)
  → WebGPURenderer (interpolated prev→curr chase camera w/ drift swing, bank, FOV spike, road rumble)
  → HUD / minimap.js / prisonOverlay.js / engineAudio.js
```

### Core File Inventory (Verified Exports & Responsibilities)

| File | Lines | Key Exports | Purpose / Inputs → Outputs |
| :--- | :---: | :--- | :--- |
| [`src/main.js`](file:///home/antigravity/neo-kyoto-horizon/src/main.js) | 2244 | *(entry module)* | App orchestrator: WebGPU/WebGL2 renderer init, Garage/Race/Lockdown state machine, fixed 120 Hz physics accumulator, `prev→curr` render interpolation, cinematic chase camera, HUD updates, EventBus wiring. |
| [`src/core/assets.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/assets.js) | 376 | `loadHDR`, `loadTexture`, `CAR_CATALOG`, `PAINT_SWATCHES`, `loadAllAssets` | Preloads 22 Blender `.glb` models, 4 Poly Haven `.hdr` skies, and scanned/procedural PBR textures with progress callback. |
| [`src/core/eventBus.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/eventBus.js) | 58 | `createEventBus` | Decoupled pub/sub event bus linking physics/pursuit events to audio, VFX, economy, and UI. |
| [`src/core/inputSystem.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/inputSystem.js) | 385 | `DEFAULT_KEY_BINDINGS`, `DEFAULT_GAMEPAD_BINDINGS`, `createKeyboardProvider`, `createGamepadProvider`, `createInputSystem` | Device-agnostic multi-bind input hub normalizing semantic actions (`throttle`, `brake`, `steer`, `handbrake`, rising-edge triggers) + gamepad rumble. |
| [`src/core/matchState.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/matchState.js) | 490 | `MATCH_MODES`, `LOCKDOWN_DURATION`, `HEAT_TIERS`, `CONTRACT_DEFS`, `RUNNER_PERKS`, `POLICE_PERKS`, `getHeatConfig`, `getHeatBountyMultiplier`, `createMatchState`, `addHeat`, `updateHeat`, `startNextContract`, `advanceContract`, `updateContract`, `drawPerkChoices`, `applyPerk`, `getEscapeDuration`, `getEmpLockDuration` | Pure match-state reducer: 6:00 Lockdown clock, Heat 1–5 tiers & roadblock triggers, live rotating Contracts, Perk draft pool, EMP/escape duration math. |
| [`src/core/economy.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/economy.js) | 258 | `COMBO_DECAY_TIME`, `COMBO_MAX`, `COMBO_POINTS`, `CAR_UNLOCK_COSTS`, `TUNE_UPGRADES`, `MATCH_SHOP_ITEMS`, `loadSave`, `persistSave`, `createEconomySession`, `getUpgradeCost`, `getRigCost`, `awardCredits`, `spendCredits`, `registerComboEvent`, `tickCombo`, `getHeatMultiplier`, `tickCoinGenerator` | `CR` persistence (`localStorage`), `×1→×5` decaying combo multiplier (`COMBO_DECAY_TIME = 4.5s`), Heat bounty scaling, Coin Generator `CR/s` ticker, upgrades & match shop. |
| [`src/physics/vehicleSim.js`](file:///home/antigravity/neo-kyoto-horizon/src/physics/vehicleSim.js) | 691 | `SURFACE_PROPS`, `createVehicleState`, `stepVehiclePhysics`, `addNearMissNitro`, `resolveVehicleCollisions` | 120 Hz vehicle dynamics: `GEAR_MAX_SPEEDS = [0,18,30,42,52,62,74]`, `GEAR_TORQUE`, rebalanced aero drag (`v² * 0.000030`) hitting **241.9 km/h base / 349.1 km/h Shockwave**, **`4%/s` passive nitro regen** (`0.04 * dt`), solid ramp inclines, and **real car-vs-car collision solver**. |
| [`src/physics/rapierWorld.js`](file:///home/antigravity/neo-kyoto-horizon/src/physics/rapierWorld.js) | 99 | `RapierPhysicsWorld` | Rapier3D v0.21 WASM rigid-body world for destructible roadside props (cones, drums, barricades), with `resetWorld()` lifecycle. |
| [`src/world/trackData.js`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackData.js) | 610 | `ROAD_WIDTH`, `HALF_ROAD`, `ROAD_SAMPLES`, `WORLD_HALF_SIZE` (`640`), `PRISON_CONFIG`, `TRACK_CONFIGS`, `createTrackRuntime` | Compact `~1.0 km` playable basin heightfield + mountain amphitheater rim, spline road query (`smoothstep` shoulders), Sector-4 Prison pad, stealth bushes, ramps, 100 m spatial grid. |
| [`src/world/trackBuilder.js`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackBuilder.js) | 1339 | `buildTrackWorld` | Instanced world assembly: multi-biome PBR terrains, **`380` instanced trees**, **`130` boulders**, `barrier_jersey.glb` & `textures.grassTuft` instancing, animated world life (wind turbines, birds, boats, beacons, radar dish, ocean). |
| [`blender/builders/build_terrain.py`](file:///home/antigravity/blender/builders/build_terrain.py) | 549 | `CatmullRomCurve3`, `build_track_sampler`, `make_vertex_color_terrain_mat`, `compute_biome_color`, `build_terrain` | Blender 4.0.2 terrain generator exporting `terrain_riviera.glb` & `terrain_alpine.glb`. Fixed inverted-normal bug so **100% of face normals point upward (`+Y` in glTF)**. |
| [`src/systems/pursuitSystem.js`](file:///home/antigravity/neo-kyoto-horizon/src/systems/pursuitSystem.js) | 273 | `createPursuitSystem` | Vision cones + LOS checks, stealth bush masking, EMP tether beam, Cryo Freezer, radar sweep, spike strips, and arrest/jailbreak triggers. |
| [`src/vehicles/pursuitAI.js`](file:///home/antigravity/neo-kyoto-horizon/src/vehicles/pursuitAI.js) | 827 | `buildPursuitAI` (`update`, `resetAll`, `setUnitActive`, `repositionCopNear`) | Heat 1–5 squad director (2→5 cops), `repositionCopNear` (150–230 m) eliminating empty roads, roadblock triggers, nearest-spline patrol, stationary LKP search, **`TRAFFIC_COUNT = 20` traffic sedans**. |
| [`src/vehicles/vehicleBuilder.js`](file:///home/antigravity/neo-kyoto-horizon/src/vehicles/vehicleBuilder.js) | 389 | `buildPlayableCar` | Binds PBR clearcoat/carbon/glass materials, dynamic glowing brake rotors, wheel pivots, headlights, taillights, and paint/caliper customization onto Blender `.glb` cars. |
| [`src/effects/weatherAndParticles.js`](file:///home/antigravity/neo-kyoto-horizon/src/effects/weatherAndParticles.js) | 333 | `WEATHER_PRESETS`, `createTSLSkyMaterial`, `buildAtmosphereAndVFX` | WebGPU/WebGL2-compatible TSL Rayleigh+Mie sky, translucent drifting cloud layer visible over HDRI skies, smoke/dust/spark/nitro particle pools. |
| [`src/audio/engineAudio.js`](file:///home/antigravity/neo-kyoto-horizon/src/audio/engineAudio.js) | 1166 | `EngineAudio` | Web Audio V12 combustion synth, gear shifts, turbo BOV flutter, exhaust crackle, wind/road bed, Doppler siren, EMP whine, Cryo crackle, foley SFX. |
| [`src/ui/touchControls.js`](file:///home/antigravity/neo-kyoto-horizon/src/ui/touchControls.js) | 596 | `createTouchControls` | Simultaneous multi-touch provider: Analog Steering Wheel, Thumb Slider, progressive Gas/Brake/Reverse pedals, Drift/Nitro/Gadget buttons. |
| [`src/ui/minimap.js`](file:///home/antigravity/neo-kyoto-horizon/src/ui/minimap.js) | 164 | `renderMinimap` | Tactical basin radar drawing road splines, shortcuts, stealth bushes, Sector-4 Prison alarm state, cops, runners, and active Contract beacon. |
| [`src/ui/prisonOverlay.js`](file:///home/antigravity/neo-kyoto-horizon/src/ui/prisonOverlay.js) | 229 | `createPrisonOverlay` | 4-tab Sector-4 Detention UI (Solo Buffs, Team Assist, Shop, Spectator). |
| [`index.html`](file:///home/antigravity/neo-kyoto-horizon/index.html) | 493 | `137` element IDs | Shell markup for canvas, vignettes (speed/shockwave/stealth/freeze/emp), loading screen, Garage showroom, HUD, Prison overlay, Pause & Finish screens. |
| [`src/style.css`](file:///home/antigravity/neo-kyoto-horizon/src/style.css) | 3103 | CSS layers | Responsive mobile-landscape + desktop HUD, Garage cards/pills, stealth/freeze/EMP vignettes, touch control styling. |

---

## Parallel Audit Findings Status (All 9 Resolved in `9432805`)

Verified directly across `blender/`, `src/`, and binary `.glb` assets prior to `lockdown_overhaul_plan.md` and resolved in commit **`9432805`**:

| Severity | Finding | Root Cause | Status |
| :--- | :--- | :--- | :--- |
| **Critical** | **100% inverted normals in `terrain_riviera.glb` & `terrain_alpine.glb`** | `bmesh.ops.recalc_face_normals()` in `blender/builders/build_terrain.py:490` flipped all **34,322 triangles downward** (`NORMAL.y < 0`), causing `THREE.FrontSide` culling and corrupted slope masks. | **Fixed in `9432805`** (**100% positive upward terrain normals** verified) |
| **Critical** | **Missing vehicle-to-vehicle collision** | Zero car-vs-car collision code existed in `src/`. | **Fixed in `9432805`** (`resolveVehicleCollisions()` in `src/physics/vehicleSim.js`) |
| **High** | **Invisible physical blockers & height mismatches** | Outer rim height mismatch, oversized circle colliders on buildings/rocks, aggressive `0.90×` water brake, `+0.55m` ramp padding. | **Fixed in `9432805`** (tightened colliders, aligned outer rim, smooth buoyancy, exact ramp hitboxes) |
| **High** | **G6 drag exceeds drive force** | G6 drag (`~31.4 m/s²`) exceeded drive (`~20.7 m/s²`), stalling flat-out speed at `~190–200 km/h`. | **Fixed in `9432805`** (verified **241.9 km/h base / 349.1 km/h Shockwave**) |
| **High** | **Zero passive nitro regen** | Passive nitro regen was `0`. | **Fixed in `9432805`** (**`4%/s` passive nitro** + boosted drift/smash/near-miss/jump gains) |
| **High** | **Only 2 cops on a 3.7 km loop** | Static 2-cop patrol left long dead stretches. | **Fixed in `9432805`** (compact `~1.0 km` basin, **Heat 1–5** squad, `repositionCopNear`, **`20` traffic sedans**) |
| **Medium** | **Zero dynamic contracts** | No live rotating objectives pulling runners and cops together. | **Fixed in `9432805`** (live rotating Contracts + `×1→×5` combo multiplier) |
| **Medium** | **Unused loaded assets (`barrier_jersey.glb` & `textures.grassTuft`)** | Ready in memory but never instanced. | **Fixed in `9432805`** (instanced alongside **380 trees** & **130 boulders**) |
| **Medium** | **HDRI skybox hides animated clouds** | HDRI replaced animated cloud shell. | **Fixed in `9432805`** (translucent drifting clouds over HDRI) |

---

## Chronological Session Log

### Milestone 1 — Initial Deployment & Core Foundation (`8bed46b`, `2026-12-27 07:26 UTC`)
- **Outcome:** Shipped initial playable **Back To The Race** built on Three.js `0.188` WebGPURenderer + TSL + Rapier3D `0.21.0` + Blender 4.0 `.glb` assets + C99 PBR textures (`tools/texgen.c`) to GitHub Pages (`origin/main`).
- **Artifacts:** [`back_to_the_race_master_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/back_to_the_race_master_plan.md), [`back_to_the_race_garage.png`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/back_to_the_race_garage.png), [`Neo-Kyoto Horizon.url.json`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/Neo-Kyoto%20Horizon.url.json), [`Play Back To The Race.url.json`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/Play%20Back%20To%20The%20Race.url.json).

### Milestone 2 — Mobile Stability, FPS & Audio Polish (`e97762c` → `76c17b0` → `e42e9c9` → `f78a461`, `07:55–08:30 UTC`)
- **Reasoning Summary:** Early mobile testing surfaced restart crashes, touch/pointer event collisions, a startup TDZ crash (`hasPassedMidpoint`), and thin synth audio. Decoupled pointer/touch handlers, raised HUD z-index with larger hit targets, optimized rendering for a 4× FPS boost, and upgraded Web Audio to V12 combustion + turbo BOV flutter + crackle + wind/road foley.
- **Commits:** `e97762c`, `76c17b0`, `e42e9c9`, `f78a461`.

### Milestone 3 — LOCKDOWN Free-Roam Pursuit Overhaul (`6565c12` → `4c86957` → `850ea12`, `09:00–09:10 UTC`)
- **Reasoning Summary:** Transformed the rail-clamped racer into a true free-roam asymmetrical pursuit game (*Runner vs. Police*). Introduced device-agnostic multi-bind `inputSystem.js` (Keyboard/Gamepad/Touch + analog steering wheel), real throttle/brake/reverse + 6-speed gearbox (`vehicleSim.js`), `1.84 km` Riviera Basin (`trackData.js`), Sector-4 Prison + 10s Jailbreak + 4-tab detention UI (`prisonOverlay.js`), Stealth Bushes, 8s EMP tether, Cryo Freezer, Coin Generator economy (`economy.js`), Perks (`matchState.js`), and TSL volumetric cloud sky.
- **Follow-up Hotfixes:**
  - `4c86957`: Fixed `rapierWorld.reset()` → `resetWorld()` initialization crash.
  - `850ea12`: Exported `pursuitAI.update()`, fixed `rapierWorld.resetWorld()`, aligned Garage CSS pill/card classes and WebGL2 rendering path.
- **Artifacts:** [`pursuit_master_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/pursuit_master_plan.md), [`ARCHITECTURE.md`](file:///home/antigravity/neo-kyoto-horizon/ARCHITECTURE.md).

### Milestone 4 — AAA Visual, Physics Interpolation & AI Overhaul (`bce3c95` → `24ac323`, `14:19–14:28 UTC`)
- **Reasoning Summary:** Live inspection diagnosed frame jitter (missing physics→render interpolation), constant `Math.random()` camera trembling, hard road-edge elevation pops, uncoupled Police AI patrol dots/donuts, ghosted ramps, primitive cone/drum geometry, and flat terrain. Replaced with fixed-step `1/120` → render interpolation, damped harmonic camera impulses, Poly Haven CC0 HDRI skies & 1K PBR maps (`tools/fetch_cc0_assets.py`), Blender 4.0.2 sculpted terrains & HD props, solid ramp incline math, and nearest-spline Police AI patrol/LKP behavior.
- **Hotfix `24ac323`:** Fixed `carState.prevPos` undefined crash and same-frame ramp launch cancellation.
- **Artifacts:** [`aaa_overhaul_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/aaa_overhaul_plan.md).

### Milestone 5 — 3 Parallel Audits & LOCKDOWN Overhaul Plan (`2026-12-27 15:47 UTC`)
- **Trigger:** 3 parallel audit subagents inspected `blender/`, `src/`, and binary `.glb` assets to diagnose invisible terrain chunks, missing collisions, slow feel, empty roads, and missing world life.
- **Artifact Created:** [`lockdown_overhaul_plan.md`](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5970354b-f282-4515-b8b6-fbf05ef28313/lockdown_overhaul_plan.md).

### Milestone 6 — Synchronized `CHAT_HISTORY.md` Initialized & Published (`b97c582`, `2026-12-27 15:48 UTC`)
- **Outcome:** Created `/home/antigravity/neo-kyoto-horizon/CHAT_HISTORY.md` and pushed `dist/CHAT_HISTORY.md` to `origin/main` as commit `b97c582` without disturbing GitHub Pages files.

### Milestone 7 — LOCKDOWN Full Overhaul Executed & Deployed (`9432805`, `2026-12-27 15:56 UTC`)
- **Approved Design Answers (4/4 locked from `lockdown_overhaul_plan.md`):**
  1. **Terrain & Normals:** Fix `build_terrain.py` inverted normals, re-export both GLBs, and add runtime safeguard + multi-biome PBR splatting.
  2. **Map Scale & Density:** Compact to `~1.0 km` basin (`WORLD_HALF_SIZE = 640`, `~2.8 km` core loop) with `20` traffic sedans, `380` instanced trees, `130` boulders, `barrier_jersey.glb`, and `textures.grassTuft`.
  3. **Speed & Nitro Tuning:** Rebalance G6 drag/torque for `~240 km/h` base / `~350 km/h` Shockwave + **`4%/s` passive nitro regen** + boosted stunt/drift/smash/near-miss gains.
  4. **Pursuit Escalation & Objectives:** Heat 1–5 police squad (2→5 units, Heavy Rammer, Roadblocks, EMP Specialist, Heli spotlight) + `repositionCopNear` + live rotating Contracts + `×1→×5` decaying combo multiplier.
- **Reasoning Summary:** Fixed all 9 parallel-audit findings in one coordinated multi-phase pass, rebuilt both Blender terrain GLBs, verified physics math & assets programmatically, built `dist/`, and deployed cleanly to `origin/main` (`9432805`).
- **Verified Test Numbers (`9432805`):**
  - **Base flat-out speed:** `241.9 km/h`
  - **Shockwave nitro speed:** `349.1 km/h`
  - **Passive nitro regen:** `4%/s` (`0.04 * dt`)
  - **Terrain normals:** `100%` positive upward normals in both `terrain_riviera.glb` & `terrain_alpine.glb`
  - **World density:** `380` instanced trees, `130` boulders, `20` traffic sedans
  - **Pursuit escalation:** Heat `1–5` squad director + live rotating Contracts + `×1→×5` Combo multiplier
- **Commit:** `9432805` (`b97c582..9432805 main -> main`).

### Milestone 8 — `CHAT_HISTORY.md` Updated with Core File Map, `9432805` Verification & Next-Agent Checklist (`427b49f`, `2026-12-27 15:57 UTC`)
- **Task:** Append Complete Core Files & Game Flow Map (21 core files + frame-by-frame data flow), update all 9 audit bugs to resolved (`9432805`), log verified test numbers & 4 approved design answers, and add a concrete Sync Checklist for the next agent.
- **Commit:** `427b49f` (`9432805..427b49f main -> main`, `CHAT_HISTORY.md` only).

### Milestone 9 — Perf Surgery: 5,800+ → ~200 Draw Calls & 60 FPS Recovery (`e637f8f`, `2026-12-27 16:04 UTC`)
- **Root Causes Diagnosed:**
  - Total frame load spiked to **`~5,800+` draw calls** and **`~3.7–4.2M` tris/frame** after the density overhaul:
    - `tree_alpine_pine.glb`: `9,690` tris × `380` instances.
    - `town_building.glb`: `117` primitives × `22` instances = **`2,574` draw calls**.
    - `traffic_sedan.glb`: `95` primitives × `20` instances = **`1,900` draw calls**.
- **Fixes Applied (`e637f8f`):**
  1. **Blender Tree Decimation:** Decimated all 3 tree `.glb` assets **4–6× lighter** down to **`~1.5k` tris** each.
  2. **Static GLB Material Batching:** Added `mergeStaticByMaterial()` in [`src/core/assets.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/assets.js) to batch static GLBs into **1 mesh per material**, collapsing draw calls from `~5,800+` → **`~200`**.
  3. **Right-Sized World Density for 60 FPS:** Adjusted `treeTarget` to **`90` / `180`**, `rockTarget` to **`48` / `96`**, `TRAFFIC_COUNT` to **`12`**, and thinned `grassTuft` scatter density.
- **Reasoning Summary:** Merging static sub-meshes by material removes per-primitive CPU/WebGPU draw-call overhead with zero visual loss, while decimating distant/instanced trees and trimming off-screen density restores locked 60 FPS on desktop and smooth mobile play without sacrificing the compact high-action feel.
- **Commit:** `e637f8f` (`427b49f..e637f8f main -> main`).

### Milestone 10 — 8×-Per-Frame Death-Spiral Fix, Minimap Throttle & Instance Trim (`898625a`, `2026-12-27 16:09 UTC`)
- **Root Cause:** `stepFixed()` ran AI, vehicle-to-vehicle collisions, Rapier3D stepping, economy, audio, and visuals inside the fixed-timestep accumulator loop — triggering up to **8× per rendered frame** under frame drops (a classic CPU death spiral).
- **Fixes Applied (`898625a`):**
  1. Renamed `stepFixed` → **`stepFrameLogic(rawDt)`** running AI, collisions, Rapier3D, economy, audio, and visuals **1× per frame**.
  2. Substepped **ONLY `stepVehiclePhysics`**, capped at **max 4×** substeps per frame.
  3. Throttled **`renderMinimap` to `20 Hz`**.
  4. Trimmed **`treeTarget` to `54` / `110`** and **`rockTarget` to `32` / `64`** for consistently fast FPS.
- **Reasoning Summary:** Isolating substepping strictly to lightweight player vehicle dynamics breaks the slow-frame feedback loop immediately, while 20 Hz radar redraws are visually indistinguishable from 60 Hz at a fraction of the 2D canvas cost.
- **Commit:** `898625a` (`60f3e03..898625a main -> main`).

---

## Sync Checklist for the Next Agent

1. **Pull / Check Latest State First:**
   ```bash
   git -C /home/antigravity/neo-kyoto-horizon/dist status
   git -C /home/antigravity/neo-kyoto-horizon/dist log --oneline -n 10
   ```
   Read this file's latest **Chronological Session Log** entry before touching any code.
2. **Never Edit the Same File in Parallel** — assign module owners and serialize edits on shared files (`src/main.js`, `src/world/trackBuilder.js`, `src/physics/vehicleSim.js`).
3. **Rebuild Terrains in Blender (only when modifying `blender/builders/build_terrain.py` or `trackData.js` heights):**
   ```bash
   blender --background --python /home/antigravity/neo-kyoto-horizon/blender/builders/build_terrain.py
   ```
   Always verify **100% upward face normals (`NORMAL.y > 0` in glTF)** before committing rebuilt `.glb` files.
4. **Build & Deploy `dist/` Safely (NEVER wipe `dist/.git` or `.nojekyll`):**
   > **IMPORTANT:** **`npm run build` clears `dist/` — ALWAYS run `cp -f CHAT_HISTORY.md dist/CHAT_HISTORY.md` after every build before committing `dist/`!**
   ```bash
   npm --prefix /home/antigravity/neo-kyoto-horizon run build
   cp -f /home/antigravity/neo-kyoto-horizon/CHAT_HISTORY.md /home/antigravity/neo-kyoto-horizon/dist/CHAT_HISTORY.md
   git -C /home/antigravity/neo-kyoto-horizon/dist add -A
   git -C /home/antigravity/neo-kyoto-horizon/dist commit -m "<clear message>"
   git -C /home/antigravity/neo-kyoto-horizon/dist push origin main
   ```
5. **Preserve `CHAT_HISTORY.md` History:** Append new milestones/turns chronologically — **never delete or rewrite prior entries**, and **never log secrets/tokens**.


---

## Milestone 11 — WebGPU TSL Max Upgrade (`a9e1245`, 2026-12-27)

- **New file:** `src/effects/tslMaterials.js` (auto-compiles to WGSL on WebGPU & GLSL3 on WebGL2 via Three.js `0.188.0` TSL):
  - `createTerrainBiomeMaterial`: `MeshStandardNodeMaterial` blending 4 CC0 Poly Haven 1K PBR sets (`grass`, `gravel`, `cliff_rock`, `snow`) by world-space slope (`normalWorld.y`), elevation (`positionWorld.y`), macro breakup noise, and triplanar-style rock projection for vertical cliffs (**0 KB extra download**).
  - `createOceanWaterMaterial`: `MeshPhysicalNodeMaterial` with dual cross-scrolling ripple UVs driven by TSL `time`, Fresnel turquoise-to-cobalt depth absorption, sun specular glitter, and animated wave-crest foam.
  - `createGrassWindMaterial`: 100% GPU vertex wind sway on upper grass blade vertices (zero CPU cost).
- **Wired into:** `src/world/trackBuilder.js`.
- **WebGPU PostProcessing (`src/main.js`):** Selective HDR bloom (`0.22, 0.40, 0.90`) + live `uSpeedFX` / `uNitroFX` speed-linked uniforms.
- **Browser verification (`http://localhost:4183/`):** 0 JS/console errors (ignored `fonts.googleapis.com` tunnel error in sandbox); `#hud-heat-badge` = `HEAT 1`, `#hud-contract-card` visible (`BREAK EMP LOCK • 30s • 0 / 1 • +130 CR`), `#nitro-pct` passive recharge `36% → 38%`, `#hud-credits` `320 → 321 CR`, `#center-banner` hidden.
- **Bundle:** `index-Ciq5FmVP.js`, `index-DwZ74jAM.css` (commit `a9e1245`).

## Milestone 12 — Full Repository Upload, `gh-pages` Split & Decorated README (2026-12-29)

- **Live deployment moved to `gh-pages` branch** (built `dist/` + `.nojekyll`, serving https://zaid-asim.github.io/back-to-the-race/).
- **Full source + Antigravity brain artifacts uploaded to `main`:**
  - `src/`, `blender/`, `tools/`, `public/`, `index.html`, `package.json`, `package-lock.json`, `vite.config.js`, `ARCHITECTURE.md`, `CHAT_HISTORY.md`, `.gitignore`, and decorated `README.md`.
  - `docs/plans/` (all 4 master plans + metadata), `docs/bookmarks/` (`.url.json` bookmarks + metadata), `docs/screenshots/` (showroom hero + all 10 `browser_evidence/` PNGs).
- **Next-agent workflow:** Develop and commit source on `main`. For deploying updates, run `npm run build` and push `dist/` to `gh-pages` (leaving `main` source clean and untouched).
