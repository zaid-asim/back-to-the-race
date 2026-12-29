# Back To The Race — Asphalt 9–Grade Master Production Plan

> **Goal:** Rebuild **Back To The Race** end-to-end into a razor-sharp, photorealistic, high-adrenaline **Asphalt 9: Legends–caliber** browser racing game using **100% custom Blender 4.0 `.glb` models, procedural high-res PBR texture maps, custom GLSL shaders, real scene reflections, and zero placeholders/shortcuts** — closely faithfully mirroring every visual, structural, physics, and UI system visible in the 4 reference screenshots.

---

## 1. Deep Teardown of the 4 Reference Screenshots

Every single design decision below maps directly back to what the screenshots actually show:

| Screenshot | Setting & Mood | Key Visual Elements Observed | Exact Mechanics & HUD Elements Observed |
| :--- | :--- | :--- | :--- |
| **`image.png`** *(Harbor / Night City)* | Damp reflective urban avenue beneath distant misty towers | Coarse granular asphalt with crisp **double red-orange center stripes**, zebra crosswalk, glowing **emerald/cyan chevron turn-guide boards** (`>>>`, `<<<`), concrete sidewalks, metallic railings with vertical light posts, layered distant skyscrapers fading in dense haze, under-car blue nitro exhaust glow | Top-left `||` pause icon, `POS. 3/5`, `DIST. 74%`, `TOUCHDRIVE OFF` toggle, vertical translucent spline minimap with magenta player chevron & yellow rival dots; top-right `KM/H 241` over vivid crimson-pink timer pill `01:15.899` |
| **`image_2.png`** *(Quarry / Mountain Tunnel)* | Harsh sunlit golden canyon with dust haze & intense solar flare | **Twin massive tunnel ventilation fans** built into concrete arch with yellow/black hazard stripes, **steel railway tracks** embedded in dusty gravel, **destructible roadside cones/sandbags/barrels**, concrete Jersey barriers stamped with sponsor branding, steel billboard truss towers, **blinding sunlit bloom/lens flare** | **Trapezoidal yellow-gold Nitro bar** top-center; **TouchDrive route-choice circles** (blue straight arrow vs. nitro bottle icon); **stacked live objective tracker** (`AIR TIME: 0.00/4 s`, `DRIFT 202 meters`, `DESTROY OBSTACLES`); **glowing red-hot brake rotors** inside rims; rear dirt/dust plume |
| **`image_3.png`** *(Sunlit Coastal Town)* | Crisp bright daytime coastal avenue with cool shade & warm sunlight | Multi-story detailed European buildings (bay windows, framed sills, **red-and-white striped café awnings**, corrugated garage shutters, construction barricades), **massive billowing white-blue drift tire smoke**, **radial speed/motion blur**, rival car passing with **glowing orange brake discs**, mid-air water/debris burst ahead | Low **dynamic offset drift camera**, **lower-left translucent circular Brake/Drift icon button** and **lower-right translucent circular Nitro Bottle button** (clickable/touchable + keyboard synced), `POS. 7/8`, `DIST. 12%`, `0:08:56`, `168 KM/H` |
| **`image_4.png`** *(Alpine Mountain Pass)* | Dramatic sunlit high-altitude granite & snow canyon | Towering jagged **layered rock cliffs with snow ledges** framing a bright sunlit valley fading into atmospheric aerial perspective, **rough cracked frosty asphalt**, **weathered dry-stone masonry retaining walls** on the left, **mid-air car tilt + bumper mud/snow splatter** off a cliffside ramp, glowing brake discs | `POS. 5/6`, `DIST. 7%`, **forking split-route minimap** clearly visible on the left, live stunt objectives (`NITRO SHOCKWAVE 1/2`, `DRIFT 18 meters`), dynamic 3D tilt/suspension & rim-lit cliff shadows |

> **Theme Alignment Note:** Per your earlier direction ("ultra realism... crisp look, not neon and always purple... no Japanese"), our **primary hero track & visual identity** fuse **Screenshots 2, 3, and 4** into one continuous, **breathtaking sunlit coastal-alpine-to-tunnel-to-harbor-town circuit** (plus **2 selectable tracks / lighting atmospheres**: *Golden Canyon & Coast* and *Alpine Snow Pass*, with *Dusk Harbor* as an optional third time-of-day without purple/cyberpunk neon overload or Japanese signage).

---

## 2. Core Game Architecture ("Real Game End-to-End")

Instead of a single flat demo loop, **Back To The Race** will be structured like a genuine multi-screen arcade-sim racer:

```mermaid
flowchart LR
    A["Splash & Asset Preload (0-100%)"] --> B["Main Garage / Title Showroom"]
    B --> C["Play: Career / Quick Race"]
    B --> D["Garage: Car Select & Paint"]
    B --> E["Track & Time-of-Day Select"]
    C --> F["3-2-1 Cinematic Rolling Flyby"]
    F --> G["Active Race (TouchDrive ON / OFF)"]
    G --> H["Pause Overlay (Resume / Restart / Controls / Garage)"]
    G --> I["Finish Sequence + 3-Flag Rewards & Stats"]
    I --> C
    I --> B
```

