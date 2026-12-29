# Back To The Race — Root-Cause Audit & AAA Overhaul Plan

> **Honest Assessment:** Every single issue you reported is 100% real — we inspected the live code line-by-line and confirmed the **exact root causes** of the jitter/shaking, dumb circling police, missing ramp collisions, primitive cones, flat stretched terrain, and placeholder visuals. This plan fixes **all of them systematically using real-world tools (Blender 4.0.2 + CC0 Poly Haven / ambientCG scanned PBR & HDRIs + proper physics interpolation)**.

---

## 1. Exact Root Causes Found in Codebase

| Symptom You Saw | Exact File & Line | Root Cause |
| :--- | :--- | :--- |
| **Cars jitter & everything shakes slightly** | [`src/main.js#L1708-L1712`](file:///home/antigravity/neo-kyoto-horizon/src/main.js#L1708-L1712) | **Zero Physics→Render Interpolation.** Fixed `1/120` substeps snap `carState.pos` / `ai.pos` directly to the mesh without lerping `prevPos → currPos` by `alpha = accumulator / FIXED_DT`. Variable frame rates (20–60 FPS) cause uneven step counts every frame = constant visible jitter. |
| **Constant screen trembling** | [`src/physics/vehicleSim.js#L368`](file:///home/antigravity/neo-kyoto-horizon/src/physics/vehicleSim.js#L368) & [`src/main.js#L1829-L1831`](file:///home/antigravity/neo-kyoto-horizon/src/main.js#L1829-L1831) | Driving off-road/on gravel constantly writes `st.shake = 0.045`, and the camera applies **`(Math.random() - 0.5) * shake`** white noise every single frame! |
| **Vertical pop/shudder at road edges** | [`src/world/trackData.js#L368`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackData.js#L368) | Hard `if (q.dist <= HALF_ROAD + 1.5)` step switches suddenly from spline elevation to terrain elevation. |
| **Police drives round and round in circles** | [`src/vehicles/pursuitAI.js#L398-L406`](file:///home/antigravity/neo-kyoto-horizon/src/vehicles/pursuitAI.js#L398-L406) | `PATROL` advances an uncoupled `patrolT += 0.008 * dt` dot on the loop; when the car drifts off, it **orbits in circles chasing its own dot**. `INVESTIGATE_LKP` adds `yaw += sin(searchSweep) * 1.5 * dt` while driving at `9 m/s` = literally doing donuts! |
| **Ramp collisions disabled / ghosting** | [`src/physics/vehicleSim.js#L328-L348`](file:///home/antigravity/neo-kyoto-horizon/src/physics/vehicleSim.js#L328-L348) | Zero solid ramp slope math — low-speed cars drive *right through* `ramp_flat.glb`; fast cars teleport upward inside an invisible radius sphere, and `resolveCollisions()` is **completely skipped** whenever `airborne === true`. |
| **Cones, barrels & bottles look like bricks** | [`src/world/trackBuilder.js#L431-L460`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackBuilder.js#L431-L460) | Literally raw un-beveled `ConeGeometry(8)`, `CylinderGeometry(10)` primitives with flat solid colors — zero bases, collars, ribs, caps, or Blender sculpting. |
| **Terrain is flat & stretched** | [`src/world/trackBuilder.js#L488-L526`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackBuilder.js#L488-L526) | Single giant `2024m × 2024m` `PlaneGeometry(116×116)` (~`17.5m` per vertex!) with one repeating texture and vertex color tinting. No sculpted valleys, cliffs, rocky strata, or real road embankments. |

---

## 2. Real-World Tools & Reputed CC0 Online Asset Sources

Instead of reinventing scanned photography with math scripts, we will pull **legitimate, public-domain (CC0) real-world assets** *(and verify host reachability before downloading)*:

| Asset Category | Primary Tool / Source | License & Format | Why It's a Night-and-Day Upgrade |
| :--- | :--- | :--- | :--- |
| **Skies & Lighting (IBL)** | **Poly Haven** (`polyhaven.com/hdris/pure-skies`) | **CC0**, 1K–2K `.hdr` / `.exr` | Real photographed sunlight, golden coast & alpine skies powering **true `PMREMGenerator` clearcoat reflections** on cars & glass! |
| **PBR Surface Textures** | **Poly Haven** + **ambientCG** (`ambientcg.com`) | **CC0**, 1K–2K `albedo` + `normal` + `roughness` | Photoscanned asphalt (`Asphalt014`), stratified cliff rock, crushed gravel, weathered concrete (`Concrete047A`), alpine snow, bark, & meadow grass — zero synthetic stretch! |
| **Terrain Mesh & Road Embankments** | **Blender 4.0.2** (installed at `/usr/bin/blender`) | `.glb` chunked meshes | True sculpted coastal cliffs, alpine ridges, carved river gorge, terraced highway shoulders, rock overhangs, & smooth normal-baked slopes! |
| **Roadside Props** | **Blender 4.0.2** (`build_props_hd.py`) | `.glb` instanced meshes | Proper **weighted-base orange traffic cones w/ dual white reflective collars**, **ribbed 55-gal steel drums w/ top bung caps**, **beveled Jersey barriers**, **sculpted nitro canisters**, **truss gantries**! |
| **Hero Supercars & Police Interceptor** | **Option A:** CC0/user-supplied `.glb` cars (configured in Blender for exact wheel pivots, lightbars, calipers & clearcoat) **OR Option B:** Blender high-detail sculpted rebuild | `.glb` (15–35k tris) | Real studio proportions, recessed intakes, multi-spoke rims, interior dashboards, & aggressive Police Interceptor push-bar + LED lightbar! |

> **Note on Network / Downloads:** We'll test downloading from `api.polyhaven.com` / `ambientcg.com` first. If any site is blocked in the VM, we'll tell you immediately so you can upload any `.glb` car / `.hdr` sky file directly and we'll configure every pivot, shader, and collider cleanly.

---

## 3. Five-Phase Technical Execution Plan

### Phase 1 — Kill All Jitter, Shaking & Ramp Ghosting *(Immediate Core Fix)*
1. **True Physics→Render Interpolation** ([`src/main.js`](file:///home/antigravity/neo-kyoto-horizon/src/main.js), [`src/physics/vehicleSim.js`](file:///home/antigravity/neo-kyoto-horizon/src/physics/vehicleSim.js)):
   - Snapshot `prevPos`, `prevYaw`, `prevPitch`, `prevRoll` before every fixed `1/120` substep.
   - Render all player & AI meshes at `lerp(prev, curr, alpha)` where `alpha = clamp(accumulator / FIXED_DT, 0, 1)`.
   - Replace `Math.random()` camera white-noise shake with a **smooth damped harmonic spring impulse** (only triggered on *actual* hard impacts, landings, EMP shocks, or Shockwave ignition — **zero shaking during normal driving!**).
2. **Smooth Road→Terrain Elevation Blend** ([`src/world/trackData.js`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackData.js)):
   - Replace the hard `HALF_ROAD + 1.5` cliff jump with a continuous `smoothstep` shoulder transition over `8m` so crossing onto dirt/grass is silky smooth.
3. **Real Solid Ramp Physics & Airborne Collisions**:
   - Compute exact **oriented local ramp coordinates `(localX, localZ)`** against every ramp's width, length, and slope angle:
     - Drive slowly up/down the ramp → **car physically climbs and tilts along the solid incline!**
     - Hit the ramp top at speed → **smooth launch along the ramp's real tangent vector!**
     - Hit the side/back of a ramp → **solid side collision bounce** (no ghosting through ramps!).
   - Keep **building / wall / rock collision checks ACTIVE while airborne** (checking `pos.y < obstacleTopY`) so you can jump *over* low barriers & ramps while still hitting tall Prison walls & cliffs properly.

### Phase 2 — Fix Police AI (Zero Circles / Zero Donuts!)
1. **Smart Road-Graph & Nearest-Spline Pursuit** ([`src/vehicles/pursuitAI.js`](file:///home/antigravity/neo-kyoto-horizon/src/vehicles/pursuitAI.js)):
   - **Fix `PATROL`:** Project each Police car onto its **actual closest spline point `rq.t`** and steer toward a lookahead target `rq.t + 0.035` ahead along the road — **zero detached dot, zero circling!**
   - **Fix `INVESTIGATE_LKP`:** Drive smoothly to the Last-Known Position, **stop cleanly at `<8m`**, and rotate the turret/headlight scan smoothly while parked (zero `9 m/s` donuts!).
   - **Predictive Intercept & Flanking:** Multiple Police units pick *different* approach angles (1 hugs rear bumper for EMP tether, 1 aims slightly ahead to cut off escape routes / Sector-4 gate).
   - **Clean Obstacle Recovery:** If speed `< 1.5 m/s` for `1.2s`, execute a deterministic straight back-up + turn-out recovery maneuver.

### Phase 3 — Real CC0 Scanned Textures & HDRI Skies (Poly Haven / ambientCG)
1. Write a clean downloader script (`tools/fetch_cc0_assets.py`) pulling **1K/2K CC0 seamless PBR sets**:
   - `asphalt_clean` & `asphalt_cracked` (road + alpine pass)
   - `cliff_rock_stratified`, `gravel_packed`, `meadow_grass`, `snow_fresh`, `concrete_weathered`
   - **2–4 Pure Sky HDRIs** (`golden_coast.hdr`, `noon_clear.hdr`, `alpine_crisp.hdr`, `amber_dusk.hdr`) — wired straight into Three.js `RGBELoader` → `PMREMGenerator` for **photorealistic skybox + real environment reflections** on every car panel!
2. Convert/compress to crisp web-ready sizes (`.jpg`/`.webp` or `1K` PNGs + mipmaps) so mobile loading stays fast.

### Phase 4 — Blender 4.0.2 Sculpted Terrains & HD Props (Zero Primitive Bricks!)
1. **Sculpted Blender Terrain (`blender/builders/build_terrain.py`)**:
   - Generate **multi-resolution sculpted terrain `.glb`** matching our exact road & Prison pad heights:
     - Tight mesh density along cliffs, road embankments, coastal bay shoreline, Quarry bowl, and Alpine ridges.
     - Proper UV projection + vertex-color biome splat masks (`grass / gravel / rock / snow / sand`) consumed by a **TSL Triplanar/Biome PBR Material** (eliminating stretched cliff textures!).
     - Built-in **roadside stone retaining walls, guardrails, and dirt shoulder berms** seamlessly hugging the highway.
2. **Real Blender Roadside Props (`blender/builders/build_props_hd.py`)**:
   - **`prop_traffic_cone.glb`**: beveled octagonal rubber base + tapered flexible cone + **2 crisp white reflective collar bands**!
   - **`prop_oil_drum.glb`**: 24-segment ribbed 55-gallon steel barrel + rolled top/bottom chimes + dual bung caps + hazard stripe!
   - **`prop_nitro_bottle.glb`**: sculpted NOS aluminum pressure cylinder with brass valve collar, pressure gauge bezel, & anodized mounting ring!
   - **`prop_barricade.glb`**: A-frame striped roadblock with diagonal hazard slats & flashing amber top beacon!
   - Wire all of them directly into `trackBuilder.js` + `Rapier3D` (replacing EVERY `ConeGeometry` / `CylinderGeometry` brick!).

### Phase 5 — Hero Vehicles, Lighting Polish & Live Verification
1. Upgrade **`car_police_interceptor.glb`** (either CC0/user-supplied `.glb` rigged in Blender OR rebuilt high-detail Interceptor with sculpted wide fenders, crisp black/white livery panels, recessed grille, real steel push bullbar, roof LED bar, & alloy rims).
2. Add **soft ground contact AO + distance-culled instanced foliage + crisp directional shadows** tuned for locked 60 FPS on desktop & smooth play on mobile.
3. Full **browser verification pass** confirming:
   - Zero physics jitter / zero idle camera shake
   - Smooth Police highway patrol, intercept, & stationary LKP search
   - Solid ramp climbing, side bounce, & speed-based launch
   - HD Blender cones/drums/barricades with Rapier3D physics
   - Real HDRI sky + scanned PBR terrain + live GitHub Pages deployment!

---

## 4. Quick Decisions Needed Before Starting Phase 1

*(Also popping up in the interactive modal so you can pick in one click!)*
1. **Online CC0 Cars vs. Blender Rebuild:** Should we pull CC0 supercars/police cars from open web repos where reachable (and let you upload any favorite `.glb` if a site blocks automated download), or strictly rebuild them in Blender 4.0.2?
2. **Target Quality vs. Mobile Load Size:** Keep total web download lean (**~12–18 MB**, 1K scanned PBR + optimized HDRIs for fast mobile loading) or go ultra-crisp (**~25–40 MB**, 2K textures desktop-first)?
3. **Terrain Scope:** Sculpt the **Riviera Basin** first to AAA showcase quality (then replicate the exact Blender pipeline to **Alpine Pass**), or rebuild both maps together?
