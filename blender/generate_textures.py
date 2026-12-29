"""
Back To The Race — Mathematically Exact Seamless PBR & Botanical Alpha-Cutout Texture Generator
Runs with /usr/bin/python3 (NumPy + Pillow). Outputs crisp PNG sets into public/textures/:
  - asphalt_dry_{albedo,normal,rough}.png       (1024x1024, coarse tarmac + double red-orange stripes!)
  - asphalt_alpine_{albedo,normal,rough}.png    (1024x1024, cracked frosty slate mountain road)
  - dirt_gravel_{albedo,normal,rough}.png       (512x512, packed quarry dirt + pebbles + ruts)
  - stone_masonry_{albedo,normal,rough}.png     (512x512, hand-cut staggered ashlar retaining wall)
  - cliff_rock_{albedo,normal,rough}.png        (512x512, stratified granite/limestone rock)
  - grass_scrub_{albedo,normal,rough}.png       (512x512, sunlit dry olive meadow + soil patches)
  - snow_ground_{albedo,normal,rough}.png       (512x512, crisp wind-sculpted alpine snow)
  - carbon_weave_{albedo,normal,rough}.png      (512x512, authentic 2x2 diagonal twill carbon fiber)
  - brake_rotor_{albedo,normal,rough}.png       (512x512, cross-drilled brushed ceramic brake disc)
  - bark_pine_{albedo,normal,rough}.png         (512x512, deeply furrowed pine bark plates)
  - concrete_tunnel_{albedo,normal,rough}.png   (512x512, brutalist formwork concrete + grime stains)
  - stucco_wall_{albedo,normal}.png             (512x512, warm Mediterranean lime plaster)
  - terracotta_roof_{albedo,normal}.png         (512x512, curved overlapping barrel tiles)
  - corrugated_steel_{albedo,normal}.png        (512x512, ribbed garage roll-up shutter)
  - cafe_awning.png                             (512x512, woven red/white striped canvas)
  - foliage_stone_pine.png                      (512x512 RGBA, real radiating pine needle twigs!)
  - foliage_cypress.png                         (512x512 RGBA, feathered cypress vertical sprays!)
  - foliage_alpine_pine.png                     (512x512 RGBA, snowy conifer branchlets!)
  - foliage_olive.png                           (512x512 RGBA, sunlit Mediterranean olive branch!)
  - foliage_grass_tuft.png                      (256x256 RGBA, tall wild roadside grass blades!)
  - decal_barrier_logo.png                      (1024x256, crisp "BACK TO THE RACE" concrete barrier decal)
  - decal_gantry_banner.png                     (1024x192, crisp motorsport start gantry banner)
  - decal_plate.png                             (512x128, crisp European license plate)
  - decal_hazard.png                            (512x256, tunnel yellow/black weathered hazard stripes)
  - decal_chevron.png                           (512x256, bright curved turn-guide chevron board)
  - water_normal.png                            (512x512, dual-scale seamless ocean ripple normal)
  - smoke_puff.png                              (256x256 RGBA, layered turbulent volumetric drift smoke)
  - tire_sidewall.png                           (512x512, crisp radial tire tread/sidewall texture)
"""

import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "textures"))
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Periodic Seamless Math Noise Helpers
# ---------------------------------------------------------------------------
def tileable_noise(res, freq, rng):
    """Generates perfectly seamless periodic value noise [0,1] using bilinear + cosine interpolation."""
    grid = rng.random((freq, freq)).astype(np.float32)
    coords = np.linspace(0, freq, res, endpoint=False, dtype=np.float32)
    xi = np.floor(coords).astype(np.int32)
    xf = coords - xi
    # Smooth quintic fade
    u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    x0 = xi % freq
    x1 = (xi + 1) % freq

    g00 = grid[np.ix_(x0, x0)]
    g10 = grid[np.ix_(x0, x1)]
    g01 = grid[np.ix_(x1, x0)]
    g11 = grid[np.ix_(x1, x1)]

    row0 = g00 + (g10 - g00) * u[None, :]
    row1 = g01 + (g11 - g01) * u[None, :]
    return row0 + (row1 - row0) * u[:, None]