### Complete Feature Set (Zero Shortcuts)
1. **3 Custom Blender-Crafted Playable Supercars** in the Garage (all sharing real PBR clearcoat/carbon/glass materials, swappable factory metallic paints, caliper colors, & rim styles, persisted in `localStorage`):
   - **Veloce GT-S** *(Balanced starter coupe — inspired by the metallic blue mid-engine coupe in `image_2` / `image_4`)*
   - **Apex Stradale V12** *(Aggressive wedge hypercar with twin-pylon GT wing & Y-LED signature lights — inspired by `image_3`)*
   - **Valkyrie RS-8** *(Wide-stance muscular grand tourer — inspired by `image.png`)*
2. **2 Full Distinct Track Environments** (both built with real elevation, split routes, tunnels, bridges, ramps, destructibles, and real foliage):
   - **Track 01 — Riviera Canyon & Tunnel** *(Sunlit Mediterranean town streets with red/white awnings → curved mountain road → **twin-fan concrete railway tunnel with split lane** → coastal suspension bridge → canyon cliff switchbacks)*
   - **Track 02 — High Alpine Pass** *(Cracked frosty asphalt → **stone masonry retaining walls** → snow-capped granite canyon → elevated valley viaduct with **flat & barrel ramps** → sunlit mountain village)*
3. **Full Asphalt 9 Gameplay Loop**:
   - **3-Stage + Shockwave Nitro System** (Single tap = Yellow *Standard Nitro*, double-tap inside moving sweet-spot = Blue *Perfect Nitro*, full bar double-tap = Vivid Magenta-Orange *Shockwave* blasting rivals away on contact + shockwave ring + radial zoom blur!)
   - **TouchDrive Toggle (`T` or click HUD badge)** — closely mirrors `TOUCHDRIVE ON / OFF` in all 4 screenshots!
     - **`ON`**: Car auto-steers cleanly along the racing spline while the player chooses **left/right split routes, ramp lines, or Nitro bottle pickups** via floating **world-anchored circular route icons** (exactly like `image_2.png`) and controls **Drift** + **Nitro**!
     - **`OFF`**: Full crisp manual steering (`A`/`D` or `←`/`→`), speed-sensitive curve assist, counter-steer drift control, full ramp alignment.
   - **Split-Route Architecture** — real diverging road branches at the **Tunnel** and **Town Bypass** that merge cleanly back onto the main loop, shown directly on the **vertical translucent spline minimap**.
   - **World-Space Collectible Nitro Bottles** — rotating glassy **Blue Bottles (+25%)** and **Gold Twin Bottles (+50%)** placed along high-risk outer curves, tunnel branches, and after ramps.
   - **Destructible Trackside Props** — orange traffic cones, striped construction barricades, sandbags, oil drums, wooden crates, and glass-panel sponsor signs that **shatter/launch physically with debris bursts** and grant **`+5%` Nitro + Obstacle Counter** (`DESTROY OBSTACLES`).
   - **Stunt & Ramp Physics**:
     - **Flat Launch Ramps** (high airtime + speed boost)
     - **Barrel Roll Curved Ramps** (smooth 360° roll animation with angular momentum & landing squash!)
     - **360° Spin** (double-tap Brake/Drift on ground or launch to spin violently, knocking down nearby rivals & filling Nitro!)
   - **Rival AI Pack (5 to 7 opponents, configurable `POS. X/6` or `X/8`)** with aggressive racing lines, corner braking, **glowing heated brake rotors**, rubber-banding, and physical **Knockdown** takedowns (slow-mo hit-stop pulse, spark shower, flying debris, `+40%` Nitro refill, popup **`KNOCKDOWN!`**).
   - **Live Race Objectives (3 Flags per event)** rendered exactly like `image_2.png` / `image_4.png` (e.g., `FINISH 1ST`, `AIR TIME 0.00 / 4 s`, `DRIFT 200 m`, `NITRO SHOCKWAVE 0/2`, `DESTROY 5 OBSTACLES`).
   - **Interactive Pause Screen** (`ESC` / `P` / click `||`), **Finish Podium Overlay** showing race time, top speed, drift meters, knockdowns, flags earned, and unlocked paint/best time persistence.

---

## 3. Custom Blender 4.0 Asset Pipeline (Zero Primitive Placeholders!)

Every single visible hero model, tree, prop, and building is sculpted in **`blender/generate_assets.py`** (or modular scripts under `blender/builders/`) using `bmesh`, subdivision/smooth shading with creased hard edges (`weighted normals / edge split`), proper UVs for PBR textures, and clean `.glb` export under `/public/models/`.

