<div align="center">

# Back To The Race — LOCKDOWN

**Sunlit Coastal & Alpine Hypercar Pursuit · Stealth Free-Roam · Asphalt-Grade Arcade Racing**

[![Play Live](https://img.shields.io/badge/PLAY%20LIVE-GitHub%20Pages-ff174d?style=for-the-badge&logo=githubpages&logoColor=white)](https://zaid-asim.github.io/back-to-the-race/)
[![Three.js](https://img.shields.io/badge/Three.js-0.188.0%20WebGPU%20%2B%20TSL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Rapier3D](https://img.shields.io/badge/Rapier3D-0.21.0%20WASM-f74c00?style=for-the-badge&logo=rust&logoColor=white)](https://rapier.rs/)
[![Blender](https://img.shields.io/badge/Blender-4.0.2-e87d0d?style=for-the-badge&logo=blender&logoColor=white)](https://www.blender.org/)
[![Vite](https://img.shields.io/badge/Vite-6.4-646cff?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)

<br/>

<img src="docs/screenshots/back_to_the_race_garage.png" alt="Back To The Race — Live 3D Sunlit Garage Showroom" width="100%" />

<br/>

[**Play Now**](https://zaid-asim.github.io/back-to-the-race/) · [**Architecture**](ARCHITECTURE.md) · [**Chat History & Agent Sync**](CHAT_HISTORY.md) · [**Master Plans**](docs/plans/)

</div>

---

## Overview

**Back To The Race — LOCKDOWN** is a browser-based 3D racing and police-pursuit game built with **Three.js `0.188.0` (`WebGPURenderer` + TSL node shaders, automatic WebGL2 fallback)**, **Rapier3D WASM**, **Blender 4.0.2 procedural `.glb` assets**, and **CC0 Poly Haven HDRIs & 1K photoscanned PBR textures**.

No neon-purple clichés—just crisp sunlit Mediterranean coastal towns, alpine snow passes, real-time sky reflections, billowing drift smoke, heated brake rotors, and escalating high-pressure police chases.

---

## Key Features

### Core Gameplay
- **3 Game Modes:** `LOCKDOWN` (6:00 police vs. runner pursuit), `FREE ROAM`, and `RACE` (2-lap circuit).
- **Playable Factions:** Choose **Runner**, **Police**, or **Random**.
- **Heat 1 → 5 Escalation & Proximity Director:** Starts with **2** nearby interceptors and escalates to **5** coordinated units including **Heavy Enforcers (rammers)**, **EMP Specialists**, **Tactical Roadblock alerts**, and a circling **Pursuit Helicopter spotlight**.
- **5.8s EMP Tether & Sector-4 Detention:** Hold lock to arrest runners into Sector-4 Prison. Jailed players get a 4-tab detention hub (**Solo Lockpick Buffs**, **Help Team**, **Upgrade Bay**, **Spectate**). Free teammates can hold the Liberation Ring to trigger a **Jailbreak**.
- **Live Rotating Contracts:** Dynamic objectives every ~30s (**Gate Run**, **Speed Trap**, **Drift Zone**, **Smash Spree**, **EMP Escape**, **Air Show**, **Cash Drop**, **Rescue Teammate**) with a 3D world beacon.
- **Combo Multiplier (`×1 → ×5`) & Balanced `CR` Economy:** Near-misses, drifts, airtime, prop smashes, and slow-mo hitstop **Takedowns** chain into credit multipliers and Heat bounties (up to `3.5×`).

### Vehicles, Physics & Controls
- **3 Playable Supercars + Police Interceptor + Traffic:** `Veloce GT-S`, `Apex Stradale V12`, `Valkyrie RS-8` with swappable factory metallic paints and persistent upgrades.
- **Rebalanced Arcade-Sim Physics (`120 Hz` sub-stepped):** Flat-out base top speed **`~242 km/h`**, Tier 1 Nitro **`~280 km/h`**, Perfect Nitro **`~315 km/h`**, Shockwave **`~349 km/h`**, plus **`4%/s` slow passive Nitro recharge** and boosted drift/near-miss/smash gains.
- **Real Vehicle-to-Vehicle Collisions:** Player ↔ Police / Runners / Traffic separation, momentum impulses, spark bursts, damped camera recoil, and Takedown hitstop.
- **Device-Agnostic Input Hub:** Seamless **Keyboard** (`WASD`/Arrows, `Space` drift, `Shift` nitro, `Q`/`E` gadgets, `L` lights, `C` camera, `P`/`Esc` pause), **W3C Gamepad API** (analog triggers + dual rumble), and pluggable **Mobile Touch Controls** (`WHEEL` / `SLIDER` / `KEYS` modes).

### WebGPU TSL Rendering & World Craft
- **WebGPU-Native TSL Shaders (`src/effects/tslMaterials.js`):**
  - **Multi-Biome Triplanar Terrain Splatting:** Blends CC0 `grass`, `gravel`, `cliff_rock`, and `snow` by world slope & elevation (auto-compiles to WGSL on WebGPU and GLSL3 on WebGL2).
  - **Fresnel Animated Coastal Ocean:** Dual cross-scrolling wave normals, turquoise-to-cobalt depth absorption, sun glitter, and wave-crest foam.
  - **GPU Wind-Swaying Grass:** Zero-CPU vertex sway on alpha-cutout crossed billboards.
- **Compact High-Action Maps (`~1.0 km` basin):** **Riviera Basin** (`~2.7 km` loop) & **Alpine Basin Pass** (`~2.5 km` loop) sculpted in Blender 4.0.2 with upward-verified normals, matching outer-rim physics, gravel road shoulders, and red/white apex rumble curbs.
- **Animated World Life:** Spinning wind turbines, circling birds, passing bay boats, rotating prison radar dish, blinking hazard beacons, waving flags, drifting clouds over Poly Haven HDRIs, and circling heli spotlight.
- **Performance Optimized:** `mergeStaticByMaterial()` batches static GLBs into 1 mesh per material, Blender-decimated ~1.5k-tri branching trees, 1×-per-frame AI/collision/Rapier loop (eliminating the 8× death spiral), and 20 Hz minimap redraws.

---

## Repository Structure

```text
back-to-the-race/
├── index.html                  # Vite source entry & tactical HUD markup
├── package.json                # Dependencies & build scripts
├── vite.config.js              # Relative-base Vite config for GitHub Pages
├── ARCHITECTURE.md             # Modular architecture & InputSystem design
├── CHAT_HISTORY.md             # Synced multi-agent log, flow map & commit history
├── src/
│   ├── main.js                 # Engine boot, frame loop, collisions, camera & HUD
│   ├── style.css               # Slanted motorsport HUD & garage styling
│   ├── core/                   # assets.js, eventBus.js, inputSystem.js, matchState.js, economy.js
│   ├── physics/                # vehicleSim.js (120 Hz + car collisions), rapierWorld.js
│   ├── world/                  # trackData.js (splines/heightfield/LOS), trackBuilder.js
│   ├── vehicles/               # vehicleBuilder.js, pursuitAI.js (Heat 1–5 + Director)
│   ├── systems/                # pursuitSystem.js (vision cones, EMP, Cryo, roadblocks)
│   ├── effects/                # tslMaterials.js (WebGPU TSL), weatherAndParticles.js
│   ├── audio/                  # engineAudio.js (V12, gear shifts, EMP whine, sirens)
│   └── ui/                     # touchControls.js, minimap.js, prisonOverlay.js
├── blender/                    # Blender 4.0.2 procedural builders (terrain, cars, props)
├── tools/                      # fetch_cc0_assets.py (Poly Haven HDRIs & PBR downloader)
├── public/                     # Static runtime assets (models/, hdr/, textures/)
└── docs/
    ├── plans/                  # All master production & overhaul plans
    ├── bookmarks/              # Saved project URL bookmarks
    └── screenshots/            # Showroom hero & browser verification evidence
```

---

## Branches & Live Deployment

| Branch | Purpose |
| :--- | :--- |
| **`main`** | Full source code, Blender builders, CC0 tools, `docs/` plans & screenshots, `README.md`, and `CHAT_HISTORY.md`. |
| **`gh-pages`** | Built production bundle (`dist/` + `.nojekyll`) served live at **[zaid-asim.github.io/back-to-the-race](https://zaid-asim.github.io/back-to-the-race/)**. |

---

## Local Development

```bash
# Install dependencies
npm install

# Run dev server
npm run dev

# Build production bundle into dist/
npm run build

# Preview production build
npx vite preview --outDir dist --port 4183 --strictPort
```

### Rebuild Sculpted Terrains (Optional, requires Blender 4.0+)

```bash
blender --background --python blender/builders/build_terrain.py
```

---

## Planning & Design Docs

- [**Back To The Race — Master Plan**](docs/plans/back_to_the_race_master_plan.md)
- [**LOCKDOWN Pursuit Master Plan**](docs/plans/pursuit_master_plan.md)
- [**AAA Overhaul Plan**](docs/plans/aaa_overhaul_plan.md)
- [**Compact Basin & Heat 1–5 Overhaul Plan**](docs/plans/lockdown_overhaul_plan.md)
- [**Complete Multi-Agent Chat History & Flow Map**](CHAT_HISTORY.md)

---

## Controls

| Action | Keyboard | Gamepad | Touch |
| :--- | :--- | :--- | :--- |
| Drive / Brake / Reverse | `W` / `S` or `↑` / `↓` | `RT` / `LT` | Gas / Brake Pedals |
| Steer | `A` / `D` or `←` / `→` | Left Stick | Wheel / Slider / Keys |
| Drift / Handbrake | `Space` | `A` / `X` | Drift Button |
| Nitro / Shockwave | `Shift` / `E` | `RB` / `B` | Nitro Bottle Button |
| Gadgets (Cryo / Smoke / EMP) | `Q` / `E` | `LB` / `Y` | Gadget Buttons |
| Headlights / Stealth | `L` | `D-Pad Up` | Lights Pill |
| Switch Camera | `C` | `Select` / `RS` | `CAM` Chip |
| Pause | `Esc` / `P` | `Start` | `\|\|` Button |

---

## Credits

- **HDRIs & 1K Photoscanned PBR Textures:** CC0 assets via [Poly Haven](https://polyhaven.com/) (fetched via `tools/fetch_cc0_assets.py`).
- **3D Engine & Physics:** [Three.js](https://threejs.org/) (`WebGPURenderer` + TSL) and [Rapier3D](https://rapier.rs/).
- **Models & Terrains:** Procedural & sculpted assets generated with [Blender 4.0.2](https://www.blender.org/).