def tileable_fbm(res, base_freq=4, octaves=5, gain=0.5, lacunarity=2, seed=42):
    rng = np.random.default_rng(seed)
    acc = np.zeros((res, res), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    freq = base_freq
    for _ in range(octaves):
        f = min(freq, res // 2)
        acc += tileable_noise(res, f, rng) * amp
        norm += amp
        amp *= gain
        freq *= lacunarity
    return np.clip(acc / norm, 0.0, 1.0)


def tileable_worley(res, cells=8, seed=101):
    """Returns (f1, f2-f1) seamless Worley cellular distance fields for stones/cracks."""
    rng = np.random.default_rng(seed)
    pts = rng.random((cells, cells, 2)).astype(np.float32)
    y, x = np.mgrid[0:res, 0:res].astype(np.float32) / res * cells
    ci = np.floor(x).astype(np.int32)
    cj = np.floor(y).astype(np.int32)

    f1 = np.full((res, res), 99.0, dtype=np.float32)
    f2 = np.full((res, res), 99.0, dtype=np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ni = (ci + dx) % cells
            nj = (cj + dy) % cells
            px = ci + dx + pts[nj, ni, 0]
            py = cj + dy + pts[nj, ni, 1]
            d = np.sqrt((x - px) ** 2 + (y - py) ** 2)
            mask1 = d < f1
            f2 = np.where(mask1, f1, np.minimum(f2, d))
            f1 = np.where(mask1, d, f1)
    return np.clip(f1, 0, 1.5), np.clip(f2 - f1, 0, 1.5)


def height_to_normal(height, strength=3.0):
    """Converts tileable [0,1] height field to tangent-space RGB normal map [0,255]."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_len * 0.5 + 0.5, ny * inv_len * 0.5 + 0.5, nz * inv_len * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255, 0, 255).astype(np.uint8)


def save_rgb(arr, name):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").save(os.path.join(OUT_DIR, name), optimize=True)


def save_gray(arr01, name):
    Image.fromarray(np.clip(arr01 * 255, 0, 255).astype(np.uint8), mode="L").save(os.path.join(OUT_DIR, name), optimize=True)


def save_rgba(img, name):
    img.save(os.path.join(OUT_DIR, name), optimize=True)


def load_font(size, bold=True):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


# ---------------------------------------------------------------------------
# 1. COARSE HIGH-RES ASPHALT (Dry Sunlit + Double Red-Orange Stripes) & ALPINE
# ---------------------------------------------------------------------------
def gen_asphalt(name, alpine=False):
    R = 1024
    macro = tileable_fbm(R, base_freq=4, octaves=5, seed=11 if not alpine else 29)
    mid = tileable_fbm(R, base_freq=32, octaves=4, seed=17 if not alpine else 31)
    rng = np.random.default_rng(77 if not alpine else 88)
    grit = rng.random((R, R)).astype(np.float32)

    # Fine asphalt aggregate grain (dense photographic tarmac mineral speckle)
    height = macro * 0.24 + mid * 0.34 + grit * 0.42

    # Subtle sparse organic tar-sealed hairline cracks (NO cobblestone Voronoi grid!)
    warp_noise = tileable_fbm(R, base_freq=8, octaves=4, seed=43 if not alpine else 67)
    crack_band = np.exp(-((np.abs(warp_noise - 0.50)) / 0.0038) ** 2)
    sparse_mask = np.clip((macro - 0.56) * 4.0, 0.0, 1.0)
    crack_mask = crack_band * sparse_mask * 0.55
    height = height - crack_mask * 0.22

    # Base slate colour
    if not alpine:
        base_r = 56 + macro * 26 + mid * 18 + (grit - 0.5) * 30
        base_g = 56 + macro * 24 + mid * 18 + (grit - 0.5) * 30
        base_b = 58 + macro * 22 + mid * 17 + (grit - 0.5) * 28
        rough = 0.72 + (1.0 - macro) * 0.14 + (grit - 0.5) * 0.16
    else:
        base_r = 76 + macro * 30 + mid * 20 + (grit - 0.5) * 32
        base_g = 82 + macro * 30 + mid * 20 + (grit - 0.5) * 32
        base_b = 92 + macro * 32 + mid * 20 + (grit - 0.5) * 32
        rough = 0.58 + (1.0 - macro) * 0.22 + (grit - 0.5) * 0.18

    # Subtle wheel-track rubber wear lanes (X axis across road width)
    u = np.linspace(0, 1, R, dtype=np.float32)[None, :]
    tire_tracks = (
        np.exp(-((u - 0.24) / 0.055) ** 2) +
        np.exp(-((u - 0.36) / 0.055) ** 2) +
        np.exp(-((u - 0.64) / 0.055) ** 2) +
        np.exp(-((u - 0.76) / 0.055) ** 2)
    )
    tire_tracks = np.clip(tire_tracks, 0, 1)
    dark = 1.0 - tire_tracks * 0.26
    base_r *= dark
    base_g *= dark
    base_b *= dark
    rough -= tire_tracks * 0.16

    # Tar crack darkening
    base_r = base_r * (1.0 - crack_mask * 0.65)
    base_g = base_g * (1.0 - crack_mask * 0.65)
    base_b = base_b * (1.0 - crack_mask * 0.65)
    rough = np.where(crack_mask > 0.3, 0.28, rough)

    # Shoulder dust (warm ochre on coastal, frost/snow on alpine!)
    edge_dust = np.clip((np.abs(u - 0.5) - 0.37) / 0.13, 0.0, 1.0) ** 1.6 * (0.45 + 0.55 * macro)
    if not alpine:
        base_r = base_r * (1 - edge_dust * 0.6) + 158 * edge_dust * 0.6
        base_g = base_g * (1 - edge_dust * 0.6) + 142 * edge_dust * 0.6
        base_b = base_b * (1 - edge_dust * 0.6) + 114 * edge_dust * 0.6
    else:
        base_r = base_r * (1 - edge_dust * 0.72) + 216 * edge_dust * 0.72
        base_g = base_g * (1 - edge_dust * 0.72) + 224 * edge_dust * 0.72
        base_b = base_b * (1 - edge_dust * 0.72) + 236 * edge_dust * 0.72
        rough = rough * (1 - edge_dust * 0.4) + 0.35 * edge_dust * 0.4

    albedo = np.stack([base_r, base_g, base_b], axis=-1)

    # Crisp painted road markings (weathered slightly with aggregate bleed!)
    paint_wear = np.clip(0.84 + 0.26 * (mid - 0.45), 0.6, 1.0)
    v = np.linspace(0, 1, R, dtype=np.float32)[:, None]

    def paint_strip(mask, color_rgb):
        a = (mask * paint_wear)[..., None]
        albedo[:] = albedo * (1 - a) + np.array(color_rgb, dtype=np.float32) * a

    # Crisp outer solid white edge lines
    outer = ((u > 0.048) & (u < 0.068)) | ((u > 0.932) & (u < 0.952))
    paint_strip(outer.astype(np.float32), (236, 236, 232))

    # Double red-orange motorsport center lines (signature Asphalt reference look!)
    if not alpine:
        dbl_red = ((u > 0.480) & (u < 0.493)) | ((u > 0.507) & (u < 0.520))
        paint_strip(dbl_red.astype(np.float32), (214, 72, 42))
    else:
        dbl_wht = ((u > 0.488) & (u < 0.512)) & ((np.floor(v * 6) % 2) == 0)
        paint_strip(dbl_wht.astype(np.float32), (236, 238, 240))

    # Dashed lane dividers
    dashes = (((u > 0.268) & (u < 0.280)) | ((u > 0.720) & (u < 0.732))) & ((np.floor(v * 8) % 2) == 0)
    paint_strip(dashes.astype(np.float32), (232, 230, 224))

    normal = height_to_normal(height, strength=4.2)
    save_rgb(albedo, f"{name}_albedo.png")
    save_rgb(normal, f"{name}_normal.png")
    save_gray(np.clip(rough, 0.18, 0.96), f"{name}_rough.png")


# ---------------------------------------------------------------------------
# 2. DIRT/GRAVEL, STONE MASONRY, CLIFF ROCK, GRASS, SNOW
# ---------------------------------------------------------------------------
def gen_dirt_gravel():
    R = 512
    f = tileable_fbm(R, 6, 5, seed=21)
    rng = np.random.default_rng(22)
    peb = rng.random((R, R)).astype(np.float32)
    u = np.linspace(0, 1, R, dtype=np.float32)[None, :]
    ruts = np.exp(-((u - 0.30) / 0.08) ** 2) + np.exp(-((u - 0.70) / 0.08) ** 2)
    height = f * 0.55 + peb * 0.45 - ruts * 0.25
    r = 128 + f * 52 + (peb - 0.5) * 42 - ruts * 26
    g = 112 + f * 44 + (peb - 0.5) * 36 - ruts * 22
    b = 88 + f * 32 + (peb - 0.5) * 28 - ruts * 18
    save_rgb(np.stack([r, g, b], axis=-1), "dirt_gravel_albedo.png")
    save_rgb(height_to_normal(height, 5.0), "dirt_gravel_normal.png")
    save_gray(np.clip(0.84 + (0.5 - f) * 0.16, 0.65, 0.98), "dirt_gravel_rough.png")


def gen_stone_masonry():
    R = 512
    f = tileable_fbm(R, 8, 4, seed=55)
    y, x = np.mgrid[0:R, 0:R].astype(np.float32)
    rows = 8
    row_h = R / rows
    ri = np.floor(y / row_h).astype(np.int32)
    ry = (y % row_h) / row_h
    cols = 4
    col_w = R / cols
    shift = (ri % 2) * (col_w * 0.5)
    xx = (x + shift) % R
    ci = np.floor(xx / col_w).astype(np.int32)
    rx = (xx % col_w) / col_w

    # Irregular hand-cut mortar seams
    mortar = (
        (ry < 0.065) | (ry > 0.935) |
        (rx < 0.032) | (rx > 0.968)
    ).astype(np.float32)
    bevel = np.minimum(np.minimum(ry, 1 - ry) / 0.12, np.minimum(rx, 1 - rx) / 0.07)
    bevel = np.clip(bevel, 0, 1)

    rng = np.random.default_rng(56)
    block_tint = rng.uniform(0.82, 1.18, size=(rows, cols)).astype(np.float32)
    bt = block_tint[ri % rows, ci % cols]

    height = bevel * 0.72 + f * 0.28 - mortar * 0.65
    r = (138 + f * 38) * bt * (1 - mortar * 0.55)
    g = (136 + f * 36) * bt * (1 - mortar * 0.55)
    b = (130 + f * 34) * bt * (1 - mortar * 0.52)
    save_rgb(np.stack([r, g, b], axis=-1), "stone_masonry_albedo.png")
    save_rgb(height_to_normal(height, 6.2), "stone_masonry_normal.png")
    save_gray(np.clip(0.82 + (1 - bevel) * 0.15, 0.65, 0.98), "stone_masonry_rough.png")


def gen_cliff_rock():
    R = 512
    strata = tileable_fbm(R, 4, 5, seed=71)
    y = np.linspace(0, 1, R, dtype=np.float32)[:, None]
    bands = np.sin(y * math.pi * 16 + strata * 5.2) * 0.5 + 0.5
    _, crack = tileable_worley(R, cells=6, seed=72)
    height = strata * 0.52 + bands * 0.30 + np.clip(crack * 2.0, 0, 1) * 0.18
    r = 104 + strata * 56 + bands * 32
    g = 94 + strata * 48 + bands * 26
    b = 84 + strata * 40 + bands * 24
    save_rgb(np.stack([r, g, b], axis=-1), "cliff_rock_albedo.png")
    save_rgb(height_to_normal(height, 6.8), "cliff_rock_normal.png")
    save_gray(np.clip(0.85 + (1 - bands) * 0.12, 0.72, 0.98), "cliff_rock_rough.png")


def gen_grass_scrub():
    R = 512
    f = tileable_fbm(R, 6, 5, seed=81)
    fine = tileable_fbm(R, 32, 3, seed=82)
    dry = np.clip((f - 0.45) * 2.2, 0, 1)
    r = 68 + fine * 28 + dry * 72
    g = 88 + fine * 34 + dry * 42
    b = 46 + fine * 18 + dry * 28
    save_rgb(np.stack([r, g, b], axis=-1), "grass_scrub_albedo.png")
    save_rgb(height_to_normal(fine * 0.7 + f * 0.3, 3.6), "grass_scrub_normal.png")
    save_gray(np.clip(0.88 + fine * 0.1, 0.75, 0.98), "grass_scrub_rough.png")


def gen_snow():
    R = 512
    drift = tileable_fbm(R, 4, 4, seed=91)
    spark = np.random.default_rng(92).random((R, R)).astype(np.float32)
    height = drift * 0.85 + spark * 0.15
    r = 212 + drift * 34
    g = 220 + drift * 30
    b = 232 + drift * 22
    rough = 0.42 + (1 - drift) * 0.35 - (spark > 0.97) * 0.3
    save_rgb(np.stack([r, g, b], axis=-1), "snow_ground_albedo.png")
    save_rgb(height_to_normal(height, 2.5), "snow_ground_normal.png")
    save_gray(np.clip(rough, 0.12, 0.88), "snow_ground_rough.png")


# ---------------------------------------------------------------------------
# 3. AUTOMOTIVE PBR MAPS (2x2 CARBON WEAVE, DRILLED ROTOR, TIRE, BARK, ARCH)
# ---------------------------------------------------------------------------
def gen_carbon_weave():
    R = 512
    y, x = np.mgrid[0:R, 0:R].astype(np.float32)
    cell = 16
    tx = (x / cell)
    ty = (y / cell)
    ix = np.floor(tx).astype(np.int32)
    iy = np.floor(ty).astype(np.int32)
    fx = tx - ix
    fy = ty - iy
    warp = ((ix + iy) % 4) < 2
    strand_a = np.sin(fx * math.pi) ** 0.75
    strand_b = np.sin(fy * math.pi) ** 0.75
    height = np.where(warp, strand_a, strand_b)
    shade = np.where(warp, 26 + strand_a * 28, 16 + strand_b * 22)
    albedo = np.stack([shade, shade + 1, shade + 3], axis=-1)
    rough = np.where(warp, 0.22 + (1 - strand_a) * 0.14, 0.34 + (1 - strand_b) * 0.14)
    save_rgb(albedo, "carbon_weave_albedo.png")
    save_rgb(height_to_normal(height, 3.8), "carbon_weave_normal.png")
    save_gray(np.clip(rough, 0.16, 0.55), "carbon_weave_rough.png")


def gen_brake_rotor():
    R = 512
    y, x = np.mgrid[0:R, 0:R].astype(np.float32) - R * 0.5
    rad = np.sqrt(x * x + y * y) / (R * 0.5)
    ang = np.arctan2(y, x)
    # Brushed radial lathe rings
    brushed = 0.5 + 0.5 * np.sin(rad * 160.0) * 0.35 + 0.15 * np.sin(rad * 420.0)
    disc_mask = (rad > 0.42) & (rad < 0.96)
    base = np.where(disc_mask, 118 + brushed * 48, 42)
    height = np.where(disc_mask, 0.55 + brushed * 0.12, 0.35)

    # Cross-drilled ventilation holes along spiral arms
    holes = np.zeros_like(rad, dtype=np.float32)
    for k in range(18):
        a0 = (k / 18.0) * math.pi * 2
        for hr in (0.56, 0.69, 0.82):
            ha = a0 + (hr - 0.56) * 0.48
            hx = math.cos(ha) * hr
            hy = math.sin(ha) * hr
            d = np.sqrt((x / (R * 0.5) - hx) ** 2 + (y / (R * 0.5) - hy) ** 2)
            holes = np.maximum(holes, (d < 0.022).astype(np.float32))
    base = base * (1 - holes * 0.88)
    height = height - holes * 0.5
    save_rgb(np.stack([base, base, base + 4], axis=-1), "brake_rotor_albedo.png")
    save_rgb(height_to_normal(height, 4.5), "brake_rotor_normal.png")
    save_gray(np.where(disc_mask, 0.32 + holes * 0.5, 0.6), "brake_rotor_rough.png")


def gen_bark():
    R = 512
    f = tileable_fbm(R, 8, 5, seed=121)
    y, x = np.mgrid[0:R, 0:R].astype(np.float32) / R
    furrow = np.sin(x * math.pi * 22 + f * 6.5) * 0.5 + 0.5
    height = furrow * 0.68 + f * 0.32
    r = 62 + furrow * 48 + f * 24
    g = 46 + furrow * 34 + f * 18
    b = 34 + furrow * 24 + f * 14
    save_rgb(np.stack([r, g, b], axis=-1), "bark_pine_albedo.png")
    save_rgb(height_to_normal(height, 6.2), "bark_pine_normal.png")
    save_gray(np.clip(0.86 + (1 - furrow) * 0.12, 0.72, 0.98), "bark_pine_rough.png")


def gen_architecture_maps():
    R = 512
    # Brutalist tunnel concrete w/ formwork panel lines & vertical rain streaks
    f = tileable_fbm(R, 6, 4, seed=131)
    y, x = np.mgrid[0:R, 0:R].astype(np.float32)
    seam = ((x % 128 < 3) | (y % 128 < 3)).astype(np.float32)
    streak = tileable_fbm(R, 16, 3, seed=132)
    streak_v = np.mean(streak, axis=0, keepdims=True)
    grime = np.clip((y / R) * 0.45 + streak_v * 0.45, 0, 0.75)
    c = (156 + f * 32 - grime * 55) * (1 - seam * 0.32)
    save_rgb(np.stack([c, c - 2, c - 6], axis=-1), "concrete_tunnel_albedo.png")
    save_rgb(height_to_normal(f * 0.65 - seam * 0.35, 3.8), "concrete_tunnel_normal.png")
    save_gray(np.clip(0.84 + grime * 0.12, 0.68, 0.96), "concrete_tunnel_rough.png")

    # Warm Mediterranean stucco
    sf = tileable_fbm(R, 8, 4, seed=141)
    sr = 224 + (sf - 0.5) * 34
    sg = 212 + (sf - 0.5) * 32
    sb = 192 + (sf - 0.5) * 28
    save_rgb(np.stack([sr, sg, sb], axis=-1), "stucco_wall_albedo.png")
    save_rgb(height_to_normal(sf, 2.8), "stucco_wall_normal.png")

    # Terracotta curved barrel roof tiles
    tx = (x / 32.0) % 1.0
    ty = (y / 48.0) % 1.0
    barrel = np.sin(tx * math.pi) ** 0.7
    step = np.where(ty < 0.12, ty / 0.12, 1.0)
    th = barrel * 0.75 + step * 0.25 + sf * 0.08
    tr = 152 + barrel * 46 + (sf - 0.5) * 36
    tg = 72 + barrel * 28 + (sf - 0.5) * 24
    tb = 46 + barrel * 18 + (sf - 0.5) * 16
    save_rgb(np.stack([tr, tg, tb], axis=-1), "terracotta_roof_albedo.png")
    save_rgb(height_to_normal(th, 5.2), "terracotta_roof_normal.png")

    # Corrugated steel garage shutter
    rib = np.sin(y / R * math.pi * 64) * 0.5 + 0.5
    cg = 138 + rib * 54 + (sf - 0.5) * 22
    save_rgb(np.stack([cg, cg + 2, cg + 5], axis=-1), "corrugated_steel_albedo.png")
    save_rgb(height_to_normal(rib, 5.5), "corrugated_steel_normal.png")

    # Striped red & white café awning canvas
    stripe = ((x // 32) % 2) == 0
    ar = np.where(stripe, 206, 240) - (sf * 16)
    ag = np.where(stripe, 38, 236) - (sf * 14)
    ab = np.where(stripe, 32, 228) - (sf * 14)
    save_rgb(np.stack([ar, ag, ab], axis=-1), "cafe_awning.png")


# ---------------------------------------------------------------------------
# 4. BOTANICAL ALPHA-CUTOUT BRANCH SPRAYS (ZERO BLOBS / ZERO CONES!)
# ---------------------------------------------------------------------------
def gen_foliage_stone_pine():
    """Draws hundreds of crisp radiating pine needle sprays on crooked brown twigs."""
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(201)

    # Dense organic canopy clusters with layered dark-core + sunlit-tip pine needles
    rng2 = np.random.default_rng(205)
    # Soft dark interior shadow twigs
    for k in range(5):
        a = -math.pi * 0.5 + (k - 2) * 0.36 + rng2.uniform(-0.1, 0.1)
        tx = S * 0.5 + math.cos(a) * rng2.uniform(95, 165)
        ty = S * 0.88 + math.sin(a) * rng2.uniform(110, 195)
        draw.line((S * 0.5, S * 0.94, tx, ty), fill=(68, 50, 34, 255), width=8)

    # 22 dense overlapping pine needle tuft bursts arranged in a natural umbrella crown
    centers = []
    for i in range(22):
        t = i / 21.0
        ang = rng2.uniform(-2.65, -0.49)
        dist = rng2.uniform(45, 195)
        cx = S * 0.5 + math.cos(ang) * dist
        cy = S * 0.72 + math.sin(ang) * dist * 0.85
        centers.append((cx, cy, t))

    # Draw dark interior needles first, then bright sunlit needles on top
    for pass_idx in range(2):
        for (cx, cy, _) in centers:
            n_needles = 64 if pass_idx == 0 else 48
            for _ in range(n_needles):
                na = rng2.uniform(0, math.pi * 2)
                nl = rng2.uniform(22, 62)
                nx = cx + math.cos(na) * nl
                ny = cy + math.sin(na) * nl
                if pass_idx == 0:
                    g = int(rng2.uniform(44, 78))
                    r = int(g * rng2.uniform(0.56, 0.68))
                    b = int(g * rng2.uniform(0.32, 0.42))
                    w = int(rng2.integers(4, 7))
                else:
                    g = int(rng2.uniform(90, 148))
                    r = int(g * rng2.uniform(0.58, 0.74))
                    b = int(g * rng2.uniform(0.30, 0.44))
                    w = int(rng2.integers(2, 4))
                draw.line((cx, cy, nx, ny), fill=(r, g, b, 255), width=w)
    save_rgba(img, "foliage_stone_pine.png")


def gen_foliage_alpine_pine():
    """Conifer bough spray with deep spruce needles + subtle frosted snow tips."""
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(209)

    def bough(x0, y0, ang, length, depth):
        x1 = x0 + math.cos(ang) * length
        y1 = y0 + math.sin(ang) * length
        draw.line((x0, y0, x1, y1), fill=(72, 52, 38, 255), width=max(2, depth * 4))
        steps = 22
        for i in range(steps):
            t = i / steps
            px = x0 + (x1 - x0) * t
            py = y0 + (y1 - y0) * t
            for side in (-1, 1):
                na = ang + side * rng.uniform(0.75, 1.25)
                nl = rng.uniform(18, 56) * (1.0 - t * 0.4)
                nx = px + math.cos(na) * nl
                ny = py + math.sin(na) * nl
                snow = rng.random() > 0.76
                if snow:
                    col = (int(rng.uniform(208, 238)), int(rng.uniform(216, 242)), int(rng.uniform(228, 248)), 255)
                else:
                    g = int(rng.uniform(54, 98))
                    col = (int(g * 0.48), g, int(g * 0.56), 255)
                draw.line((px, py, nx, ny), fill=col, width=int(rng.integers(3, 6)))
        if depth > 0:
            for off in (-0.62, 0.0, 0.62):
                bough(x1, y1, ang + off, length * 0.68, depth - 1)

    bough(S * 0.5, S * 0.95, -math.pi * 0.5, 165, 2)
    save_rgba(img, "foliage_alpine_pine.png")


def gen_foliage_cypress():
    """Tight upward-feathered Mediterranean Italian cypress spray."""
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(215)
    cx = S * 0.5
    draw.line((cx, S * 0.96, cx, S * 0.14), fill=(68, 50, 34, 255), width=10)
    for i in range(420):
        t = rng.random()
        y = S * (0.94 - t * 0.84)
        max_w = 135 * math.sin(t * math.pi) ** 0.72 + 12
        x = cx + rng.uniform(-max_w * 0.5, max_w * 0.5)
        ang = -math.pi * 0.5 + ((x - cx) / (max_w + 1)) * 0.62 + rng.uniform(-0.2, 0.2)
        ln = rng.uniform(22, 54)
        g = int(rng.uniform(58, 108) * (0.75 + 0.35 * t))
        r = int(g * 0.56)
        b = int(g * 0.38)
        draw.line((x, y, x + math.cos(ang) * ln, y + math.sin(ang) * ln), fill=(r, g, b, 255), width=int(rng.integers(3, 7)))
    save_rgba(img, "foliage_cypress.png")


def gen_foliage_grass():
    S = 256
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(222)
    for _ in range(52):
        x0 = rng.uniform(30, S - 30)
        lean = rng.uniform(-42, 42)
        h = rng.uniform(110, 225)
        g = int(rng.uniform(86, 138))
        col = (int(g * 0.78), g, int(g * 0.42), 255)
        draw.line((x0, S, x0 + lean, S - h), fill=col, width=int(rng.integers(3, 6)))
    save_rgba(img, "foliage_grass_tuft.png")


# ---------------------------------------------------------------------------
# 5. CRISP MOTORSPORT DECALS, WATER NORMAL & SMOKE PUFF
# ---------------------------------------------------------------------------
def gen_decals():
    # Concrete Jersey barrier sponsor logo strip
    img = Image.new("RGB", (1024, 256), (192, 188, 180))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 1024, 28), fill=(214, 34, 26))
    d.rectangle((0, 228, 1024, 256), fill=(214, 34, 26))
    f_big = load_font(84, bold=True)
    d.text((512, 128), "BACK TO THE RACE", fill=(24, 28, 34), font=f_big, anchor="mm")
    img.save(os.path.join(OUT_DIR, "decal_barrier_logo.png"), optimize=True)

    # Start/Finish overhead steel gantry banner
    img2 = Image.new("RGB", (1024, 192), (18, 22, 28))
    d2 = ImageDraw.Draw(img2)
    for r in range(6):
        for c in range(2):
            col = (242, 244, 246) if (r + c) % 2 == 0 else (18, 22, 28)
            d2.rectangle((c * 32, r * 32, c * 32 + 32, r * 32 + 32), fill=col)
            d2.rectangle((1024 - 64 + c * 32, r * 32, 1024 - 64 + c * 32 + 32, r * 32 + 32), fill=col)
    d2.polygon([(82, 0), (144, 0), (108, 192), (68, 192)], fill=(225, 37, 27))
    d2.text((512, 78), "BACK TO THE RACE", fill=(248, 249, 250), font=load_font(72, True), anchor="mm")
    d2.text((512, 148), "RIVIERA  •  ALPINE GRAND PRIX", fill=(255, 168, 24), font=load_font(26, True), anchor="mm")
    img2.save(os.path.join(OUT_DIR, "decal_gantry_banner.png"), optimize=True)

    # Tunnel yellow/black diagonal hazard warning stripes
    haz = Image.new("RGB", (512, 256), (235, 178, 24))
    dh = ImageDraw.Draw(haz)
    for x in range(-256, 768, 96):
        dh.polygon([(x, 256), (x + 48, 256), (x + 176, 0), (x + 128, 0)], fill=(24, 24, 26))
    haz.save(os.path.join(OUT_DIR, "decal_hazard.png"), optimize=True)

    # Vivid turn-guide chevron board (teal/white matching image.png!)
    chev = Image.new("RGB", (512, 256), (14, 24, 30))
    dc = ImageDraw.Draw(chev)
    for bx in (70, 210, 350):
        dc.polygon([(bx, 28), (bx + 68, 28), (bx + 126, 128), (bx + 68, 228), (bx, 228), (bx + 58, 128)], fill=(18, 232, 198))
    chev.save(os.path.join(OUT_DIR, "decal_chevron.png"), optimize=True)

    # License plate
    pl = Image.new("RGB", (512, 128), (22, 26, 34))
    dp = ImageDraw.Draw(pl)
    dp.rectangle((6, 6, 506, 122), outline=(228, 232, 238), width=4)
    dp.rectangle((10, 10, 64, 118), fill=(26, 78, 178))
    dp.text((286, 64), "RACE 01", fill=(246, 248, 250), font=load_font(62, True), anchor="mm")
    pl.save(os.path.join(OUT_DIR, "decal_plate.png"), optimize=True)


def gen_water_normal():
    R = 512
    y, x = np.mgrid[0:R, 0:R].astype(np.float32) / R * math.pi * 2
    h = (
        np.sin(x * 4 + y * 3) * 0.25 +
        np.cos(x * 7 - y * 5) * 0.18 +
        np.sin(x * 13 + y * 11) * 0.10 +
        np.cos(x * 21 - y * 17) * 0.06
    )
    save_rgb(height_to_normal(h, 4.0), "water_normal.png")


def gen_smoke_puff():
    S = 256
    f = tileable_fbm(S, 4, 4, seed=303)
    y, x = np.mgrid[0:S, 0:S].astype(np.float32) - S * 0.5
    rad = np.sqrt(x * x + y * y) / (S * 0.5)
    alpha = np.clip(1.0 - rad * 1.12, 0, 1) ** 1.6 * np.clip(0.42 + f * 0.72, 0, 1)
    rgb = np.clip(226 + f * 28, 0, 255).astype(np.uint8)
    rgba = np.stack([rgb, rgb, np.clip(rgb + 4, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)], axis=-1)
    Image.fromarray(rgba, mode="RGBA").save(os.path.join(OUT_DIR, "smoke_puff.png"), optimize=True)


if __name__ == "__main__":
    print("[TexGen] Generating 1024px/512px PBR & botanical alpha-cutout textures...")
    gen_asphalt("asphalt_dry", alpine=False)
    gen_asphalt("asphalt_alpine", alpine=True)
    gen_dirt_gravel()
    gen_stone_masonry()
    gen_cliff_rock()
    gen_grass_scrub()
    gen_snow()
    gen_carbon_weave()
    gen_brake_rotor()
    gen_bark()
    gen_architecture_maps()
    gen_foliage_stone_pine()
    gen_foliage_alpine_pine()
    gen_foliage_cypress()
    gen_foliage_grass()
    gen_decals()
    gen_water_normal()
    gen_smoke_puff()
    print(f"[TexGen] Done! Generated {len(os.listdir(OUT_DIR))} textures in {OUT_DIR}")