### 3.1 Modular Blender Builders (`blender/`)
Split the monolithic generator into focused Python builders so each asset gets real geometric craft:

1. **`blender/build_cars.py`** → `car_gt_coupe.glb`, `car_hyper_v12.glb`, `car_muscle_rs.glb`, `traffic_sedan.glb`, `traffic_suv.glb`
   - **Target detail**: ~12,000–18,000 triangles per player hero car (clean smooth reflections with zero faceting!).
   - **Sub-meshes named cleanly for per-part PBR binding**:
     - `BodyPaint` *(creased fenders, scalloped doors, real panel-gap bevel seams, hood scoop, sculpted rear haunches, recessed intake cavities, shark-fin roof antenna)*
     - `CarbonTrim` *(woven 2×2 diagonal carbon decklid, engine louvers, front splitter with aero endplates, side skirts, aggressive diffuser with 6 strakes, mirror stalks, twin-pylon GT wing)*
     - `WheelWellLiner` *(dark matte inner arch wells so you never see through the car!)*
     - `GlassCanopy` *(tinted reflective windshield, side glass, rear hatch revealing modeled **V12 engine intake runners, plenum & strut bars** underneath!)*
     - `InteriorCockpit` *(bucket seats, steering wheel, center console, dashboard binnacle visible through glass)*
     - `HeadlightLens` & `HeadlightDRL` *(recessed projector housings, Y-shaped / blade DRL optics)*
     - `TaillightHousing` & `TaillightLED` *(signature circular rings on GT Coupe, Y-arrow triple LEDs on Hyper V12, split blade bars on Muscle RS)*
     - `ExhaustTips` *(hollow beveled brushed-titanium/chrome tailpipes)*
     - `LicensePlate` *(crisp beveled plate frame reading **`BACK TO THE RACE`**)*
     - **High-detail Wheels** (separate named nodes `Wheel_FL/FR/RL/RR`): contoured Michelin-profile **sidewall tires** with bevels, **10-spoke / Y-spoke forged alloy rims**, **drilled ventilated brake rotor discs** (separate material `BrakeRotor` that dynamically heats from dark steel → **cherry red → glowing amber-orange** during hard braking/drifting!), **6-piston painted Brembo-style calipers** mounted fixed on the knuckle.

2. **`blender/build_trees.py`** → `tree_stone_pine.glb`, `tree_cypress.glb`, `tree_alpine_pine.glb`, `tree_olive.glb`, `bush_cluster.glb`
   - **CRITICAL FIX — Eliminates every single sphere/cone/icosahedron placeholder forever!**
   - **Trunk & Branching Architecture**:
     - Built using recursive branching splines (`bmesh` tapered tube extrusions with flare buttress roots at `y = -0.2` so trunks anchor flush even on sloped hills).
     - Primary trunks fork naturally into 4–7 curved crooked secondary limbs and tertiary twigs with subtle random twist.
     - UV-unwrapped cleanly for seamless **deeply furrowed bark albedo + normal + roughness maps**.
   - **Foliage Canopy Cards (Alpha-Cutout Botanical Sheets)**:
     - Instead of blobs/cones, attach **35–90 curved arched diamond/quad botanical cards** per tree clustered strictly at branch tips!
     - Each card maps to a **custom `512×512` procedural high-detail alpha-cutout branch texture** drawn programmatically via Python Pillow/NumPy (hundreds of individual pine needles, twigs, olive leaves, and overlapping backlit clusters — **zero circles or smudges**!), with **spherically-blended crown vertex normals** (classic AAA game foliage technique so trees catch soft sunlit gradients from one side and warm ambient bounce in shadow — *never* flat dark polygons!).
     - Export with **`alphaMode: MASK`** (`alphaTest: 0.42`, `DoubleSide`) + wind-sway vertex attribute so canopies sway gently in the breeze!
   - **Roadside Ground Clutter**: Instanced crossed alpha-cutout **tall coastal grass tufts**, **rosemary/lavender scrub**, and **rocky alpine heather**.

3. **`blender/build_architecture.py`** → `town_building_a.glb`, `town_building_b.glb`, `garage_block.glb`, `tunnel_portal.glb`, `roadside_gantry.glb`, `billboard_tower.glb`
   - **`town_building_a.glb` & `b.glb`** (closely matching `image_3.png`): 3–4 story European corner buildings with **recessed window frames & stone sills**, **striped red-and-white canvas café awnings**, **rolled corrugated steel garage shutters**, exterior balconies with iron railings, drainpipes, cornice mouldings, and pitched terracotta roofs.
   - **`tunnel_portal.glb`** (closely matching `image_2.png`): Massive brutalist reinforced concrete retaining portal featuring **two deeply recessed circular fan cowlings with sculpted 7-blade industrial ventilation turbines** (animated rotating blades in Three.js!), yellow/black diagonal hazard chevrons along the cheeks, concrete wing walls, overhead tunnel ceiling sodium lamps, and mounting brackets for signal poles.
   - **`roadside_gantry.glb` & `billboard_tower.glb`**: Open steel-truss lattice towers with realistic cross-bracing, concrete foundation blocks, maintenance catwalk, and crisp motorsport poster panels.

