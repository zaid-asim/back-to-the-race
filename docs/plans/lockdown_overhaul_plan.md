# Back To The Race — LOCKDOWN: Master Overhaul Plan

> **Status:** Ready for Approval & Execution (defaults locked to Recommended choices; tweak any item before we start).  
> **Root Causes:** Verified directly by 3 parallel audit subagents across `blender/`, `src/`, and binary `.glb` assets.

---

## 1. Root-Cause Bug Fixes (Immediate Blockers)

| Issue | Proven Root Cause | Exact Fix |
| :--- | :--- | :--- |
| **Visually invisible large terrain chunks & flat muddy colors** | `bmesh.ops.recalc_face_normals()` in `blender/builders/build_terrain.py:490` flipped **100% of all 34,322 triangles downward** (`NORMAL.y < 0`) in both `terrain_riviera.glb` & `terrain_alpine.glb`. `src/world/trackBuilder.js:529-537` replaced the GLB material with `THREE.FrontSide`, culling every upward-facing triangle and corrupting vertex-color biome masks (`slope = 1.0 - ny === 1.0` everywhere). | Remove `recalc_face_normals` and explicitly flip any face with `f.normal.z < 0` before baking `COLOR_0` and re-exporting both GLBs. Also add runtime normal-flip safeguard + `THREE.DoubleSide` only as fallback. |
| **Invisible physical blockers & height mismatches** | • Outer rim (`rad > 690m`) height differs from JS physics (`+12.3m` Riviera / `+24.4m` Alpine).<br>• Rectangular buildings use huge circle colliders (`r = 7.8–9.8m`); rocks up to `r = 8.55m`.<br>• Water pushback wall applies `0.90×` brake every 120 Hz tick.<br>• Ramp physics has `+0.55m` padding causing side-bounce/snaps off-mesh. | • Align `trackData.js` and `build_terrain.py` outer-rim math identically.<br>• Tighten building colliders to oriented AABBs/smaller radii & trim rock colliders to match visual mesh.<br>• Replace hard water brake with smooth buoyancy/ramp-out push.<br>• Tighten ramp hitbox to exact visual ramp width/length. |
| **Vehicle-to-vehicle collisions don't work** | **Zero** car-vs-car collision code exists in `src/`. `resolveCollisions()` only checks static prison walls, buildings, and rocks; traffic never collides with anything. | Add a fast capsule/circle car-vs-car collision solver at the end of each 120 Hz physics step covering **Player ↔ Police**, **Player ↔ Runners**, **Player ↔ Traffic**, **AI ↔ AI**, and **AI ↔ Traffic**: separation push, elastic momentum impulse, lateral sparks/camera recoil, heat/takedown detection on hard slams. |
| **Car feels slow & Nitro doesn't replenish** | G6 aero + rolling drag (`~31.4 m/s²`) exceeds G6 drive (`~20.7 m/s²`), stalling flat-out non-nitro speed at **~190–200 km/h** instead of `249 km/h`. Passive nitro regen is `0`. | Rebalance `GEAR_TORQUE`, `dragMod`, and aero drag coefficient so base flat-out speed smoothly hits **~240 km/h** (Shockwave **~350 km/h**), with punchier 0–160 km/h launch. Add **4%/s passive Nitro trickle** + boosted drift (`+0.30`), smash (`+0.12`), near-miss (`+0.18`), and jump rewards. |

---

## 2. Gameplay Concept Redesign (High-Pressure, Zero Dead Space)

### A. Compact High-Action Map (`~1.0 km × 1.0 km` Basin, `~2.8 km` Core Loop)
Shrink the playable world from `1.84 km × 1.84 km` / `3.7 km` loop down to a tight, interconnected **three-district circuit** where every corner is `<20 seconds` from the Sector-4 Prison hub:
- **Center Hub (Sector-4 Prison + Overpass):** Elevated bridge + gate apron + tunnel bypass beneath — constant cross-traffic sightings and ambush opportunities.
- **Harbor Town (South):** Tight hairpins, cafe awnings, breakable props, drift plaza.
- **Quarry / Canyon (East):** Dirt banks, launch ramps, rock arches for breaking LOS.
- **Pine Stealth Ridge (West):** Switchbacks, stealth bush pockets, twin-fan tunnel portal returning straight to Center Hub.
- **Traffic Density:** Bump from `12` to **20–24 sedans** (~1 every `120–140m`) so weaving and near-misses happen constantly.

### B. Escalating Police Squad (Heat 1 → 5 + Smart Director)
Replace the static 2-cop patrol with a **Proximity Director** that keeps pressure alive from second 0 to 6:00:
- **Heat 1 (`0:00–0:45`):** **2 Patrol Interceptors** spawned within `130–220m` (first chase within 10s!).
- **Heat 2 (`0:45–1:45`):** **3 Units** (+1 **Heavy Enforcer/Rammer** that cuts corner exits to T-bone).
- **Heat 3 (`1:45–3:00`):** **4 Units** + **Tactical Destructible Roadblocks** (barricades + spike gap + bypass ramp spawned `180–240m` ahead).
- **Heat 4 (`3:00–4:30`):** **5 Units** (+ **EMP Specialist** with faster `5.5s` lock & longer range) + **Circling Pursuit Helicopter** with sweeping spotlight cone.
- **Heat 5 (`4:30–6:00` "BLACKOUT"):** Full coordinated pincer pack, double roadblocks, faster Thermal Sweeps, `3.5×` CR bounty multiplier.
- **Smart Repositioning:** Any cop `>360m` away and out of sight for `7s` cleanly recycles onto an intersecting road ahead (`170–240m`), eliminating empty roads forever.
- **EMP Rebalance:** Tighten base EMP lock from `8.0s` → **`5.5–6.0s`** with escalating audio whine & vignette pulse so evasion feels urgent.

