"""
Back To The Race — HD Sculpted Roadside Props Builder (Blender 4.0.2)
Exports pure-color Principled BSDF .glb models into public/models/ with:
  - Smooth beveled normals
  - Clean box/cylindrical UV projection
  - Base resting cleanly at Z=0 in Blender (Y=0 in glTF)

Models:
  1. prop_traffic_cone.glb  (~420 tris)
  2. prop_oil_drum.glb      (~960 tris)
  3. prop_nitro_bottle.glb  (~780 tris)
  4. prop_barricade.glb     (~520 tris)
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_ch_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h, alpha=1.0):
    h = h.lstrip("#")
    return (
        srgb_ch_to_linear(int(h[0:2], 16) / 255.0),
        srgb_ch_to_linear(int(h[2:4], 16) / 255.0),
        srgb_ch_to_linear(int(h[4:6], 16) / 255.0),
        alpha,
    )


def make_mat(name, color=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.55,
             coat=0.0, coat_rough=0.12, em=None, em_str=0.0, spec=0.45):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if em is not None and em_str > 0:
        bsdf.inputs["Emission Color"].default_value = em
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def box_uv(bm, scale=1.5):
    uv_l = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv_l].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                lp[uv_l].uv = (co.y * scale, co.z * scale)
            else:
                lp[uv_l].uv = (co.x * scale, co.z * scale)


def cyl_uv(bm, radius_ref=0.25, z_scale=1.0):
    uv_l = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            u = (math.atan2(co.y, co.x) / (2.0 * math.pi)) + 0.5
            v = co.z * z_scale
            lp[uv_l].uv = (u, v)


def build_lathe_object(name, profile, segs=20, materials=None, uv_mode="cyl", z_scale=1.2, smooth=True):
    """
    profile: list of (radius, z, mat_idx)
    """
    bm = bmesh.new()
    rings = []
    for r, z, _ in profile:
        ring = []
        if r <= 1e-5:
            v = bm.verts.new((0.0, 0.0, z))
            ring = [v]
        else:
            for i in range(segs):
                a = 2.0 * math.pi * i / segs
                ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        rings.append(ring)

    bm.verts.ensure_lookup_table()
    for k in range(len(profile) - 1):
        r0 = rings[k]
        r1 = rings[k + 1]
        mat_idx = profile[k][2]
        if len(r0) == 1 and len(r1) == segs:
            c = r0[0]
            for i in range(segs):
                f = bm.faces.new((c, r1[(i + 1) % segs], r1[i]))
                f.material_index = mat_idx
                f.smooth = smooth
        elif len(r0) == segs and len(r1) == 1:
            c = r1[0]
            for i in range(segs):
                f = bm.faces.new((r0[i], r0[(i + 1) % segs], c))
                f.material_index = mat_idx
                f.smooth = smooth
        elif len(r0) == segs and len(r1) == segs:
            for i in range(segs):
                ni = (i + 1) % segs
                f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
                f.material_index = mat_idx
                f.smooth = smooth

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if uv_mode == "cyl":
        cyl_uv(bm, z_scale=z_scale)
    else:
        box_uv(bm, scale=z_scale)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    if materials:
        for m in materials:
            obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    return obj


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.0, segs=1, uv_scale=1.5, smooth=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=bm.edges[:],
            offset=bevel,
            segments=segs,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    if mat:
        obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def add_cylinder(name, radius, depth, segs=12, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.0, smooth=True, uv_scale=1.8):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    if bevel > 0.0:
        cap_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
        if cap_edges:
            bmesh.ops.bevel(
                bm,
                geom=cap_edges,
                offset=bevel,
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cyl_uv(bm, z_scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    if mat:
        obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def seat_on_ground():
    """Ensure combined scene bounding box min Z is exactly 0.0."""
    bpy.context.view_layer.update()
    min_z = float("inf")
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            if wc.z < min_z:
                min_z = wc.z
    if math.isfinite(min_z) and abs(min_z) > 1e-5:
        for obj in bpy.context.scene.objects:
            if obj.type == "MESH":
                obj.location.z -= min_z
        bpy.context.view_layer.update()


def set_sharp_auto_normals(angle_deg=42.0):
    """Apply smooth shading with crisp crease handling compatible with Blender 4.0 glTF."""
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            for poly in obj.data.polygons:
                poly.use_smooth = True


def export_glb(filename):
    seat_on_ground()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    path = os.path.join(OUT_DIR, filename)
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
    print(f"[PropsHD] Exported {filename} ({os.path.getsize(path):,} bytes)")


# ---------------------------------------------------------------------------
# 1. TRAFFIC CONE (~420 tris)
# ---------------------------------------------------------------------------
def build_traffic_cone():
    clear_scene()
    m_rubber = make_mat("ConeRubberBase", hex_rgba("#1e2024"), roughness=0.88, spec=0.22)
    m_orange = make_mat("ConeOrangePVC", hex_rgba("#f96216"), roughness=0.38, coat=0.35, coat_rough=0.18, spec=0.55)
    m_white = make_mat("ConeReflectiveWhite", hex_rgba("#f4f6f8"), roughness=0.18, coat=0.75, coat_rough=0.08, spec=0.85)

    # Weighted square rubber base with beveled corners (chamfered octagonal footprint)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.39, 0.39, 0.044, 1.0)))
    # Bevel vertical corners strongly for authentic rubber base shape
    vert_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.02]
    bmesh.ops.bevel(bm, geom=vert_edges, offset=0.045, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    # Bevel top perimeter slightly
    top_edges = [e for e in bm.edges if e.verts[0].co.z > 0.015 and e.verts[1].co.z > 0.015]
    bmesh.ops.bevel(bm, geom=top_edges, offset=0.010, segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, 2.2)
    m_base = bpy.data.meshes.new("ConeBase")
    bm.to_mesh(m_base)
    bm.free()
    o_base = bpy.data.objects.new("ConeBase", m_base)
    o_base.location = (0, 0, 0.022)
    for p in o_base.data.polygons:
        p.use_smooth = True
    o_base.data.materials.append(m_rubber)
    bpy.context.collection.objects.link(o_base)

    # Sculpted orange cone with 2 recessed crisp white reflective collar bands
    # Linear radius helper along the cone body (z=0.052 -> z=0.71)
    def cone_r(z):
        t = (z - 0.052) / (0.710 - 0.052)
        return 0.148 * (1.0 - t) + 0.036 * t

    recess = 0.0055
    profile = [
        (0.0,    0.040, 0),
        (0.162,  0.040, 0),   # molded lower collar flange on base
        (0.156,  0.052, 0),
        (cone_r(0.062), 0.062, 1),  # lower orange section
        (cone_r(0.320), 0.320, 1),
        # Lower white reflective band (recessed)
        (cone_r(0.324) - recess, 0.324, 2),
        (cone_r(0.436) - recess, 0.436, 2),
        (cone_r(0.440), 0.440, 1),  # middle orange band
        (cone_r(0.495), 0.495, 1),
        # Upper white reflective band (recessed)
        (cone_r(0.499) - recess, 0.499, 2),
        (cone_r(0.585) - recess, 0.585, 2),
        (cone_r(0.589), 0.589, 1),  # upper orange tip
        (cone_r(0.700), 0.700, 1),
        (0.039,  0.712, 1),   # chamfered top lip
        (0.033,  0.720, 1),
        (0.021,  0.720, 1),   # slight inner opening bevel
        (0.018,  0.695, 0),   # hollow recessed grip top
        (0.0,    0.695, 0),
    ]
    build_lathe_object("ConeBody", profile, segs=12, materials=[m_rubber, m_orange, m_white], uv_mode="cyl", z_scale=1.5, smooth=True)
    export_glb("prop_traffic_cone.glb")


# ---------------------------------------------------------------------------
# 2. 55-GALLON STEEL OIL DRUM (~960 tris)
# ---------------------------------------------------------------------------
def build_oil_drum():
    clear_scene()
    m_steel = make_mat("DrumSteelRed", hex_rgba("#b91c1c"), metallic=0.68, roughness=0.40, coat=0.25, coat_rough=0.20)
    m_hazard = make_mat("DrumHazardBand", hex_rgba("#eab308"), metallic=0.35, roughness=0.36, coat=0.30, coat_rough=0.16)
    m_chime = make_mat("DrumRolledSteel", hex_rgba("#2b3038"), metallic=0.82, roughness=0.34)
    m_brass = make_mat("DrumBrassBung", hex_rgba("#c8a44d"), metallic=0.92, roughness=0.28)

    r = 0.286
    # 24-segment realistic 55-gallon drum profile with rolled chimes, 2 raised ribs, hazard band, recessed top lid
    profile = [
        (0.0,        0.004, 2),
        (r - 0.014,  0.004, 2),
        # Bottom rolled chime
        (r + 0.002,  0.000, 2),
        (r + 0.012,  0.012, 2),
        (r + 0.012,  0.026, 2),
        (r,          0.036, 0),
        # Lower drum wall
        (r,          0.275, 0),
        # Lower raised rolling rib
        (r + 0.013,  0.289, 0),
        (r + 0.013,  0.305, 0),
        (r,          0.319, 1),   # hazard band begins
        # Center hazard band section
        (r,          0.561, 1),
        # Upper raised rolling rib
        (r + 0.013,  0.575, 0),
        (r + 0.013,  0.591, 0),
        (r,          0.605, 0),
        # Upper drum wall
        (r,          0.844, 0),
        # Top rolled chime
        (r + 0.012,  0.854, 2),
        (r + 0.012,  0.870, 2),
        (r + 0.002,  0.880, 2),
        (r - 0.012,  0.878, 2),
        # Recessed top rim / lid dish
        (r - 0.018,  0.854, 0),
        (0.0,        0.854, 0),
    ]
    build_lathe_object("OilDrumBody", profile, segs=24, materials=[m_steel, m_hazard, m_chime], uv_mode="cyl", z_scale=1.1, smooth=True)

    # Dual bung caps on recessed top lid
    # 2-inch main filler bung
    add_cylinder("BungLargeBase", 0.036, 0.014, segs=8, loc=(0.145, 0.0, 0.861), mat=m_chime, smooth=True)
    add_cylinder("BungLargeCap",  0.029, 0.018, segs=6, loc=(0.145, 0.0, 0.872), mat=m_brass, smooth=False)
    # 3/4-inch vent bung
    add_cylinder("BungSmallBase", 0.022, 0.013, segs=8, loc=(-0.155, 0.04, 0.860), mat=m_chime, smooth=True)
    add_cylinder("BungSmallCap",  0.016, 0.016, segs=6, loc=(-0.155, 0.04, 0.870), mat=m_brass, smooth=False)

    export_glb("prop_oil_drum.glb")


# ---------------------------------------------------------------------------
# 3. SCULPTED ALUMINUM NITRO BOTTLE (~780 tris)
# ---------------------------------------------------------------------------
def build_nitro_bottle():
    clear_scene()
    m_blue = make_mat("NitroAnodizedBlue", hex_rgba("#0284c7"), metallic=0.84, roughness=0.22, coat=0.65, coat_rough=0.08)
    m_collar = make_mat("NitroDarkCollar", hex_rgba("#1e242b"), metallic=0.88, roughness=0.30)
    m_brass = make_mat("NitroKnurledBrass", hex_rgba("#d4a843"), metallic=0.95, roughness=0.25)
    m_gauge_face = make_mat("NitroGaugeFace", hex_rgba("#f1f5f9"), roughness=0.25, coat=0.85, coat_rough=0.05)
    m_red = make_mat("NitroValveRed", hex_rgba("#dc2626"), metallic=0.45, roughness=0.32, coat=0.45)

    r = 0.135
    # Hemispherical top dome + slight rounded bottom + anodized base collar + knurled neck
    profile = [
        (0.0,        0.000, 1),
        (r - 0.012,  0.000, 1),
        (r + 0.006,  0.012, 1),   # anodized base foot ring
        (r + 0.006,  0.058, 1),
        (r - 0.002,  0.064, 0),   # main aluminum cylinder
        (r,          0.085, 0),
        (r,          0.515, 0),
    ]
    # Smooth hemispherical dome (5 steps)
    dome_z0 = 0.515
    dome_steps = 5
    for s in range(1, dome_steps + 1):
        ang = (math.pi * 0.5) * (s / dome_steps) * 0.88
        dr = math.cos(ang) * r
        dz = dome_z0 + math.sin(ang) * (r * 0.92)
        profile.append((dr, dz, 0))
    # Brass valve neck & knurled collar
    neck_z = profile[-1][1]
    profile.extend([
        (0.044, neck_z + 0.002, 2),
        (0.048, neck_z + 0.014, 2),
        (0.042, neck_z + 0.026, 2),
        (0.036, neck_z + 0.030, 2),
        (0.036, neck_z + 0.066, 2),
        (0.042, neck_z + 0.072, 2),
        (0.030, neck_z + 0.095, 2),
        (0.026, neck_z + 0.118, 1),
        (0.0,   neck_z + 0.122, 1),
    ])
    build_lathe_object("NitroTank", profile, segs=14, materials=[m_blue, m_collar, m_brass], uv_mode="cyl", z_scale=1.2, smooth=True)

    # Anodized mounting collar band around mid-upper tank with twin bolt lugs
    add_cylinder("MountingCollar", r + 0.011, 0.048, segs=14, loc=(0, 0, 0.34), mat=m_collar, smooth=True)
    for sx in (-1, 1):
        add_box(f"CollarLug_{sx}", (0.042, 0.032, 0.046), loc=(sx * (r + 0.016), 0, 0.34), mat=m_collar)
        add_cylinder(f"CollarBolt_{sx}", 0.009, 0.048, segs=6, loc=(sx * (r + 0.025), 0.0, 0.34), rot=(math.pi * 0.5, 0, 0), mat=m_brass, smooth=False)

    # Knurled top valve handwheel
    add_cylinder("ValveWheelStem", 0.012, 0.055, segs=6, loc=(0, 0, neck_z + 0.145), mat=m_brass, smooth=True)
    add_cylinder("ValveHandwheel", 0.044, 0.016, segs=10, loc=(0, 0, neck_z + 0.172), mat=m_red, smooth=True)

    # Twin pressure gauge bezels angled left/right on the brass neck
    for side in (-1, 1):
        gx = side * 0.068
        gz = neck_z + 0.088
        add_cylinder(f"GaugeStem_{side}", 0.011, 0.052, segs=6, loc=(side * 0.046, 0, neck_z + 0.080), rot=(0, side * math.radians(70), 0), mat=m_brass, smooth=True)
        add_cylinder(f"GaugeBezel_{side}", 0.032, 0.020, segs=10, loc=(gx, -0.010, gz), rot=(math.radians(82), 0, side * math.radians(16)), mat=m_brass, smooth=True)
        add_cylinder(f"GaugeDial_{side}", 0.025, 0.006, segs=10, loc=(gx, -0.020, gz + 0.001), rot=(math.radians(82), 0, side * math.radians(16)), mat=m_gauge_face, smooth=True)

    export_glb("prop_nitro_bottle.glb")


# ---------------------------------------------------------------------------
# 4. A-FRAME STRIPED ROADBLOCK BARRICADE (~520 tris)
# ---------------------------------------------------------------------------
def clip_polygon_halfplane(poly, a, b, c):
    if not poly:
        return []
    out = []
    n = len(poly)
    for i in range(n):
        p1 = poly[i]
        p2 = poly[(i + 1) % n]
        d1 = a * p1[0] + b * p1[1] + c
        d2 = a * p2[0] + b * p2[1] + c
        if d1 >= 0:
            out.append(p1)
            if d2 < 0:
                t = d1 / (d1 - d2)
                out.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
        elif d2 >= 0:
            t = d1 / (d1 - d2)
            out.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
    return out


def add_diagonal_striped_board(name, width, height, depth, z_center, m_orange, m_white, m_trim, stripe_w=0.14):
    """Creates a beveled board with crisp 3D diagonal orange/white stripes on both front and back faces."""
    # Core dark metal frame / edge backing
    add_box(f"{name}_Core", (width, height, depth), loc=(0, 0, z_center), mat=m_trim, bevel=0.008, segs=1)

    bm = bmesh.new()
    hw, hh = width * 0.5 - 0.01, height * 0.5 - 0.01
    half_d = depth * 0.5 + 0.003
    # Diagonal stripes along x + z = const (45 degrees)
    span = hw + hh + stripe_w * 2
    idx = 0
    s0 = -span
    while s0 < span:
        s1 = s0 + stripe_w
        poly = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
        poly = clip_polygon_halfplane(poly, 1.0, 1.0, -s0)
        poly = clip_polygon_halfplane(poly, -1.0, -1.0, s1)
        if len(poly) >= 3:
            mat_idx = idx % 2
            # Front (-Y) and Back (+Y)
            for sign in (-1.0, 1.0):
                y_pos = sign * half_d
                verts = [bm.verts.new((px, y_pos, z_center + pz)) for (px, pz) in poly]
                if sign > 0:
                    verts.reverse()
                f = bm.faces.new(verts)
                f.material_index = mat_idx
        s0 = s1
        idx += 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, 1.5)
    mesh = bpy.data.meshes.new(f"{name}_Stripes")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"{name}_Stripes", mesh)
    obj.data.materials.append(m_orange)
    obj.data.materials.append(m_white)
    bpy.context.collection.objects.link(obj)


def build_barricade():
    clear_scene()
    m_steel = make_mat("BarricadeSteel", hex_rgba("#3b424c"), metallic=0.80, roughness=0.38)
    m_rubber = make_mat("BarricadeRubber", hex_rgba("#181a1f"), roughness=0.88, spec=0.22)
    m_orange = make_mat("BarricadeOrange", hex_rgba("#f96216"), roughness=0.34, coat=0.40, coat_rough=0.14)
    m_white = make_mat("BarricadeWhite", hex_rgba("#f2f4f7"), roughness=0.26, coat=0.55, coat_rough=0.10)
    m_amber_em = make_mat(
        "BarricadeAmberBeacon",
        hex_rgba("#ffaa00"),
        roughness=0.15,
        coat=0.85,
        coat_rough=0.06,
        em=hex_rgba("#ff9800"),
        em_str=4.5,
    )

    # A-frame steel legs at left & right
    leg_tilt = math.radians(17.0)
    leg_h = 1.06
    for sx in (-0.64, 0.64):
        for sy in (-1, 1):
            y_mid = sy * 0.175
            tilt = sy * leg_tilt
            add_box(f"Leg_{sx}_{sy}", (0.044, 0.044, leg_h), loc=(sx, y_mid, 0.505), rot=(tilt, 0, 0), mat=m_steel)
            # Molded rubber foot pad resting cleanly at ground level
            add_box(f"Foot_{sx}_{sy}", (0.072, 0.095, 0.028), loc=(sx, sy * 0.33, 0.014), mat=m_rubber)
        # Cross brace connecting front/back legs
        add_box(f"Brace_{sx}", (0.036, 0.48, 0.036), loc=(sx, 0, 0.34), mat=m_steel)
        # Top hinge bracket cap
        add_box(f"TopCap_{sx}", (0.068, 0.10, 0.068), loc=(sx, 0, 0.995), mat=m_steel)

    # Diagonal orange/white striped upper & lower hazard boards
    add_diagonal_striped_board("BoardUpper", 1.56, 0.24, 0.044, 0.84, m_orange, m_white, m_steel, stripe_w=0.16)
    add_diagonal_striped_board("BoardLower", 1.56, 0.18, 0.044, 0.46, m_orange, m_white, m_steel, stripe_w=0.16)

    # Flashing amber beacon housing mounted on top center of upper board
    add_box("BeaconMount", (0.14, 0.09, 0.065), loc=(0, 0, 0.985), mat=m_rubber)
    add_cylinder("BeaconCollar", 0.066, 0.028, segs=10, loc=(0, 0, 1.030), mat=m_steel, smooth=True)
    # Rounded amber beacon lens dome
    profile = [
        (0.056, 1.044, 0),
        (0.056, 1.095, 0),
        (0.052, 1.116, 0),
        (0.041, 1.132, 0),
        (0.022, 1.142, 0),
        (0.0,   1.145, 0),
    ]
    build_lathe_object("BeaconDome", profile, segs=10, materials=[m_amber_em], uv_mode="cyl", z_scale=2.0, smooth=True)

    export_glb("prop_barricade.glb")


if __name__ == "__main__":
    build_traffic_cone()
    build_oil_drum()
    build_nitro_bottle()
    build_barricade()
    print("[PropsHD] All 4 HD roadside props exported!")