4. **`blender/build_props.py`** → `barrier_jersey.glb`, `barrier_hazard.glb`, `traffic_cone.glb`, `oil_drum.glb`, `sandbag_stack.glb`, `rail_signal.glb`, `ramp_flat.glb`, `ramp_barrel.glb`, `lamp_post.glb`, `stone_rock_a.glb`, `stone_rock_b.glb`
   - Beveled **concrete Jersey barriers** with forklift slots at bottom, bolt plates, and motorsport logo decal band (`BACK TO THE RACE`).
   - **Curved steel barrel-roll ramp** + **perforated steel flat jump ramp** with bold yellow/orange painted warning arrows and support struts.
   - **Destructible props**: weighted-base traffic cones with reflective collars, ribbed steel drums, canvas sandbags, striped A-frame road barricades.
   - **Sculpted angular fractured rock boulders** (displaced faceted rock strata with flat cleaved planes — not smooth spheres!).

---

## 4. Ultra-Realistic Procedural PBR Texture Suite (`src/core/textures.js` + `blender/generate_textures.py`)

Build a **build-time Python (`NumPy`/Canvas) + runtime Canvas** texture generator writing crisp **`1024×1024` seamless tileable PBR sets (`albedo`, `normal`, `roughness`, `AO` / `metalness`)** packed cleanly under `public/textures/` (zero external downloads, instant browser load with mipmaps + `anisotropy = 8`):

| Texture Set | Resolution | Channels & Minute Details |
| :--- | :--- | :--- |
| **`asphalt_dry`** *(Track 01)* | `1024×1024` | Multi-octave mineral aggregate stone speckle, macro tonal wear patches, tar-sealed hairline cracks, dual rubberized tire racing tracks (lower roughness), **crisp double red-orange center stripes** (`image.png`), zebra crosswalk overlay decal, painted dust edges |
| **`asphalt_alpine`** *(Track 02)* | `1024×1024` | Cracked weathered grey slate tarmac, frost/salt rim dusting near outer shoulders, granular chipped aggregate normal map, subtle wet meltwater sheen patches |
| **`dirt_gravel_rail`** *(Tunnel approach)* | `1024×1024` | Packed limestone dirt, embedded crushed pebbles, tire rut grooves, darkened oily center strip matching `image_2.png` |
| **`stone_masonry`** *(Retaining walls)* | `1024×1024` | Staggered hand-cut alpine ashlar limestone blocks, recessed dark mortar joints, moss/dust staining along base, strong tangent-space normal relief matching `image_4.png` |
| **`cliff_rock` & `snow_rock`** | `1024×1024` | Stratified geological rock bands, fractured vertical creases, crisp white sunlit snow dusting clinging to upward slopes |
| **`coastal_grass_scrub`** | `1024×1024` | Dry olive meadow blades blended with warm ochre dirt & gravel patches |
| **`carbon_weave_2x2`** | `512×512` | Authentic diagonal twill 2×2 carbon-fiber weave albedo + micro-normal + directional clearcoat roughness |
| **`bark_pine` / `bark_cypress`** | `512×512` | Vertically fissured reddish-brown pine plates & fibrous greyish cypress bark + deep normal ridges |
| **`foliage_stone_pine`**, **`foliage_alpine`**, **`foliage_cypress`**, **`foliage_grass`** | `512×512` RGBA | **True botanical alpha-cutout branch sprays** (individual radiating pine needle clusters on woody brown twigs, overlapping feathered cypress sprays, olive leaves, tall wild grass blades) + matching normal/roughness tint |
| **`stucco_wall`**, **`terracotta_tile`**, **`corrugated_steel`**, **`cafe_awning`**, **`concrete_weathered`** | `512×512` | Real architectural micro-detail (drip stains below window sills, curved terracotta barrel tiles, ribbed garage doors, crisp red/white striped fabric canvas, formwork tie-holes on tunnel concrete) |
| **`decal_road_chevron`**, **`decal_barrier_logo`**, **`decal_plate`**, **`decal_hazard`** | `512×256` | Crisp motorsport sponsor graphics (`BACK TO THE RACE`), diagonal yellow/black hazard stripes, reflective cyan/amber chevron arrow boards |
| **`water_normal`** | `512×512` | Seamless dual-scale ocean ripple normal map (scrolled at opposing vectors) |
| **`car_dirt_mask`** | `512×512` | Dynamic mud/snow/dust grit texture blended upward across rear bumper & side skirts (`image_4.png` detail!) |