### C. Live Rotating Dynamic Tasks / Contracts (Every 25–40s)
Always keep **1 active glowing objective** on the map (3D beacon + directional compass arrow), pulling runners & cops into shared clashes:
- **Gate Run:** Hit 4 glowing checkpoints across two districts in `30s` (`+100% Nitro, +120 CR, +1 Cryo`).
- **Speed Trap:** Blast a flashing gantry at `>170 km/h` (`+90 CR, Nitro Surge`).
- **Drift Zone:** Hold drift through a lit plaza/hairpin for `120m` (`+100 CR, +75% Nitro`).
- **Smash Spree:** Wreck 5 barricades/drums in `20s` (`+80 CR, -5s gadget CD`).
- **EMP Escape:** Break an active tether (`+130 CR, +4s EMP Shield`).
- **Cash Drop:** Flare-lit crate near the Overpass (`+220 CR + Instant Perk Draft`).
- **Rescue Teammate (Priority):** Auto-triggers when someone is jailed (`+250 CR + Team Nitro`).
- **Combo Multiplier (`×1 → ×5`):** Near-misses, drifts, airtime, prop smashes, and cop Takedowns chain into a decaying multiplier that banks CR + Nitro and triggers crisp `0.12s` hitstop punches on Takedowns.

---

## 3. Visual, Terrain Density & Animated World Life

1. **Multi-Biome Terrain Splatting (TSL / Shader):** Blend the already-loaded CC0 1K PBR sets (`grass`, `gravel`, `cliff_rock`, `snow`) directly by elevation + slope normal instead of washing the whole map in 1 grass/snow texture.
2. **Instant Prop Density via `InstancedMesh`:**
   - Place the already-loaded (currently unused!) **`barrier_jersey.glb`** along tight curves, drops, and prison perimeter.
   - Instance the already-ready (currently unused!) **`textures.grassTuft`** alpha-cutout billboards in lush clusters around road edges, rocks, and stealth bushes.
   - Convert trees & rocks to `InstancedMesh`: jump from `48–112` trees → **`450–800` trees** and **`180+` cliff boulders** in natural groves & road-cuts.
   - Add **continuous gravel shoulders + red/white apex rumble strips** so roads fuse cleanly into terrain.
3. **Animated World Life (Lightweight & Cheap):**
   - **Drifting clouds over HDRI** (keep translucent animated cloud shell visible above the HDRI skybox instead of hiding it).
   - **Spinning wind turbines** along Riviera ridges / Alpine passes.
   - **Subdivided animated ocean** (`48×24`) with dual-scrolling normal ripples + shoreline foam strip.
   - **Circling birds/gliders**, **distant passing boats/yachts**, **rotating radar dish** atop Sector-4 Prison (tied to radar jam!).
   - **Blinking hazard beacons** on barricades/prison towers/gantry, **waving flags/pennants**, **wind-swaying grass & tree crowns**, and **rising tunnel-fan dust/steam vents**.
4. **Cinematic Chase Camera & Driving Juice:**
   - Velocity-aligned drift swing-out (see the tail kick out while framing the upcoming apex).
   - Subtle dynamic camera banking (`±3°`) during hard cornering.
   - Acceleration/Nitro pullback + FOV spike (`+5–8°`), braking pitch dive, jump lag + landing compression thud.
   - Subtle surface-aware road micro-rumble (`asphalt` crisp vs `gravel/grass` rough).

---

## 4. Parallel Execution Phases

| Phase | Subagent / Owner | Deliverables |
| :--- | :--- | :--- |
| **Phase 1: Foundation Fixes** | Main + Blender Terrain Builder | Fix `build_terrain.py` inverted normals, re-export both GLBs, align outer-rim height, tighten static colliders, add **real car-vs-car collisions**, fix **speed/drag & 4%/s Nitro regen**. |
| **Phase 2: Compact Map & Chase Core** | Systems Engineer Subagent | Compact ~1.0 km map (`trackData.js`), Heat 1–5 escalation + Proximity Director (`pursuitAI.js`, `pursuitSystem.js`), tactical roadblocks, live rotating Contracts + Combo multiplier (`matchState.js`, `economy.js`). |
| **Phase 3: Terrain Splatting, Density & Animated Props** | Visual & World Engineer Subagent | Multi-biome PBR terrain splatting, `InstancedMesh` forest/rocks/`barrier_jersey`/`grassTuft`, road shoulders & rumble curbs, drifting clouds over HDRI, animated ocean, wind turbines, birds, boats, beacons, radar dish, waving flags, cinematic chase camera. |
| **Phase 4: Build, Verify & Deploy** | Main + Browser Smoke Tester | `npm run build`, push `dist/` to `origin/main` (plus sync `CHAT_HISTORY.md`), verify **zero runtime errors**, test car-vs-car bumps, visible biomes, multiple cops escalating, speed/nitro feel, and dynamic contracts. |

> **Reply "go" to execute with these recommended settings, or tell me any tweaks (map size, Heat aggressiveness, speed/nitro numbers, or specific tasks you want added/cut).**
