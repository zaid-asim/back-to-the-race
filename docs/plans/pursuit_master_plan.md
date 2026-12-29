# Back To The Race — "LOCKDOWN" Free-Roam Pursuit Master Execution Plan

> **Vision:** Transform **Back To The Race** from a "tap-tap-go" rail racer into a **deep, tactile, high-adrenaline open-basin racing & police pursuit game** with **real analog steering, throttle, braking, reverse, off-road freedom, stealth bushes, 8-second Electro-Shock arrests, interactive Prison breakouts, Cryo Freezers, a balanced live Coin Generator economy, mid-round perks, smart vision-cone AI, and a realistic volumetric-cloud sky** — built strictly on our existing **Three.js `0.188.0` WebGPU/TSL + Rapier3D v0.21 + pure C99 PBR (`tools/texgen.c`) + Blender 4.0.2 `.glb`** stack, tuned for smooth mobile & desktop play.

---

## 1. Honest Diagnosis: Why It Feels Like "Tap-Tap-Go" Right Now

Inspecting the current codebase reveals the exact structural causes:

| Current Bottleneck | Exact Cause in Codebase | How This Plan Fixes It |
| :--- | :--- | :--- |
| **No real gas / brake / reverse** | [`src/main.js#L999`](file:///home/antigravity/neo-kyoto-horizon/src/main.js#L999) forces `throttle = 1` permanently on mobile with binary steer buttons. | Dedicated **Throttle**, **Brake/Reverse**, **Drift**, **Analog Steering Wheel / Drag Slider / Buttons** with smooth speed-sensitive torque & full **reverse gear**. |
| **Stuck on a narrow invisible rail** | [`src/main.js#L1176`](file:///home/antigravity/neo-kyoto-horizon/src/main.js#L1176) hard-clamps `signedOffset` to `±10.65m` on a ~1.55 km loop. | Remove rail clamping! Expand into a **~1.8 km × 1.8 km Free-Roam Basin** with a **~6.8 km planned grand circuit**, dirt cutbacks, town alleys, forest stealth pockets, & **Sector-4 Prison**. |
| **Unlimited effortless Nitro** | [`src/main.js#L1056`](file:///home/antigravity/neo-kyoto-horizon/src/main.js#L1056) regenerates `+5.5%/sec` passively forever. | **Zero passive nitro regen!** Nitro is *earned* via drifting, airtime, near misses, prop smashes, risk-line canisters, or purchased pit refills. |
| **Sky looks flat / basic** | [`createTSLSkyMaterial`](file:///home/antigravity/neo-kyoto-horizon/src/effects/weatherAndParticles.js#L112) uses 3 simple noise octaves stretched on a dome. | Full **TSL Rayleigh + Mie atmospheric scattering + multi-layer lit cumulus clouds with silver-lining edges, aerial haze, sun glare, & live time-of-day cycling**. |
| **No risk/reward loop** | [`src/vehicles/trafficAndAI.js`](file:///home/antigravity/neo-kyoto-horizon/src/vehicles/trafficAndAI.js) only runs spline-following lane racers. | Full **Asymmetrical Pursuit Loop**: **Police vs. Runners** + **Vision-Cone AI** + **Stealth Bushes** + **8s Electro-Shock EMP** + **Sector-4 Prison & 10s Jailbreak** + **Balanced Economy & Perks**. |

---

## 2. Reference Study: What Works in Asphalt Nitro & Classic Pursuit Games

We synthesize the sharpest mechanics from four proven pursuit designs while avoiding their weakest frustrations:

| Game / Mode | What It Does Best | Weakness We Fix in *Back To The Race* |
| :--- | :--- | :--- |
| **Asphalt Nitro — `Catch` Mode** | You drive as the **Police supercar** armed with **limited EMP blasts** (3–5 charges) to stun/bust fleeing suspects before time runs out; **suspects fight back** with shock mines that spin cops & cancel active EMP locks! | Original was locked to a linear track with instant KO & no jailbreak. **We add free-roam maneuvering, 8s continuous EMP tether tension, and Prison escapes.** |
| **Asphalt 9 — `Hunted` Mode** | Intense chase audio, flashing pursuit units, high-risk blockades & ramps, clear dramatic red/blue **BUSTED** tension, no-wreck thrill. | Getting busted ended the whole run instantly. **We replace Game Over with Sector-4 Prison gameplay (upgrades, spectate, solo/team buff tasks, 10s ally rescue)!** |
| **NFS: Hot Pursuit & Rivals** | Distinct **Cop vs. Racer tech asymmetry** (EMP, Roadblocks, Radar vs. Jammer, Turbo, Countermeasures), Heat/Bounty multiplier rewarding bold driving, seamless drop-in pursuit inside free roam. | Gadget spam in modded builds breaks skill. **We balance limited charges, cooldowns, shield timing counters, and coin-backed restocks.** |
| **Cops & Robbers / Jailbreak** | Deep cat-and-mouse drama: **caught teammates aren't eliminated** — allies risk everything to **hold the Prison gate** for a breakout; hiding breaks chases! | On-foot jail phases can drag slowly. **Every prison activity takes 5–12s and meaningfully buffs you or free allies — or you watch the live chase cam.** |

---

## 3. Core Game Modes (Single-Player Smart AI Now, Multiplayer-Ready Architecture)

Because the game currently ships on static GitHub Pages HTTPS (zero backend server required), every mode runs locally at **60 FPS with smart AI** — while using a clean deterministic **match-state reducer** (`src/core/matchState.js`) so WebSocket/WebRTC multiplayer can drop in cleanly later if desired.

1. **`LOCKDOWN` (Hero Pursuit Mode — Planned Big Circuit + Free Roam)**
   - **6–8 Cars on map**: **1–2 Interceptor Police** (player chooses **Police**, **Runner**, or **Random Draft**) vs. **5–6 Runners** (player + smart AI or all AI targets).
   - **Win Conditions**:
     - **Police Win**: Lock all Runners inside Sector-4 Prison simultaneously (or earn highest Arrest Score before the 6:00 round clock ends).
     - **Runner Win**: Keep at least **1 Runner free** when the clock hits `00:00` (with massive bonus for circuit laps completed, Heat survived, & teammates freed!).
2. **`FREE ROAM` (Sandbox + Escalating Heat)**
   - Drive freely anywhere across the entire basin — test drift lines, hit canyon jumps, smash props, hunt hidden Nitro caches, practice hiding in bushes, visit the **Pit Upgrade Bay**, or **trigger an optional chase** by speeding past a Patrol unit or smashing through a speed camera!
3. **`GRAND CIRCUIT RACE` (Upgraded Classic Mode)**
   - The full ~6.8 km circuit with real throttle/brake/reverse, earned-only Nitro, mid-race Perks, and optional ambient Police patrols.

---

## 4. Real Driving Physics, Manual Controls & "Juice"

### 4.1 Real Vehicle Dynamics (`src/physics/vehicleSim.js`)
Replacing arcade rails with a **tactile weight-transfer arcade-sim** (120 Hz fixed sub-step, zero external physics overhead for wheels, Rapier3D WASM for destructibles & world props):
- **Engine Torque Curve & 6-Speed Gearbox** (plus **Reverse `R`** & Neutral): progressive RPM buildup, authentic peak torque band, downshift engine braking when lifting off throttle!
- **Independent Surface Physics**:
  - **Dry Asphalt** (`grip 1.00`, `drag 0.25`) — crisp corner carving & hard trail-braking.
  - **Alpine Frost Asphalt** (`grip 0.84`, `drag 0.26`) — longer progressive powerslides + cool snow spray.
  - **Dirt / Quarry Gravel** (`grip 0.76`, `drag 0.42`) — loose tail whip, tan dust roostertails, higher suspension bumpiness.
  - **Grass / Meadow Off-Road** (`grip 0.68`, `drag 0.56`) — heavier off-road drag (upgradable with *All-Terrain Tires* perk!).
  - **Deep Stealth Bush** (`grip 0.62`, `drag 1.10`) — quiet crawl damping so you tuck in smoothly without blasting straight out the other side!
- **True Reverse & J-Turn Physics**: holding **Brake** stops the car (`>1 km/h`), pausing 0.18s at zero engages **`R` (Reverse up to 52 km/h)** — steer opposite while reversing + snap **Drift + Gas** to rip a movie-style 180° J-turn away from a Police car!
- **Dynamic Weight Transfer**: longitudinal dive on braking (shifts grip to front for sharp turn-in!), rear squat on acceleration/Nitro, lateral roll into turns, bottoming-out spark scrape on heavy ramp landings.
- **No Invisible Walls on Road**: leave the asphalt anytime to cut switchbacks, dodge down canyon beds, or duck into groves! Hard collisions only exist on **actual physical structures** (buildings, rock cliff faces, steel railings on elevated bridge decks, Prison walls).

### 4.2 Controls: Mobile-First Real Driving (Zero "Tap-Tap-Go"!)
Three player-selectable steering schemes in Pause / HUD quick-toggle, **all with true simultaneous multi-touch**:

1. **Analog Steering Wheel (Default on Mobile)** — smooth drag-rotating steering wheel on bottom-left (1:1 progressive steering angle + subtle spring auto-center + visual degrees indicator).
2. **Smooth Thumb Slider** — horizontal drag bar for rapid micro-adjustments during high-speed chases.
3. **Tilt / Gyroscope (Optional)** — `DeviceOrientationEvent` calibration toggle (plus clean fallback Left/Right progressive ramp buttons for desktop/comfort).

**Mobile Landscape Control Layout (zero screen clutter, thumb-ergonomic):**

```
┌──────────────────────────────────────────────────────────────────────┐
│ [||] [ROLE: RUNNER] [HEAT ★★★] [RADAR: CLEAR]   [CR 420 (+4/s)] [04:12] │
│ ┌──────────┐            [===== NITRO (EARNED) =====]       [KM/H 186]   │
│ │ BIG MAP  │             (EMP / ESCAPE RING HERE)            [G4]       │
│ │ w/BUSHES │                                                            │
│ │ & PRISON │   (Diegetic 3D world-space rings: EMP 0–8s,                │
│ └──────────┘    Prison Escape 0–10s, Stealth Eye Icon)                  │
│                                                                         │
│                                                 [❄ FREEZE / ⚡ CHARGE] │
│  ╭────────╮                                      [🔥 NITRO] [⏻ DRIFT]   │
│  │ STEER  │  [LIGHTS/                                ┌─────┐  ┌─────┐   │
│  │ WHEEL  │   STEALTH]                               │BRK/R│  │ GAS │   │
│  ╰────────╯                                          └─────┘  └─────┘   │
└──────────────────────────────────────────────────────────────────────┘
```
- **Desktop Keys**: `W/↑` Gas, `S/↓` Brake/Reverse, `A/D` or `←/→` Steer, `Space` Drift/Handbrake, `Shift` Nitro, `E` / `F` Role Gadget (*Cryo Freezer* / *EMP Charge*), `Q` Secondary Gadget (*Smoke Decoy* / *Radar Sweep*), `H` Headlights/Stealth, `G` Activate Escape (at Prison), `C` Camera, `M` Map zoom.

### 4.3 "Game-Like Juice" Checklist
- **Hit-stop (`45ms` brief micro-freeze)** on Electro-Shock Bust, Cryo Freeze Shatter, & hard Takedowns.
- **Elastic Camera Rig**: pulls slightly forward on braking, swings wide on drifts, **swivels rearward automatically during Reverse (`R`)**, shakes with decaying harmonic impulse on bumps & EMP sparks, widens FOV dynamically with speed & turbo.
- **Diegetic World VFX (Zero generic text spam!)**: glowing arcing lightning beam between Police & Runner, crystalline **ice shell shader** wrapping frozen Police cars, subtle rustling/darkening leaf vignette inside Stealth Bushes, ground-projected **red/blue flashing siren light reflections** sweeping across wet/asphalt roads, exhaust backfire flames on gear shifts, **real headlight cones & brake lights** (turning lights *off* while hiding actually dims your silhouette!).
- **Soundscape Upgrades** (building on our realistic V12 `engineAudio.js`): muffled low-RPM idle & crickets/breeze inside stealth bushes, escalating **high-voltage coil whine** (0→8s EMP tether), booming **sub-bass electric discharge**, **cryo glass-freeze crackle + creaking ice**, distant **Doppler-shifted Police siren**, **metallic prison alarm klaxon** during 10s Jailbreak, crisp coin-tick chime.

---

## 5. The Big Map: "Riviera Basin" (~1.8 km × 1.8 km Open World)

Expanding from a single 1.55 km loop into **6 interconnected districts** around a **~6.8 km Grand Circuit** (all sharing one exact analytical/grid heightfield so nothing floats or sinks!):

```mermaid
flowchart TB
    TOWN["Old Harbor Town (South)<br/>Narrow café alleys, awnings, reverse-escape squares"]
    COAST["Coastal Bridge & Cliffside (West)<br/>High-speed straight, ocean jumps, hairpin overlooks"]
    TUNNEL["Twin-Fan Railway Tunnel (East)<br/>Split-lane industrial tunnel, zero helicopter/radar LOS"]
    QUARRY["Red Rock Quarry & Dirt Cuts (Southeast)<br/>Wide dusty off-road bowl, destructible barrels, shortcuts"]
    FOREST["Stone-Pine & Olive Stealth Reserve (Center-West)<br/>Dense hideout bushes, dirt trails, narrow escape cuts"]
    ALPINE["Upper Granite Switchbacks (North-East)<br/>Elevation climb, snow-dusted rock walls, viaduct jumps"]
    PRISON["SECTOR-4 DETENTION COMPOUND (Center-North)<br/>Fortified concrete yard, 3 gate roads, jump-in ramp,<br/>10s External Liberation Ring, Pit/Upgrade Bay"]

    TOWN <--> COAST
    TOWN <--> QUARRY
    COAST <--> FOREST
    COAST <--> PRISON
    FOREST <--> PRISON
    QUARRY <--> TUNNEL
    TUNNEL <--> ALPINE
    ALPINE <--> PRISON
    FOREST <--> TOWN
```

### Key Landmarks & Tactical Design
- **Sector-4 Detention Prison** (placed centrally so any Runner can reach it within **25–45s** from anywhere on the map!):
  - Outer concrete wall, sliding steel bar gate, guard towers with rotating amber/white spotlights, interior courtyard with painted holding bays.
  - **22m Liberation Zone** painted on the asphalt outside the main gate (amber dashed ring turning electric green during an active 10s breach!).
  - **SkillShortcut Jump**: a canyon dirt ramp lets bold Runners vault right *past* a gate-camping cop into the breach ring!
- **Stealth Bush Zones (~45 strategically placed hideout pockets)**:
  - Placed right off blind corners, behind villas, beside quarry walls, and deep inside the Pine Reserve so **good line-of-sight breaks genuinely reward map knowledge**.
- **2 Repair / Pit & Coin-Shop Service Bays** (marked cleanly on the map): drive through slowly to buy tactical refills (Freezer charge, EMP pack, Nitro canister, Chassis repair) using earned Coins!
- **Performance Guarantee for Mobile Phones**:
  - **Spatial Hash Grid (`100m` cells)** for `O(1)` bush, building, barrier, and destructible checks (zero slow `O(N)` full-map loops!).
  - **`InstancedMesh`** batching per species (`tree_stone_pine`, `tree_cypress`, `bush_stealth_cluster`, rocks, streetlamps) with **distance culling (`220m` mobile / `380m` desktop)** to hold **≤ 95 draw calls** and **60 FPS**!

---

## 6. Deep Dive: Asymmetrical Pursuit Mechanics

### 6.1 Stealth & Hide-in-Bush System
- **Line-of-Sight (LOS) Check**: Police cars detect Runners via:
  1. Forward **Vision Cone (`75°`, `115m` range)** blocked by terrain hills, buildings, & tunnel curves (real ray-sampled check every `0.15s`!).
  2. Close **Engine-Noise Radius (`22m` driving fast, `10m` creeping `<20 km/h`, `6m` Lights-Off Idle!)**.
- **Inside a Stealth Bush Cluster**:
  - Visual feedback: soft dark-green edge vignette, rustling audio, bush mesh gently sways, **Overhead Stealth Eye** shifts: `SPOTTED (Red)` → `SEARCHING (Amber)` → `HIDDEN (Green)`.
  - Once you break LOS and stay inside a bush for **1.8s**, your blip **vanishes completely from the Police minimap** (Police sees only a fading ghost marker of your **Last Known Position**!).
  - **Fair Anti-Camp Rules**:
    - If a Police car drives within **14m** of your bush OR fires a **Thermal Radar Sweep**, the bush flares amber and exposes you instantly!
    - Staying stationary in the *same* bush longer than **25s** slows your Coin Generator (`×0.35`) to reward bold movement between spots.

### 6.2 The 8-Second Electro-Shock Tether ("EMP Charge")
Exact flow matching what you described, balanced for intense counterplay:
1. **Acquire Target**: Police approaches within **38m** of a spotted Runner with clear LOS → glowing lock reticle snaps onto the target; **`⚡ CHARGE`** button pulses ready.
2. **Initiate Charge**: Police taps **`CHARGE`** (spends `1` EMP charge — **limited ammo**, base 3 max, +1 every 32s or bought at Depot!).
3. **8.0-Second Continuous Tether**:
   - A crackling **high-voltage cyan-white electric arc** links Police bumper to target roof.
   - Diegetic **circular 8-segment ring** fills around the target car (`0.0s → 8.0s`).
   - **Target Speed Penalty**: subtle electrical stutter (`-12%` top speed above `4.0s`) so the Runner feels the panic — *never* instant unfair freeze!
   - **How the Runner Breaks the Tether**:
     - Pull farther than **`44m`** out of range (decays rapidly after 0.6s grace buffer!)
     - Break LOS around buildings / tunnel pillars / steep cliff for **`1.4s`**
     - Duck into a **Stealth Bush** out of sight
     - Slam Police with a **`Cryo Freezer`** (instant break + 4.5s freeze!)
     - Trigger **`EMP Capacitor Shield`** perk/gadget (pauses lock for 3.5s)
   - *(Note: If the tether breaks early, the Police keeps partial cooldown refund so chasing feels fair, not punishing!)*
4. **8.0s Completion — Electro-Shock Arrest**:
   - **Massive arc explosion + `0.3s` slow-mo camera zoom** → target car lights dead, chassis jolting with blue arcs, tires locking to halt → **Runner transferred into Sector-4 Prison**!
   - **Police Reward**: instant **`+150 CR` Arrest Bounty** + **permanent `+2 CR/s` Coin Generator boost** for the rest of the round (capped reasonably at `+12 CR/s` max so it stays exciting, never broken)!

### 6.3 Cryo Freezer & Tactical Gadgets (Balanced Ammo + Cooldown)

| Side | Gadget | Effect | Ammo & Cooldown | Counterplay |
| :--- | :--- | :--- | :--- | :--- |
| **Runner** | **❄ Cryo Freezer** | Fires forward/rear frost pulse (or drops icy mine) within **24m**: encases Police in **crystalline ice for `4.5s`**, canceling active EMP tether & halving momentum to stop! | `2` charges (max `3` w/ perk), `16s` recharge or `60 CR` Pit refill | Police can dodge wide laterally or buy *Thermal Heater* perk (`-30%` freeze time). |
| **Runner** | **🌫 Smoke Decoy** | Drops dense rolling dust/smoke cloud blocking Police LOS cone for `6s` + cuts radar blip for `3.5s`. | `2` charges, `22s` recharge | Useless if Police is already within `12m` direct proximity. |
| **Runner** | **🛡 EMP Shield** *(unlock/buy)* | Blocks EMP tether buildup for `3.5s`. | `1` charge, `28s` cooldown / `75 CR` | Bait Police into committing charge right before popping shield! |
| **Police** | **⚡ Electro Charge** | **8s continuous tether** → Electro-Shock Arrest to Prison! | `3` charges, `25s` cooldown (refunded if broken `<2s`) | Break range/LOS, bushes, Cryo Freezer, or J-turn. |
| **Police** | **📡 Radar Sweep** | `6s` pulse reveals **hidden bush Runners** & Last-Known headings within `260m`. | `2` charges, `30s` cooldown / `55 CR` | Runners can sprint to a new bush right after sweep ends! |
| **Police** | **🚧 Spike Strip / Barricade** | Drops compact strip behind/ahead; tires slow `-35%` for `4s` (auto-reinflate!). | `2` charges, `24s` cooldown | Jump ramps over it or swerve cleanly into dirt shoulder. |
| **Police** | **🚀 Interceptor Surge** | `3.5s` heavy high-torque pursuit burst to close gaps on long straights. | Uses earned Pursuit Nitro | Drains pursuit bar — save for straight highways! |

### 6.4 Sector-4 Prison Compound (Rich Gameplay Inside Jail — Zero Dead Time!)
The moment a car is Electro-Shocked, the screen smoothly wipes to the **Sector-4 Courtyard Camera** showing your locked car behind steel bars while the live chase continues outside. You get **4 instant interactive tabs**:

1. **🔧 Garage / Tune Bay** — spend earned `CR` immediately on **temporary match buffs** (Engine +1, Grip +1, Stealth +1, Battery Shield +1) or **permanent unlocks** (cars, paints, base rig levels).
2. **👁 Live Chase Cam** — cycle freely across every free Runner & Police unit in real time, watching chases, bush hides, and rescues! (Tactical button lets you ping a spotted Police location on your teammates' minimap!)
3. **⚡ Solo Breakout Buff Tasks** *(quick 6–10s interactive micro-challenges — fun, crisp, mobile-friendly!)*:
   - **Relay Lockpick** — tap moving pulse inside 3 green timing zones.
   - **Battery Overclock** — hold-and-release throttle valve cleanly inside the optimal RPM band.
   - *Reward*: grants **up to 2 stacked buffs** for when you break out (**`+35%` EMP Shield**, **`+1` Free Nitro Bar**, **`-2s` Escape Timer assist**, **`+1` Cryo Freezer charge**).
4. **🤝 Assist Free Teammates (Team Buff Tasks!)**:
   - **Scramble Patrol Radar** — quick 4-node circuit trace → **hides all free Runners from Police map for `8s`!**
   - **Drain EMP Coils** — rapid capacitor tap → **adds `+2.0s` to Police EMP lock requirement (8s → 10s) for `15s`!**
   - **Overcharge Ally Cryo** → restores **`+40%` Freezer cooldown** to every free ally + pays you **`+45 CR` Assist Reward**!
   - *(Note: Players can't farm unlimited AFK tasks — 12s cooldown per task type.)*

### 6.5 The 10-Second Prison Escape (Jailbreak)
- Any **free Runner** (player or smart rescue AI!) drives into the **22m Liberation Zone** outside Sector-4's steel gate and taps **`ESCAPE`** (or presses `G`).
- A **loud pulsing alarm beacon** flashes on the Prison gate and alerts Police on the minimap (fair chase drama!).
- **Stay inside the 22m ring for `10.0` continuous seconds** (leaving briefly pauses rather than resets for 2s grace window so drifting tightly around the ring feels awesome, not frustrating!).
- At **`10.0s`**: steel gate explodes open, **ALL detained Runners launch out at `85 km/h` with `3.5s` invulnerability ghosting** (prevents cheap instant re-arrests!), carrying every buff they earned in jail!
- **Rescuer Reward**: **`+180 CR`**, **`+50%` Nitro**, **1 instant Mid-Round Perk Card**, and Hero banner **`PRISON BREAK!`**
- **Anti-Camp Protection for Prison**: If Police idles within `40m` of the gate with no free Runner nearby for `>12s`, Police **Coin Generator drops by `60%`** — naturally encouraging Police to actually patrol and hunt rather than sit on the gate!

---

## 7. Balanced Coin Generator & Non-Overwhelming Economy

One clean currency: **`CR` (Credits)** — zero confusing gems/tokens/lootboxes!

### 7.1 Live Income Rates (Tuned for ~6-Minute Round = `900–1,600 CR`)

| Source | Runner `CR` | Police `CR` | Balance Purpose |
| :--- | :--- | :--- | :--- |
| **Passive Coin Generator (Base)** | **`+2.5 CR/s`** moving (`+0.8` hidden idle / prison) | **`+3.0 CR/s`** patrolling (`-60%` if gate-camping) | Steady flow even for beginners — never stuck broke! |
| **Active Heat / Chase Bonus** | **`×1.5` to `×2.5`** multiplier when Police within `90m` | **`+2.0 CR/s` permanent stack per arrest** *(cap: `+12/s`)* | Risk = faster generator growth! |
| **Arrest / Electro-Shock** | — | **`+150 CR`** | Big satisfying payoff for 8s lock skill. |
| **Break EMP Tether** | **`+60 CR`** | — | Rewards evasive driving & bush plays. |
| **Cryo Freeze a Cop** | **`+75 CR`** | — | Encourages fighting back vs. just running. |
| **Stealth Evade (Lost Police)** | **`+90 CR`** | — | Rewards map knowledge & bush hiding. |
| **10s Prison Escape Rescue** | **`+180 CR`** (+50 CR to freed allies) | — | Biggest team reward — motivates heroic rescues! |
| **Prison Assist Task** | **`+45 CR`** | — | Even jailed players stay economically active. |
| **Circuit Lap / Drift / Near Miss** | **`+120 CR` lap** / `+10–25 CR` stunts | **`+20 CR` bump/intercept** | Connects classic driving skill straight to economy. |

### 7.2 Balanced Spend Sinks (Anti-Snowball Pricing)

| Category | Item | Cost (`CR`) | Notes |
| :--- | :--- | :--- | :--- |
| **In-Match Tactical Refills** *(at Pit Bay or Prison)* | Full Earned Nitro Canister | `50 CR` | Instant escape button, doesn't replace skill. |
| | Cryo Freezer / Radar Refill (+1) | `65 CR` | Fair cooldown bypass in clutch moments. |
| | EMP Capacitor Shield (+1) | `80 CR` | Single-use counter against aggro Police. |
| | Chassis Repair / Reset Heat-Freeze | `45 CR` | Removes tire damage / brief cooldown wipe. |
| **Generator Rig Upgrades (In-Match)** | Generator Mk.II → Mk.IV | `120 / 240 / 380 CR` | `+1.5 / +3.0 / +4.5 CR/s` — *pays off if bought early!* |
| **Permanent Garage Progression** | Unlock **Apex Stradale V12** / **Valkyrie RS-8** / **Interceptor GT** | `1,500 / 2,800 / 2,200 CR` | Achievable in 2–4 fun rounds (zero grind walls!). |
| | Permanent Engine / Grip / Nitro / Gadget Ranks (Lv 1–5) | `250 → 450 → 700 → 1,000 → 1,400 CR` | Subtle `+4%` per rank so skill always beats stats! |

> **Rubberband Economy Floor**: When all Runners except 1 are locked in Prison, the last free Runner automatically receives **`LAST STAND: ×2.0 CR/s + +20% Nitro Gain`** so heroic solo comebacks and dramatic 10s Jailbreaks happen constantly!

---

## 8. Mid-Round Perks (Crisp Pick-1-of-3 Draft Cards)

To keep rounds feeling fresh *without* cluttering the screen: whenever a player hits a **milestone** (survives `75s` unbusted, escapes EMP twice, rescues Prison, or arrests `2` Runners), a **clean, translucent slanted 3-card strip** pops up (auto-pauses cleanly in single-player for zero crash panic, with big thumb-friendly tap targets!).

| Runner Perks (Pool of 8) | Police Perks (Pool of 8) |
| :--- | :--- |
| **Deep Foliage** — Hide `40%` faster in bushes; `2s` shorter radar glow. | **Overclocked Coil** — EMP locks in **`6.8s`** instead of `8.0s`! |
| **Cryo Capacitor** — Freezer recharge **`-22%`**, `+4m` pulse range. | **Long Tether** — EMP range extends from `38m → 46m`! |
| **Insulated Frame** — Police need **`+1.8s` longer** to shock you! | **Thermal Optic** — Radar Sweep covers `+35%` area & lingers `+2s`. |
| **All-Terrain Grip** — Off-road grass/gravel drag reduced by **`35%`**. | **Bounty Rig** — Arrest payout `+30%` & Generator cap `+4 CR/s`. |
| **Drift Dynamo** — Drifts generate **`+35%` more Nitro**. | **Heated Core** — Ice Freeze duration reduced **`4.5s → 3.0s`**. |
| **Mint Rig** — Passive Coin Generator **`+35%`**. | **Intercept Torque** — Acceleration boosted `+12%` off-road. |
| **Silent Exhaust** — Noise detection radius shrunk to `60%`. | **Quick Reload** — Spike Strip & Radar cooldown **`-22%`**. |
| **Escape Artist** — Prison hold takes only **`8.2s`** instead of `10.0s`! | **Lockdown Pursuit** — Nitro surges charge `+25%` faster near runners. |

---

## 9. Sky, Lighting & Asset Realism Upgrades (Pure Shading & C99 PBR Only)

Zero neon-purple, zero Japanese theme, zero cartoon PNG cutouts!

1. **Next-Gen TSL Sky Dome (`src/effects/weatherAndParticles.js`)**:
   - Physically based **Rayleigh zenith-to-horizon scatter + Mie warm solar forward scattering** (true azure sky cooling overhead with golden-peach horizon haze!).
   - **Multi-octave volumetric-shaded cumulus + faint high cirrus cloud layer** with **directional sunlight rim lighting / dark shaded cloud bases** (using vertical derivative sampling in TSL so clouds look sculpted and fluffy instead of flat grey noise!).
   - **Dynamic Time-of-Day Cycle**: smoothly drifts across Morning Crisp → High Noon → Golden Coast → Warm Amber Dusk, automatically updating sun angle, directional shadow angle, fog aerial-perspective tint, & hemisphere bounce!
   - **Dynamic Emergency Reflections**: subtle red/blue point-light strobes mounted on Police lightbars reflect cleanly off clearcoat car paint, wet spots, tunnel concrete, and Prison walls.
2. **New Pure-Shading Blender 4.0.2 `.glb` Models (`blender/builders/`)**:
   - **`car_police_interceptor.glb`**: sculpted wide-body interceptor based on our best subdivided chassis + steel push bullbar, roof aero lightbar (`LightBar_R/B` emissive pivots), antennas, dual-tone satin black/white livery.
   - **`prison_compound.glb`**: modular Sector-4 fortified perimeter wall, angled watchtowers, glowing spotlight cones, sliding steel bar gate (`PrisonGate` animated pivot), central holding bays, beacon tower.
   - **`bush_stealth_cluster.glb`**: dense multi-layered rounded wild shrub/olive bush constructed from branching inner twigs + overlapping sculpted pure-shading frond clusters with deep `COLOR_0` core AO gradient (looks lush & hides cars convincingly!).
   - **`service_bay.glb`**: open steel canopy pit/repair arch with grounded concrete pads & clean glowing cyan/amber bay stripes.
3. **New Pure C99 PBR Textures (`tools/texgen.c`)**:
   - **`ice_crystal_*`** (albedo/normal/rough): translucent faceted crystalline frost overlay applied to frozen Police cars!
   - **`prison_concrete_*`**: weathered poured formwork concrete with subtle staining & vertical joint seams.
   - **`offroad_mud_*`**: packed ochre dirt/gravel rutted field map blended smoothly across off-road zones.
   - **`police_livery`**: crisp mathematically aligned interceptor markings (zero blurry cartoons).
4. **Terrain Biome Blending (Pure TSL Node Material)**:
   - Upgrade flat ground into **height + slope-normal TSL splat shading**: coastal sand → dry olive grass → ochre gravel dirt trails → striated limestone cliff rock → crisp alpine snow ridges!

---

## 10. Smart Pursuit, Stealth & Jailbreak AI (`src/vehicles/pursuitAI.js`)

AI must feel **alive, fair, and genuinely smart — never dumb rails or cheating wallhacks**:

1. **Multi-Whisker Collision Avoidance**: every AI casts 5 forward radial checks against buildings, Prison walls, rock outcrops, & traffic so they steer cleanly around obstacles and trigger a **3-point reverse recovery** if ever boxed in!
2. **AI Police Brain (State Machine: `PATROL → INVESTIGATE_LKP → CHASE → EMP_LOCK → DEFEND_PRISON → FROZEN`)**:
   - **No cheating radar!** Only switches to `CHASE` when a Runner enters actual Vision Cone / Noise Radius (or during active Radar Sweep!).
   - When a Runner ducks into a bush & breaks LOS, Police smoothly shifts to **`INVESTIGATE_LKP`**, drives to the last-known spot, **slowly sweeps left/right looking**, then resumes patrol if unfound!
   - Inside **`EMP_LOCK`**, aggressively matches speed & hugs the Runner's lane while avoiding oncoming traffic/spikes — visibly reacting with skid marks when J-turned!
   - When the **10s Jailbreak alarm** rings, Police reacts after a realistic **`2.2s` delay** and sprints back along the shortest road route to defend Sector-4.
3. **AI Runner Brain (State Machine: `CIRCUIT_RUN → EVADE_POLICE → BUSH_STEALTH → JAILBREAK_RESCUE → JAILED_ASSIST`)**:
   - Cuts off-road, weaves down Old Harbor alleys, drops **Cryo Freezer** when an EMP tether exceeds `4.0s`, dives into the nearest **Stealth Bush** when low Nitro + line-of-sight broken, and **heroically routes to Sector-4 Prison to execute the 10s Jailbreak rescue** whenever a teammate (including **you!**) is locked up!
   - Even when jailed, AI teammates periodically run **Assist Tasks** so the match feels alive like a real team game.

---

## 11. Concrete 6-Phase Execution Roadmap

Each phase produces a **live testable milestone**, keeps GitHub Pages mobile builds green, and stays strictly inside our **≤ 95 draw call / 60 FPS mobile budget**:

| Phase | Scope & Files | Verification Gate |
| :--- | :--- | :--- |
| **Phase 1: Real Driving, Controls & Earned Nitro** | New [`src/physics/vehicleSim.js`](file:///home/antigravity/neo-kyoto-horizon/src/physics/vehicleSim.js) (torque curve, 6-speed + Reverse, J-turns, off-road surface drag, free-roam no-rail driving). Upgrade [`src/main.js`](file:///home/antigravity/neo-kyoto-horizon/src/main.js) & [`src/style.css`](file:///home/antigravity/neo-kyoto-horizon/src/style.css) (remove forced mobile auto-gas; add **Analog Steering Wheel / Drag Slider**, **Gas + Brake/Reverse pedals**, **Lights/Stealth toggle**, **Zero passive Nitro regen**). | Drive forward, brake smoothly to 0, hold Reverse backward, execute a 180° J-turn, verify multi-touch Gas + Wheel + Drift + Nitro works cleanly on mobile! |
| **Phase 2: Upgraded TSL Sky & Big Riviera Basin** | Upgrade [`src/effects/weatherAndParticles.js`](file:///home/antigravity/neo-kyoto-horizon/src/effects/weatherAndParticles.js) (**Rayleigh/Mie + sculpted cumulus/cirrus clouds + dynamic ToD**). Expand [`src/world/trackData.js`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackData.js) & [`src/world/trackBuilder.js`](file:///home/antigravity/neo-kyoto-horizon/src/world/trackBuilder.js) into the **~6.8 km Basin**, dirt shortcuts, town alleys, TSL biome terrain splatting, and **`100m` spatial hash grid** for 60 FPS. | Confirm glorious sunlit clouds, open off-road driving across valleys/hills/shortcuts without invisible rail walls, crisp terrain splat shading, & steady FPS. |
| **Phase 3: New C99 PBR + Blender Pursuit Assets** | Extend `tools/texgen.c` (`ice_crystal`, `prison_concrete`, `offroad_mud`). Add Blender 4.0.2 builders (`car_police_interceptor.glb`, `prison_compound.glb`, `bush_stealth_cluster.glb`, `service_bay.glb`). Wire into [`src/core/assets.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/assets.js). | Re-run `texgen` & Blender export (0 warnings, total GLBs < 5.5 MB), verify pure-shading models with animated Prison gate, flashing Police lightbars, and lush hideout bushes. |
| **Phase 4: Core Pursuit, Stealth, 8s EMP & Cryo Freezer** | New [`src/core/matchState.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/matchState.js) & [`src/systems/pursuitSystem.js`](file:///home/antigravity/neo-kyoto-horizon/src/systems/pursuitSystem.js) (role select Police/Runner, LOS vision cones, **Stealth Bushes**, **8s Electro-Shock tether FX + slow-mo arrest**, **Cryo Freezer + ice shader + Smoke Decoy + Radar Sweep + Spike Strip**). | Play both Police & Runner: test hiding in bushes until blip vanishes, hitting Radar to reveal, holding EMP 8.0s to arrest, breaking tether via distance/bush/Cryo Freezer. |
| **Phase 5: Sector-4 Prison, 10s Jailbreak, Economy & Perks** | New [`src/ui/prisonOverlay.js`](file:///home/antigravity/neo-kyoto-horizon/src/ui/prisonOverlay.js) & [`src/core/economy.js`](file:///home/antigravity/neo-kyoto-horizon/src/core/economy.js) (in-jail **Tune Bay, Live Chase Spectator, Solo Buff Tasks, Team Assist Tasks**, **10s Prison Gate Liberation Ring**, **Pit Service Bays**, **balanced Coin Generator `/s` + `localStorage`**, **Pick-1-of-3 Mid-Round Perk Cards**). Upgrade [`src/audio/engineAudio.js`](file:///home/antigravity/neo-kyoto-horizon/src/audio/engineAudio.js) with siren, EMP whine/shock, freeze crack, alarm, & stealth ambience. | Get arrested → play jail tasks & spectate → watch/trigger 10s gate breakout with buffs & ghosting → verify Coin/s balance, anti-camp rule, & Perk card effects. |
| **Phase 6: Smart Vision-Cone AI, Mobile Polish & Live Ship** | New [`src/vehicles/pursuitAI.js`](file:///home/antigravity/neo-kyoto-horizon/src/vehicles/pursuitAI.js) (whisker obstacle avoidance, LKP search, rescue runs, stealth dives, balanced reaction delays). Full **60 FPS mobile profiling**, minimap upgrade (showing **Bushes, Prison Alarm, Pit Bays, LKP ghost**), crisp diegetic HUD pass, rebuild & deploy live to GitHub Pages. | Full 6-minute end-to-end playtest as both Police and Runner on mobile viewport (`0` console errors, responsive multi-touch, verified live HTTPS deploy). |

---

## 12. Decisions to Confirm Before Starting Phase 1

1. **Default Mobile Steering Control**: Start with the **Analog Steering Wheel** (with a one-tap switch to **Drag Slider** or **Left/Right Pressure Buttons** in the corner/pause menu)? *(Recommended: Analog Wheel default!)*
2. **Default Starting Role in `LOCKDOWN` Mode**: Start players choosing **`RUNNER` vs. `POLICE` vs. `RANDOM`** cleanly on the Garage/Mode screen, with **`LOCKDOWN` (Pursuit)** as the featured hero card?
3. **Map Scale vs. Mobile Speed**: Target a **`~1.8 km × 1.8 km` basin (~6.8 km grand circuit)** with ~45 stealth bush clusters & 100m spatial chunking — big enough for genuine chases, hide-and-seek, & reverse J-turns while keeping total load fast on phones?
4. **Match Duration**: **`6:00` minute Lockdown rounds** (fast, punchy, enough time for 2–3 dramatic arrests & 10s Prison escapes, or early finish if Police locks everyone simultaneously)?

Once you click **Proceed** or tweak any of those 4 defaults, I will jump straight into **Phase 1 (Real Gas/Brake/Reverse + Analog Steering + Earned Nitro)** and **Phase 2 (Upgraded Volumetric Sky & Big Free-Roam Basin)**!