> **Why pre-generate PNGs once via Python NumPy instead of giant runtime JS loops?**
> Startup load time drops from **~4 seconds to <400ms**, texture detail jumps massively (real fractal Brownian motion, Voronoi rock cracks, mathematically drawn pine needles), and we can inspect every generated PNG directly with `view_file` to verify it looks photorealistic *before* launching the game!

---

## 5. Advanced Rendering, Reflections, Lighting & VFX Pipeline

To hit **Asphalt 9 visual punch at smooth 60 FPS** in Three.js r188 WebGL2:

1. **Real Dynamic Environment Reflections (`PMREMGenerator` + Live `CubeCamera`)**:
   - Bake the **primary `scene.environment`** directly from the actual **Rayleigh sky dome + sunlit cumulus clouds + distant mountain ring + sun disc** (re-baked seamlessly on track/time switch).
   - Mount a **real-time `CubeCamera` (`128×128`, `HalfFloatType`, staggered 1 face per frame)** directly above the player car so **cliffs, tunnel walls, glowing overhead lamps, trees, awnings, and rival cars visibly streak across the clearcoat hood, roof, and canopy glass**!
2. **Custom GLSL Terrain Biome Splatting (`onBeforeCompile`)**:
   - Seamless elevation + slope-normal blending on terrain vertices:
     - **Low near sea (`y < 1.5`)** → warm wet sand & pebbles
     - **Gentle slopes (`normal.y > 0.78`)** → dry olive meadow / alpine scrub
     - **Steep slopes (`normal.y < 0.78`)** → striated limestone / granite cliff rock
     - **High peaks (`y > 42` on Alpine track)** → sunlit crisp snow clinging to upward faces
   - Zero flat uniform grass hills!
3. **Custom GLSL Coastal Ocean Water Shader**:
   - Dual-scrolling animated normal ripples, sharp **glittering sun specular path**, **Fresnel sky reflection**, depth-based turquoise-to-deep-cobalt absorption, and subtle animated **white shoreline foam** where terrain dips beneath sea level.
4. **Crisp Selective Post-Processing (`EffectComposer` with `HalfFloatType` + MSAA)**:
   - **UnrealBloomPass** configured strictly for **photorealistic HDR punch** (`threshold: 0.94`, `strength: 0.20–0.28`, `radius: 0.35`) — only solar glints off clearcoat paint, **heated orange brake rotors**, headlights, tunnel lamps, and Shockwave/Nitro plasma bloom! Zero muddy neon haze.
   - **Custom Speed-FX Final Shader Pass**:
     - Subtle cinematic **vignette** + crisp **ACES-balanced color grading** (warm highlights, cool deep shadows matching `image_2`–`image_4`!).
     - Dynamic **radial directional speed blur + micro chromatic aberration** ramping up smoothly above `220 km/h` and punching hard during **Perfect Nitro / Shockwave**!
     - **Dynamic Eye-Adaptation Exposure**: briefly dims slightly entering the dark tunnel, pops brighter exiting into blinding sunlit canyon (`image_2` feel!).
5. **High-Impact Asphalt 9 VFX Suite (`src/effects/`)**:
   - **Billowing Volumetric Drift Tire Smoke** (`image_3.png` signature look!): layered soft rotating smoke puffs with sunlight tinting, dense behind rear wheels during hard slides & gravel roostertails on dirt segments.
   - **Persistent Asphalt Skid Marks**: dynamic ribbon buffer stamping dark dual rubber tracks onto tarmac & disturbed tracks on gravel/snow as you drift.
   - **Glowing Heated Brake Rotors**: rotor emissive color interpolates dynamically with braking/drifting intensity (`off → dull cherry → bright orange #ff6a00`) inside both **player & AI rival wheels**!
   - **Dynamic Body Dirt / Snow Accumulation**: rear bumper and lower sills gradually collect dust/snow grit in off-road/alpine sectors and slowly shed it in clean asphalt bursts.
   - **Nitro Flame & Shockwave FX**: layered **under-car asphalt glow bar** (`image.png`), flickering plasma cones per exhaust tip, expanding **shockwave compression ring**, floating **debris/spark bursts** on barrier scrapes & knockdowns, and **water splash spray** when smashing coastal puddles/obstacles.
   - **Solar Lens Flare & Anamorphic Glint**: billboarded warm hexagonal flare + subtle streak aligned to real sun direction when glancing out of the tunnel or over canyon peaks (`image_2.png`!).
   - **Dynamic Directional Shadows**: tight `2048×2048` PCFSoft frustum tracking player car + **baked crisp grounded contact AO shadow** underneath every car & traffic vehicle (lifting/softening realistically during jumps!).

---

## 6. Track Engineering & Minute World Details (`src/world/`)

