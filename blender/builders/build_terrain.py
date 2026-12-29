"""
Back To The Race — Sculpted Basin Terrains Builder (Blender 4.0.2)
Exports two sculpted, smooth-shaded, biome-vertex-colored GLB terrains matching
the exact trackData.js heightfield, road splines, Prison pad, Service Bays, & bay carve:
  1. terrain_riviera.glb  (~34k tris, <= 1.2 MB)
  2. terrain_alpine.glb   (~34k tris, <= 1.2 MB)

Coordinate convention:
  Three.js (wx, wy, wz)  <->  Blender (wx, -wz, wy)
  Exported with export_yup=True -> glTF (wx, wy, wz) matches JS physics exactly!

UV convention:
  World-space planar UV (TEXCOORD_0): u = wx / 24.0, v = wz / 24.0
Vertex color convention:
  POINT-domain COLOR_0 biome blend (RGBA linear via Principled BSDF Vertex Color node)
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)

ROAD_WIDTH = 22.0
HALF_ROAD = ROAD_WIDTH * 0.5
ROAD_SAMPLES = 480
WORLD_HALF_SIZE = 640.0
GRID_VERTS = 148  # 147 x 147 quads = 43,218 tris (crisp roadbed & ridge relief)
UV_TILE_METERS = 24.0

PRISON_CENTER = (0.0, 0.0, -28.0)

TRACK_CONFIGS = {
    "riviera": {
        "id": "riviera",
        "filename": "terrain_riviera.glb",
        "seaY": -6.5,
        "isAlpine": False,
        "controlPoints": [
            (-202.0, 0.5, 302.0),
            (0.0, 0.5, 324.0),
            (209.0, 2.2, 295.0),
            (374.0, 6.5, 209.0),
            (464.0, 11.0, 68.0),
            (475.0, 14.0, -104.0),
            (389.0, 11.0, -266.0),
            (227.0, 6.5, -371.0),
            (22.0, 3.0, -403.0),
            (-209.0, 5.0, -356.0),
            (-385.0, 9.5, -245.0),
            (-464.0, 12.0, -79.0),
            (-443.0, 8.0, 104.0),
            (-356.0, 3.2, 234.0),
        ],
        "dirtRoads": [
            [(-202.0, 0.5, 302.0), (-86.0, 0.5, 151.0), (0.0, 0.5, 42.0), (0.0, 0.5, 16.0)],
            [(28.0, 0.5, -8.0), (135.0, 2.8, -72.0), (295.0, 6.5, -101.0), (475.0, 14.0, -104.0)],
            [(-28.0, 0.5, -8.0), (-151.0, 3.0, -61.0), (-317.0, 6.5, -79.0), (-464.0, 12.0, -79.0)],
            [(0.0, 0.5, 324.0), (140.0, 2.0, 187.0), (299.0, 4.5, 119.0), (374.0, 6.5, 209.0)],
            [(0.0, 0.5, -56.0), (9.0, 1.5, -202.0), (22.0, 3.0, -403.0)],
        ],
        "serviceBays": [
            (126.0, 0.5, 133.0),
            (-169.0, 0.5, -133.0),
        ],
    },
    "alpine": {
        "id": "alpine",
        "filename": "terrain_alpine.glb",
        "seaY": -36.0,
        "isAlpine": True,
        "controlPoints": [
            (-187.0, 4.0, 284.0),
            (0.0, 6.5, 310.0),
            (194.0, 14.0, 281.0),
            (360.0, 24.0, 173.0),
            (432.0, 29.0, 14.0),
            (407.0, 22.0, -151.0),
            (295.0, 13.0, -302.0),
            (108.0, 9.5, -378.0),
            (-101.0, 12.0, -367.0),
            (-302.0, 18.0, -284.0),
            (-425.0, 24.0, -140.0),
            (-436.0, 19.0, 40.0),
            (-356.0, 12.0, 198.0),
        ],
        "dirtRoads": [
            [(0.0, 6.5, 310.0), (0.0, 4.0, 148.0), (0.0, 2.0, 16.0)],
            [(28.0, 2.0, -8.0), (173.0, 10.0, -72.0), (407.0, 22.0, -151.0)],
            [(-28.0, 2.0, -8.0), (-173.0, 8.0, -65.0), (-425.0, 24.0, -140.0)],
            [(0.0, 2.0, -56.0), (32.0, 5.0, -202.0), (108.0, 9.5, -378.0)],
        ],
        "serviceBays": [
            (119.0, 5.0, 126.0),
            (-158.0, 6.0, -122.0),
        ],
    },
}


# ---------------------------------------------------------------------------
# Math helpers matching Three.js trackData.js
# ---------------------------------------------------------------------------
def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(edge0, edge1, x):
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def srgb_ch_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = h.lstrip("#")
    return (
        srgb_ch_to_linear(int(h[0:2], 16) / 255.0),
        srgb_ch_to_linear(int(h[2:4], 16) / 255.0),
        srgb_ch_to_linear(int(h[4:6], 16) / 255.0),
    )


def mix_rgb(a, b, t):
    t = clamp(t, 0.0, 1.0)
    return (
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    )


def catmull_rom_val(t, p0, p1, p2, p3):
    v0 = (p2 - p0) * 0.5
    v1 = (p3 - p1) * 0.5
    t2 = t * t
    t3 = t * t2
    return (2.0 * p1 - 2.0 * p2 + v0 + v1) * t3 + (-3.0 * p1 + 3.0 * p2 - 2.0 * v0 - v1) * t2 + v0 * t + p1


class CatmullRomCurve3:
    """Exact port of THREE.CatmullRomCurve3('catmullrom', tension=0.5) with arc-length LUT."""

    def __init__(self, points, closed=True, arc_divs=200):
        self.points = points
        self.closed = closed
        self.arc_divs = arc_divs
        self._lengths = self._compute_lengths()

    def get_point(self, t):
        pts = self.points
        l = len(pts)
        p = (l if self.closed else l - 1) * t
        int_pt = int(math.floor(p))
        weight = p - int_pt
        if self.closed:
            int_pt = int_pt % l
        elif weight == 0.0 and int_pt == l - 1:
            int_pt = l - 2
            weight = 1.0

        if self.closed or int_pt > 0:
            p0 = pts[(int_pt - 1) % l]
        else:
            p0 = (2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1], 2 * pts[0][2] - pts[1][2])
        p1 = pts[int_pt % l]
        p2 = pts[(int_pt + 1) % l]
        if self.closed or int_pt + 2 < l:
            p3 = pts[(int_pt + 2) % l]
        else:
            p3 = (2 * pts[l - 1][0] - pts[l - 2][0], 2 * pts[l - 1][1] - pts[l - 2][1], 2 * pts[l - 1][2] - pts[l - 2][2])

        return (
            catmull_rom_val(weight, p0[0], p1[0], p2[0], p3[0]),
            catmull_rom_val(weight, p0[1], p1[1], p2[1], p3[1]),
            catmull_rom_val(weight, p0[2], p1[2], p2[2], p3[2]),
        )

    def _compute_lengths(self):
        cache = [0.0]
        last = self.get_point(0.0)
        total = 0.0
        for p in range(1, self.arc_divs + 1):
            cur = self.get_point(p / self.arc_divs)
            dx = cur[0] - last[0]
            dy = cur[1] - last[1]
            dz = cur[2] - last[2]
            total += math.sqrt(dx * dx + dy * dy + dz * dz)
            cache.append(total)
            last = cur
        return cache

    def get_u_to_t(self, u):
        arc = self._lengths
        il = len(arc)
        target = u * arc[-1]
        low, high = 0, il - 1
        while low <= high:
            i = (low + high) // 2
            diff = arc[i] - target
            if diff < 0:
                low = i + 1
            elif diff > 0:
                high = i - 1
            else:
                high = i
                break
        i = max(0, min(il - 2, high))
        if arc[i] == target:
            return i / (il - 1)
        seg = arc[i + 1] - arc[i]
        frac = (target - arc[i]) / seg if seg > 1e-9 else 0.0
        return (i + frac) / (il - 1)

    def get_point_at(self, u):
        return self.get_point(self.get_u_to_t(clamp(u, 0.0, 1.0)))


def dist_to_segment_sq(px, pz, ax, az, bx, bz):
    vx = bx - ax
    vz = bz - az
    len_sq = vx * vx + vz * vz
    if len_sq < 1e-6:
        return (px - ax) * (px - ax) + (pz - az) * (pz - az)
    t = clamp(((px - ax) * vx + (pz - az) * vz) / len_sq, 0.0, 1.0)
    cx = ax + vx * t
    cz = az + vz * t
    return (px - cx) * (px - cx) + (pz - cz) * (pz - cz)


def build_track_sampler(cfg):
    curve = CatmullRomCurve3(cfg["controlPoints"], closed=True, arc_divs=200)
    samples = [curve.get_point_at(i / ROAD_SAMPLES) for i in range(ROAD_SAMPLES)]

    dirt_segments = []
    for dpts in cfg["dirtRoads"]:
        dc = CatmullRomCurve3(dpts, closed=False, arc_divs=64)
        div = 24
        prev = dc.get_point_at(0.0)
        for i in range(1, div + 1):
            nxt = dc.get_point_at(i / div)
            dirt_segments.append((prev[0], prev[2], nxt[0], nxt[2]))
            prev = nxt

    def query_road(x, z):
        best_d2 = float("inf")
        best_i = 0
        for i in range(0, ROAD_SAMPLES, 3):
            sx, _, sz = samples[i]
            d2 = (x - sx) * (x - sx) + (z - sz) * (z - sz)
            if d2 < best_d2:
                best_d2 = d2
                best_i = i
        for off in range(-3, 4):
            idx = (best_i + off) % ROAD_SAMPLES
            sx, _, sz = samples[idx]
            d2 = (x - sx) * (x - sx) + (z - sz) * (z - sz)
            if d2 < best_d2:
                best_d2 = d2
                best_i = idx
        return math.sqrt(best_d2), samples[best_i][1]

    def dist_to_dirt(x, z):
        best_d2 = float("inf")
        for ax, az, bx, bz in dirt_segments:
            d2 = dist_to_segment_sq(x, z, ax, az, bx, bz)
            if d2 < best_d2:
                best_d2 = d2
        return math.sqrt(best_d2)

    def dist_to_water(x, z):
        if cfg["isAlpine"]:
            return 999.0
        bay_z = -435.0 + math.sin(x * 0.011) * 24.0
        return z - bay_z

    def get_height(x, z):
        is_alpine = cfg["isAlpine"]
        prison_base_y = 2.0 if is_alpine else 0.4
        rad = math.hypot(x, z)

        # Base basin heightfield — EXACT match with trackData.js
        natural_y = (
            math.sin(x * 0.0095) * math.cos(z * 0.009) * 3.8 +
            math.sin(x * 0.021 + z * 0.016) * 1.9
        )

        if rad > 480.0:
            m = (rad - 480.0) / 180.0
            ridge = (
                math.sin(x * 0.014) * math.cos(z * 0.013) * 38.0 +
                math.sin(x * 0.028 + z * 0.023) * 22.0 +
                math.cos(x * 0.009 - z * 0.018) * 26.0
            )
            natural_y += (m ** (1.25 if is_alpine else 1.38)) * (168.0 if is_alpine else 132.0) + max(0.0, ridge) * m

            # Exact same outer rim detail as trackData.js (zero visual/physics mismatch!)
            rim_blend = smoothstep(505.0, 585.0, rad)
            if rim_blend > 0.001:
                n1 = 1.0 - abs(math.sin(x * 0.028 + z * 0.019) * math.cos(z * 0.026 - x * 0.014))
                n2 = 1.0 - abs(math.sin(x * 0.055 - z * 0.043 + 1.3))
                detail = (n1 * n1 * 14.0 + n2 * 5.0) if is_alpine else (math.sin(x * 0.031) * math.cos(z * 0.029) * 4.0 + n1 * 6.0)
                natural_y += detail * rim_blend
        elif is_alpine:
            natural_y += 4.2 + math.sin(x * 0.015 - z * 0.014) * 3.4

        # Carve northern coastal bay on Riviera track
        if not is_alpine:
            w_dist = dist_to_water(x, z)
            if w_dist < 34.0:
                k = clamp((34.0 - w_dist) / 48.0, 0.0, 1.0)
                natural_y = lerp(natural_y, cfg["seaY"] - 6.0, k * k)

        # Flat pad for Sector-4 Prison Compound & Liberation Ring
        d_prison = math.hypot(x - PRISON_CENTER[0], z - (PRISON_CENTER[2] + 12.0))
        if d_prison < 78.0:
            k = clamp((d_prison - 42.0) / 36.0, 0.0, 1.0)
            s = k * k * (3.0 - 2.0 * k)
            natural_y = lerp(prison_base_y - 0.14, natural_y, s)

        # Flat pads for Service Bays
        for bx, _, bz in cfg["serviceBays"]:
            db = math.hypot(x - bx, z - bz)
            if db < 36.0:
                k = clamp((db - 18.0) / 18.0, 0.0, 1.0)
                s = k * k * (3.0 - 2.0 * k)
                natural_y = lerp(prison_base_y - 0.12, natural_y, s)

        # Smooth embankment up/down to main Grand Circuit ribbon
        q_dist, road_pt_y = query_road(x, z)
        if q_dist < HALF_ROAD + 26.0:
            road_y = road_pt_y - 0.14
            blend = clamp((q_dist - (HALF_ROAD + 3.0)) / 23.0, 0.0, 1.0)
            smooth = blend * blend * (3.0 - 2.0 * blend)
            return lerp(road_y, natural_y, smooth), q_dist
        return natural_y, q_dist

    return get_height, dist_to_dirt, dist_to_water


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_vertex_color_terrain_mat(name, is_alpine):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.88 if not is_alpine else 0.82
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25 if not is_alpine else 0.32

    vc_node = nt.nodes.new("ShaderNodeVertexColor")
    vc_node.layer_name = "Col"
    nt.links.new(vc_node.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def compute_biome_color(cfg, wx, wy, wz, ny, q_dist, d_dirt, w_dist):
    slope = clamp(1.0 - ny, 0.0, 1.0)  # 0 = flat, 1 = vertical
    noise = 0.5 + 0.5 * (math.sin(wx * 0.023 + wz * 0.017) * math.cos(wz * 0.029 - wx * 0.011))

    if not cfg["isAlpine"]:
        # RIVIERA palette (linear RGB)
        c_sand = hex_lin("#cbb07c")
        c_wet_sand = hex_lin("#8a744d")
        c_meadow_a = hex_lin("#5b6e39")
        c_meadow_b = hex_lin("#728348")
        c_ochre = hex_lin("#b08c57")
        c_cliff = hex_lin("#9c9382")
        c_cliff_dark = hex_lin("#6f675a")

        col = mix_rgb(c_meadow_a, c_meadow_b, noise)

        # Warm ochre quarry patch on east/south-east side
        quarry_w = smoothstep(230.0, 480.0, wx) * smoothstep(-40.0, 180.0, wz) * smoothstep(760.0, 560.0, math.hypot(wx, wz))
        col = mix_rgb(col, c_ochre, quarry_w * 0.85)

        # Dirt road cross-cuts
        dirt_w = 1.0 - smoothstep(6.0, 14.5, d_dirt)
        col = mix_rgb(col, c_ochre, dirt_w * 0.90)

        # Road embankment shoulder gravel
        shoulder_w = (1.0 - smoothstep(HALF_ROAD + 2.0, HALF_ROAD + 13.0, q_dist)) * smoothstep(HALF_ROAD - 4.0, HALF_ROAD + 1.0, q_dist)
        col = mix_rgb(col, c_ochre, shoulder_w * 0.55)

        # Coastal bay shoreline sand
        shore_w = 1.0 - smoothstep(2.0, 58.0, w_dist)
        sand_col = mix_rgb(c_wet_sand, c_sand, smoothstep(cfg["seaY"] - 1.5, cfg["seaY"] + 2.8, wy))
        col = mix_rgb(col, sand_col, shore_w)

        # Stratified limestone cliffs on steep slopes & outer ridges
        strata = 0.5 + 0.5 * math.sin(wy * 0.36 + noise * 1.4)
        cliff_col = mix_rgb(c_cliff_dark, c_cliff, strata)
        rock_w = max(smoothstep(0.08, 0.28, slope), smoothstep(22.0, 68.0, wy) * 0.85)
        col = mix_rgb(col, cliff_col, rock_w)

        return col
    else:
        # ALPINE palette (linear RGB)
        c_turf_a = hex_lin("#4a5c3d")
        c_turf_b = hex_lin("#5f6d4a")
        c_gravel = hex_lin("#7d786e")
        c_granite_dark = hex_lin("#494f58")
        c_granite = hex_lin("#6c737d")
        c_snow = hex_lin("#e6edf2")
        c_snow_shade = hex_lin("#c7d3de")

        col = mix_rgb(c_turf_a, c_turf_b, noise)

        # Gravel cross-cuts & road shoulder
        dirt_w = 1.0 - smoothstep(6.0, 14.5, d_dirt)
        col = mix_rgb(col, c_gravel, dirt_w * 0.85)
        shoulder_w = (1.0 - smoothstep(HALF_ROAD + 2.0, HALF_ROAD + 13.0, q_dist)) * smoothstep(HALF_ROAD - 4.0, HALF_ROAD + 1.0, q_dist)
        col = mix_rgb(col, c_gravel, shoulder_w * 0.50)

        # Granite rock on slopes & higher ridges
        strata = 0.5 + 0.5 * math.sin(wy * 0.28 + wx * 0.02)
        rock_col = mix_rgb(c_granite_dark, c_granite, strata)
        rock_w = max(smoothstep(0.07, 0.24, slope), smoothstep(20.0, 52.0, wy) * 0.90)
        col = mix_rgb(col, rock_col, rock_w)

        # Snow-capped upper ridges & upward slopes
        snow_alt = smoothstep(38.0, 92.0, wy + noise * 14.0)
        snow_slope = smoothstep(0.55, 0.86, ny)
        snow_w = clamp(snow_alt * (0.35 + 0.85 * snow_slope), 0.0, 1.0)
        snow_col = mix_rgb(c_snow_shade, c_snow, smoothstep(0.65, 0.95, ny))
        col = mix_rgb(col, snow_col, snow_w)

        return col


def build_terrain(track_id):
    cfg = TRACK_CONFIGS[track_id]
    clear_scene()
    get_height, dist_to_dirt, dist_to_water = build_track_sampler(cfg)

    n = GRID_VERTS
    step = (WORLD_HALF_SIZE * 2.0) / (n - 1)

    bm = bmesh.new()
    verts_grid = [[None] * n for _ in range(n)]
    heights = [[0.0] * n for _ in range(n)]
    q_dists = [[0.0] * n for _ in range(n)]

    # Generate grid vertices in Three.js -> Blender coordinates: (wx, -wz, wy)
    for iz in range(n):
        wz = -WORLD_HALF_SIZE + iz * step
        for ix in range(n):
            wx = -WORLD_HALF_SIZE + ix * step
            wy, qd = get_height(wx, wz)
            heights[iz][ix] = wy
            q_dists[iz][ix] = qd
            v = bm.verts.new((wx, -wz, wy))
            verts_grid[iz][ix] = v

    bm.verts.ensure_lookup_table()

    # Build quad faces with upward-facing normal (+Z in Blender / +Y in glTF)
    # Increasing ix is +X (1,0,0), increasing iz is Blender -Y (0,-1,0).
    # Wait: (+X) x (-Y) = -Z, so (-Y) x (+X) = +Z -> winding (v00, v01, v11, v10) points +Z!
    # We also explicitly verify every face normal.z > 0 (never call recalc_face_normals on an open sheet!).
    for iz in range(n - 1):
        for ix in range(n - 1):
            v00 = verts_grid[iz][ix]
            v10 = verts_grid[iz][ix + 1]
            v11 = verts_grid[iz + 1][ix + 1]
            v01 = verts_grid[iz + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True

    bm.normal_update()
    flipped = 0
    for f in bm.faces:
        if f.normal.z < 0.0:
            f.normal_flip()
            flipped += 1
    bm.normal_update()
    min_nz = min(f.normal.z for f in bm.faces)
    print(f"[Terrain] {track_id}: oriented upward (flipped={flipped}, min_nz={min_nz:.4f})")
    assert min_nz > 0.0, f"Downward terrain normal detected: {min_nz}"

    # World-space planar UV projection (TEXCOORD_0)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            wx = co.x
            wz = -co.y
            lp[uv_layer].uv = (wx / UV_TILE_METERS, wz / UV_TILE_METERS)

    mesh = bpy.data.meshes.new(f"Terrain_{track_id}")
    bm.to_mesh(mesh)
    bm.free()

    # Add POINT-domain BYTE_COLOR attribute "Col" -> exports cleanly as compact COLOR_0
    color_attr = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
    for iz in range(n):
        wz = -WORLD_HALF_SIZE + iz * step
        for ix in range(n):
            idx = iz * n + ix
            wx = -WORLD_HALF_SIZE + ix * step
            wy = heights[iz][ix]
            ny = mesh.vertices[idx].normal.z  # Blender +Z is glTF +Y (up)
            qd = q_dists[iz][ix]
            dd = dist_to_dirt(wx, wz)
            wd = dist_to_water(wx, wz)
            r, g, b = compute_biome_color(cfg, wx, wy, wz, ny, qd, dd, wd)
            color_attr.data[idx].color = (clamp(r, 0.0, 1.0), clamp(g, 0.0, 1.0), clamp(b, 0.0, 1.0), 1.0)

    obj = bpy.data.objects.new(f"Terrain_{track_id}", mesh)
    for p in obj.data.polygons:
        p.use_smooth = True
    mat = make_vertex_color_terrain_mat(f"Mat_Terrain_{track_id}", cfg["isAlpine"])
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)

    path = os.path.join(OUT_DIR, cfg["filename"])
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_attributes=True,
        export_materials="EXPORT",
    )
    print(f"[Terrain] Exported {cfg['filename']} ({os.path.getsize(path):,} bytes)")


if __name__ == "__main__":
    build_terrain("riviera")
    build_terrain("alpine")
    print("[Terrain] Both sculpted basin terrains exported!")