### Track 01: Riviera Canyon & Tunnel *(Merges `image_2` + `image_3`)*
- **Elevation curve**: Starts downhill through a sunlit **Riviera Town Quarter** (`0%–22%`: framed bay-window buildings, red/white café awnings, corrugated shutters, roadside café tables, palm/olive trees, crosswalks, curved sweeping corner) → climbs past stone villas and **branching split route** (`22%–42%`: **left rail-track industrial shortcut through the twin-fan tunnel** with rotating blades & warm ceiling lights; **right sunlit cliffside overlook** with jump ramp & gold nitro bottle) → blasts across a **white cable-stayed coastal bridge** over sparkling sea (`42%–64%`: sailboats below, crisp sea glint, chevron apex boards) → dives through **gravel canyon switchbacks** lined with destructible cones/sandbags & truss billboards (`64%–82%`) → sweeping banked final straight with double red-orange center stripes back under the **BACK TO THE RACE** start gantry (`82%–100%`)!

### Track 02: High Alpine Pass *(Matches `image_4`)*
- **Elevation curve**: Cracked frosty tarmac climbing a dramatic sunlit gorge framed by **snow-dusted jagged granite walls** & **dry-stone masonry retaining walls** → sweeping blind hairpin overlooking a distant bright valley with silhouette castle towers → **elevated stone arch viaduct** with dual **flat + barrel-roll ramps** launching cars across gaps → rapid downhill drift S-bends with frost spray & alpine pine forests back to the finish gantry.

### Track Readability (Crucial Asphalt 9 Secret!)
- **Dynamic Chevron Turn Signboards**: curved roadside light-up `>>>` / `<<<` guides on every medium/sharp turn (vivid teal/amber arrow pulse inspired by `image.png`!).
- **Split-Route Overhead Signboards** + **TouchDrive world-projected route selector badges** (`image_2.png`).
- **3D Extruded Red/White Apex Rumble Curbs** + **concrete Jersey barriers** with stamped `BACK TO THE RACE` decals.
- **No floating or sunken props**: every single tree, villa, barrier, lamp, rock, sign, and barrel queries `getExactSurfaceHeight(x, z)` and aligns its footing flush with terrain slope.

---

## 7. Authentic Physics, Super Controls & Camera Feel (`src/physics/`)

Tuned to feel **effortless, razor-sharp, weighty, and exhilarating** — like real Asphalt 9 rather than slippery ice or stiff rails:

- **Fixed-timestep physics (`120 Hz` sub-stepped accumulator)** so steering, drifts, and jumps feel identically crisp at 30, 60, or 144 FPS.
- **Manual Mode (`TOUCHDRIVE OFF`)**:
  - Instant micro-correction steering with gentle self-centering and smooth speed-curve damping.
  - **Tap Brake/Space entering a corner** → car kicks cleanly into a controllable **wide Asphalt drift** (yaw pivots around nose, counter-steer modulates drift angle naturally, automatically refills Nitro meter in real time!).
  - **Automatic Downforce & Suspension Springs**: visible dive under braking, squat on Nitro launch, body roll on lateral G-force, crisp landing compression squash + chassis spark scrape!
- **TouchDrive Mode (`TOUCHDRIVE ON`)**:
  - Smooth spline-following auto-steering + automatic corner-line blending so beginners can drive one-handed while mastering **route selection** (`←`/`→` or clicking the floating route circle icons for Left Branch / Straight Tunnel / Ramp / Gold Nitro Bottle!), **Drift (`Space`)**, **360° Spin (double-tap `Space`)**, and **Nitro/Shockwave (`Shift`)**.
- **Surface-Aware Grip**: Tarmac (`1.0`), Wet Patch (`0.84`), Gravel/Rail Dirt (`0.78`, spawns dense tan dust plume), Frosty Alpine Shoulder (`0.74`, spawns cool snow spray).
- **Dynamic Chase Camera (`src/effects/cameraRig.js`)**:
  - **Low offset drift swing**: lags laterally on the *outside* of the slide showing the sculpted side profile, wheel smoke, and glowing brake rotors (`image_3.png` angle!).
  - **Airtime dynamic pan**: drops slightly below the car while climbing off a ramp, widens FOV, and tracks barrel-roll rotation smoothly.
  - **Nitro FOV punch & subtle micro-vibration**: pulls back slightly on charge, slams forward with widened FOV on Shockwave activation!
  - **Hit-stop / Impact Shake**: brief 40ms micro-jolt + camera recoil on Knockdowns & heavy wall hits.
  - **4 Camera Views (`C`)**: Dynamic Asphalt Chase (default), Close Bumper-Low Action, Hood/Cockpit View, Orbit Photo Mode.

---

## 8. Pixel-Crisp Asphalt 9–Inspired UI & UX (`index.html`, `src/style.css`, `src/ui/`)

Matching the exact clean slanted typography, crisp spacing, readability, and signature color coding of all 4 screenshots (zero muddy neon clutter):

- **Font stack**: `Barlow Condensed` (extra-bold italic condensed numerals & headers) + `Inter` (crisp UI labels).
- **Top-Left Cluster**:
  - Solid crisp white-framed square **Pause button (`||`)**
  - Stacked **`POS. 3/6`** (hot crimson-red rank numeral) & **`DIST. 74%`**
  - Clean bordered toggle strip: **`TOUCHDRIVE`** (sky blue) + **`ON`** (lime-green) / **`OFF`** (crimson-red) — clickable or `T` key!
  - **Vertical Semi-Transparent Curved Spline Minimap** (matching all 4 screenshots!): shows upcoming curves & **actual forking split routes** in translucent white, **hot-pink/magenta circular arrow marker** for player, **yellow dots** for rivals, **cyan dots** for nearby Nitro bottles.
- **Top-Center Cluster**:
  - **Iconic Trapezoidal Tapered Nitro Bar**:
    - Yellow-gold fill during normal charge/burn
    - Cyan-blue pulsing glow on **Perfect Nitro** (with moving bright vertical sweet-spot bracket!)
    - Fiery magenta-orange full-width burst on **Shockwave**!
  - **Dynamic Floating Event Popups** directly beneath (`PERFECT NITRO!`, `SHOCKWAVE!`, `KNOCKDOWN!`, `BARREL ROLL ×2`, `360°`, `NEAR MISS`, `AIRTIME 2.4s`).
  - **Floating TouchDrive Choice Icons** rendered cleanly in screen space above approaching forks/ramps/bottles when TouchDrive is ON.
- **Top-Right Cluster**:
  - Micro `KM/H` label + **massive crisp italic white speed digits (`241`)**
  - Directly underneath: **solid crimson-magenta rounded-skew stopwatch pill (`01:15.899`)**
  - Stacked **Live Race Objectives List** with crisp vertical red bars (matching `image_2.png` / `image_4.png`): e.g. `AIR TIME: 0.00/4 s`, `DRIFT 202 meters`, `DESTROY OBSTACLES` — turning green with checkmark instantaneously on completion!
- **Lower Edge Controls (Subtle & Functional)**:
  - Lower-left **translucent circular Brake/Drift disc button** (`image_3.png`) — clickable/holdable + visually highlights when pressing `Space`/`S`.
  - Lower-right **translucent circular Nitro Bottle button** (`image_3.png`) — clickable/double-tap + visually pulses gold/cyan when ready!
- **Garage / Title Showroom Screen**:
  - Live sunlit rotating hero turntable / coastal overlook showing the sculpted car with **real sky reflections across clearcoat paint, spinning brake rotors, and warm sun glint**.
  - Crisp clean slanted menus: **RACE**, **TRACK** (Riviera Canyon / Alpine Pass), **TIME** (Golden Coast / High Noon / Overcast Mist / Dusk Harbor), **GARAGE** (3 cars + 6 factory paints + rim finishes + live stat bars: Top Speed, Accel, Handling, Nitro).
- **Zero-Sentence HUD Hygiene**: Every button, objective, and readout is crisp, icon-paired, instant to read at `300+ km/h`, and never overlaps the car silhouette.

---

## 9. Multi-Layered Procedural Web Audio (`src/audio/engineAudio.js`)

Upgrade sound from a simple synth buzz to a rich, responsive motorsport soundscape:
- **Multi-oscillator harmonic V10/V12 engine stack** with **gear-shift rpm drops + subtle exhaust crackle/pop** on upshifts and off-throttle lift!
- **Twin-turbo spool whistle** pitching up with speed.
- **Surface-switched tire audio**: crisp asphalt screech vs. sandy gravel crunch on dirt rail sections.
- **Layered Nitro roar**: deep jet afterburner whoosh + distinct high-tech pitch rise for **Perfect Nitro** & bass slam for **Shockwave**.
- **Foley SFX**: wooden/plastic cone smash clatter, metallic guardrail scrape, glass burst, deep sub-bass Knockdown crunch, pickup chime (ascending pitches for combos!), crisp 3-2-1 race countdown tones, finish fanfare, and subtle wind rush scaling with speed & airtime.

---

## 10. Performance & Optimization Budget (Locked 60 FPS)

| Resource | Hard Budget | Optimization Technique |
| :--- | :--- | :--- |
| **Draw calls** | **≤ 95–120 total** | `InstancedMesh` for every tree type (1 trunk + 1 foliage draw call per species), rocks, barriers, grass tufts, lamps, chevrons, destructibles |
| **Triangles on screen** | **≤ 350k–480k** | Frustum culling + simple distance LOD fade on small clutter (grass tufts, pebbles) + single-mesh batched static road/curb/wall segments |
| **VRAM / Textures** | **≤ 64 MB** | Pre-baked compressed PNG mipmapped textures (`1024px` hero road/terrain, `512px` buildings/foliage/props), shared PBR materials |
| **Reflections** | **Cheap & crisp** | Static baked sky/mountain `PMREM` + low-res `128px` `CubeCamera` updating **1 cube face per frame** (every 6 frames full refresh — silky 60 FPS!) |
| **Shadows** | **Single crisp pass** | `2048×2048` frustum clamped to `120m` radius around car; disable `castShadow` on grass, decals, & distant outer mountains |
| **Quality Selector** | **`HIGH` / `BALANCED`** | Available in Pause & Garage (toggles DPR cap, CubeCamera rate, bloom pass, and particle density so both strong GPUs and integrated graphics run smoothly) |

---

## 11. Strict Verification & Execution Phases

We will execute in **6 sequential, visually verified milestones** — inspecting **live browser screenshots + close-up texture PNG previews** after *every* milestone before moving forward:

| Phase | Deliverable | Concrete Visual Verification Gate |
| :--- | :--- | :--- |
| **Phase 1: Textures & Botanical Assets** | `blender/generate_textures.py` (all `1024px`/`512px` PBR maps + **alpha-cutout pine/cypress/olive/grass sprays**) + `blender/build_trees.py` | Inspect generated foliage PNGs & rendered Blender/browser tree close-up to confirm **real branching bark + feathery backlit needle canopies (zero blobs/cones!)** |
| **Phase 2: Hero Cars & Props** | `blender/build_cars.py` (3 playable supercars + 2 traffic vehicles w/ modeled interiors, engines, Y-spokes, rotors, calipers) + `build_architecture.py` (town buildings, awnings, **twin-fan tunnel**) + `build_props.py` (barriers, ramps, destructibles) | Close-up showroom screenshot inspecting car paint reflections, carbon weave, recessed wheel wells, brake rotors, and sharp panel creases |
| **Phase 3: Track, Split Routes & Terrain** | `src/world/trackData.js` + `roadNetwork.js` (elevation, banked bends, **split tunnel rail branch**, 3D curbs, chevrons, jump/barrel ramps) + `biomeTerrain.js` (slope/elevation shader splatting + coastal sea GLSL shader) | Drive full lap inspecting seamless elevation, zero floating props, stone retaining walls, twin-fan tunnel entrance, and sea shoreline foam |
| **Phase 4: Reflections, VFX & Physics** | Dynamic `CubeCamera`, selective HDR bloom + speed blur pass, **heated brake rotors**, **billowing drift smoke**, skid marks, **3-stage/Shockwave Nitro**, **TouchDrive ON/OFF**, destructibles, Knockdowns, Barrel Rolls & 360° spins | Capture live action screenshots mid-drift (smoke + glowing orange discs), inside tunnel exit (sun flare + exposure shift), and mid-air off a ramp |
| **Phase 5: Complete UI, Garage & Audio** | Full Garage showroom, Car/Paint/Track selector, exact screenshot-matched **Asphalt 9 HUD** (minimap w/ forks, TouchDrive badges, objective stack, speed/pink timer pill, circular touch/click buttons), Pause & Finish podium, upgraded V12 audio | Verify every button, route selector, objective counter, pause/resume, garage car swap, paint change, and zero console errors |
| **Phase 6: Final Polish & FPS Tuning** | Profile FPS/draw calls, tune handling responsiveness, camera damping, shadow bias, brightness/contrast across both tracks & time presets, finalize build (`npm run build`) | Final screenshot audit side-by-side against all 4 reference images confirming AAA crispness |

---

## 12. Proposed Decisions to Confirm Before Starting

1. **Default Hero Car on First Launch**: Start in the Garage/Title with the **Apex Stradale V12** (aggressive red/blue wedge hypercar with wing from `image_3.png`) or **Veloce GT-S** (metallic cobalt blue coupe from `image_2.png` / `image_4.png`)? *(Default recommendation: **Veloce GT-S** in metallic cobalt blue with carbon decklid as starter, with **Apex Stradale V12** and **Valkyrie RS-8** selectable right away in the Garage!)*
2. **Primary Showcase Track**: Start players on **Track 01: Riviera Canyon & Tunnel** (sunlit town with awnings + twin-fan railway tunnel + coastal bridge, blending `image_2` + `image_3`), with **Track 02: High Alpine Pass** (`image_4` snow canyon) unlocked and selectable right from the main menu.
3. **TouchDrive Default**: Default to **`TOUCHDRIVE OFF`** (full crisp manual keyboard driving) with a single click or **`T`** key switching live to **`TOUCHDRIVE ON`** (just like the reference HUD)?
4. **Dusk Harbor Bonus Preset**: Keep all 4 time/lighting presets daylight/real-world (`GOLDEN COAST`, `HIGH NOON`, `ALPINE OVERCAST`, `DUSK HARBOR` — inspired by `image.png`'s damp harbor street **without** purple/cyberpunk neon overload)?

Once you approve (or adjust any of those 4 defaults), I will begin **Phase 1** immediately — generating the high-res PBR & alpha-cutout botanical textures first and inspecting them directly before building the Blender trees and hero supercars.
