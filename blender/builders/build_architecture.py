"""
Back To The Race — Pure-Color PBR Architecture & Track Props Builder (Blender 4.0)
Clean pure-color Principled BSDF materials (ZERO embedded PNG textures — Three.js
binds C99-synthesized PBR normal/roughness maps cleanly at runtime!).
  - tunnel_portal.glb   (Brutalist twin-fan railway tunnel w/ 3D beveled yellow/charcoal hazard bars!)
  - town_building.glb   (European corner building w/ 3D striped red/white café awning & ribbed shutter!)
  - barrier_jersey.glb  (True sloped beveled concrete Jersey barrier)
  - rock_cliff_a.glb    (Sculpted angular cleaved limestone/granite boulder w/ strata vertex colors)
  - ramp_flat.glb       (Steel-framed motorsport jump ramp w/ 3D beveled hazard rails)
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix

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


def make_mat(name, color=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.6,
             coat=0.0, coat_rough=0.1, em=None, em_str=0.0, spec=0.45):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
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


def box_uv(bm, scale=0.25):
    uv_l = bm.loops.layers.uv.new("UVMap")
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


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.04, segs=2, uv_scale=0.25, smooth=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    box_uv(bm, uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    if bevel > 0:
        bpy.context.view_layer.objects.active = obj
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = segs
        m.limit_method = "ANGLE"
        m.angle_limit = math.radians(32)
        bpy.ops.object.modifier_apply(modifier=m.name)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    if mat:
        obj.data.materials.append(mat)
    return obj


def clip_polygon_halfplane(poly, a, b, c):
    """Clips a 2D polygon [(u,v), ...] to half-plane a*u + b*v + c >= 0."""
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


def add_clipped_hazard_bars(name, width, height, depth, loc, rot, mat_yellow, mat_dark,
                            stripe_period=1.05, slope=1.0, bar_thickness=0.055, bevel=0.018):
    """
    Builds a crisp architectural hazard panel with actual 3D alternating yellow &
    dark-charcoal beveled diagonal stripe bars cleanly clipped inside (width x height).
    Panel faces -Y in local space (matching traffic-facing portal/ramps).
    """
    parent = bpy.data.objects.new(name, None)
    parent.location = loc
    parent.rotation_euler = rot
    bpy.context.collection.objects.link(parent)

    # Dark charcoal core backing slab
    backing = add_box(f"{name}_Back", (width, depth, height), (0, 0, 0), mat=mat_dark, bevel=0.025, segs=1, uv_scale=0.35)
    backing.parent = parent

    # Build clipped diagonal polygon strips across [-hw, hw] x [-hh, hh]
    hw, hh = width * 0.5, height * 0.5
    rect = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    # Diagonal coordinate d = u + slope * v
    d_min = -hw - abs(slope) * hh - stripe_period
    d_max = hw + abs(slope) * hh + stripe_period

    bm = bmesh.new()
    idx = 0
    d0 = d_min
    while d0 < d_max:
        d1 = d0 + stripe_period * 0.50
        # Only place raised yellow bars on alternating bands (dark backing shows between them)
        if idx % 2 == 0:
            poly = clip_polygon_halfplane(rect, 1.0, slope, -d0)
            poly = clip_polygon_halfplane(poly, -1.0, -slope, d1)
            if len(poly) >= 3:
                # Extrude on front face (-Y side) slightly raised so beveled edges catch sunlight
                y_back = -depth * 0.5 + 0.005
                y_front = -depth * 0.5 - bar_thickness
                v_back = [bm.verts.new(Vector((u, y_back, v))) for (u, v) in poly]
                v_front = [bm.verts.new(Vector((u, y_front, v))) for (u, v) in poly]
                bm.faces.new(v_front)
                bm.faces.new(list(reversed(v_back)))
                m = len(poly)
                for k in range(m):
                    kn = (k + 1) % m
                    bm.faces.new((v_back[k], v_back[kn], v_front[kn], v_front[k]))
        d0 += stripe_period * 0.50
        idx += 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, 0.4)
    mesh = bpy.data.meshes.new(f"{name}_Bars")
    bm.to_mesh(mesh)
    bm.free()
    bars = bpy.data.objects.new(f"{name}_Bars", mesh)
    bars.parent = parent
    bpy.context.collection.objects.link(bars)
    if bevel > 0:
        bpy.context.view_layer.objects.active = bars
        bmod = bars.modifiers.new("Bevel", "BEVEL")
        bmod.width = bevel
        bmod.segments = 1
        bmod.limit_method = "ANGLE"
        bmod.angle_limit = math.radians(32)
        bpy.ops.object.modifier_apply(modifier=bmod.name)
    bars.data.materials.append(mat_yellow)
    return parent


def export_glb(filename):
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
    print(f"[Arch] Exported {path} ({os.path.getsize(path):,} bytes)")


# ---------------------------------------------------------------------------
# 1. TWIN-FAN BRUTALIST RAILWAY TUNNEL PORTAL
# ---------------------------------------------------------------------------
def build_tunnel_portal():
    clear_scene()
    m_conc = make_mat("TunnelConcrete", hex_rgba("#8e8b82"), roughness=0.88, spec=0.28)
    m_haz = make_mat("HazardStripe", hex_rgba("#eab308"), roughness=0.40, coat=0.35, coat_rough=0.18)
    m_dark = make_mat("FanHousing", hex_rgba("#1b1f24"), metallic=0.82, roughness=0.38)
    m_blade = make_mat("FanBlade", hex_rgba("#58606a"), metallic=0.88, roughness=0.28)
    m_lamp = make_mat("TunnelLamp", hex_rgba("#ffe4a8"), em=hex_rgba("#ffdf94"), em_str=5.2)

    # Thick tunnel concrete side walls & top headwall (road opening: X in [-12, +12], Z in [0, 9.6])
    for sx in (-1, 1):
        add_box(f"SideWall_{sx}", (5.2, 46.0, 18.5), (sx * 14.6, 20.0, 9.25), mat=m_conc, bevel=0.14, uv_scale=0.14)
        # Actual 3D alternating yellow & dark-charcoal beveled hazard pillar cheeks!
        add_clipped_hazard_bars(
            f"HazardCheek_{sx}",
            width=1.65, height=9.7, depth=0.78,
            loc=(sx * 12.1, -2.75, 4.85),
            rot=(0, 0, 0),
            mat_yellow=m_haz, mat_dark=m_dark,
            stripe_period=1.22, slope=sx * 0.95, bar_thickness=0.065, bevel=0.022,
        )
        # Brutalist concrete pilasters & outer tapered buttress wing walls
        add_box(f"Pilaster_{sx}", (1.3, 1.4, 10.6), (sx * 13.7, -2.6, 5.3), mat=m_conc, bevel=0.08, uv_scale=0.18)
        add_box(f"Buttress_{sx}", (4.2, 7.5, 13.0), (sx * 17.5, -1.5, 6.5), rot=(0, 0, sx * -0.25), mat=m_conc, bevel=0.15, uv_scale=0.16)

    # Massive upper concrete lintel beam housing twin giant ventilation fans + cornice drip cap
    add_box("UpperHeader", (34.4, 8.2, 9.5), (0, 0.8, 14.2), mat=m_conc, bevel=0.18, uv_scale=0.12)
    add_box("HeaderCornice", (35.2, 9.0, 0.9), (0, 0.6, 19.1), mat=m_conc, bevel=0.12, uv_scale=0.12)
    # Recessed lower lintel beam edge bar
    add_clipped_hazard_bars(
        "HazardHeaderBar",
        width=22.4, height=0.85, depth=0.42,
        loc=(0, -3.22, 9.65),
        rot=(0, 0, 0),
        mat_yellow=m_haz, mat_dark=m_dark,
        stripe_period=1.6, slope=0.95, bar_thickness=0.055, bevel=0.018,
    )

    # Dark interior tunnel barrel roof ceiling & overhead warm lights
    add_box("TunnelRoof", (34.0, 44.0, 2.4), (0, 22.0, 10.6), mat=m_dark, bevel=0.08, uv_scale=0.12)
    for y_l in (4, 14, 24, 34):
        for x_l in (-5.5, 5.5):
            add_box(f"Lamp_{x_l}_{y_l}", (1.4, 2.2, 0.24), (x_l, y_l, 9.3), mat=m_lamp, bevel=0.02)

    # Twin giant recessed ventilation fan cowlings + rotating 7-blade turbine hubs (exact TunnelFan_L / TunnelFan_R!)
    for (lbl, fx) in (("TunnelFan_L", -5.8), ("TunnelFan_R", 5.8)):
        bpy.ops.mesh.primitive_torus_add(
            major_segments=32, minor_segments=12, major_radius=3.25, minor_radius=0.58,
            location=(fx, -3.15, 14.1), rotation=(math.radians(90), 0, 0)
        )
        shroud = bpy.context.active_object
        shroud.name = f"Shroud_{lbl}"
        shroud.data.materials.append(m_dark)
        for p in shroud.data.polygons:
            p.use_smooth = True

        # Dark backing disc behind blades
        bm_b = bmesh.new()
        bmesh.ops.create_cone(
            bm_b, cap_ends=True, segments=28, radius1=3.2, radius2=3.2, depth=0.3,
            matrix=Matrix.Rotation(math.radians(90), 4, "X")
        )
        mb = bpy.data.meshes.new(f"Back_{lbl}")
        bm_b.to_mesh(mb)
        bm_b.free()
        ob = bpy.data.objects.new(f"Back_{lbl}", mb)
        ob.location = (fx, -2.55, 14.1)
        ob.data.materials.append(m_dark)
        bpy.context.collection.objects.link(ob)

        # Parent pivot for live rotation in Three.js!
        pivot = bpy.data.objects.new(lbl, None)
        pivot.location = (fx, -3.05, 14.1)
        bpy.context.collection.objects.link(pivot)

        bm_h = bmesh.new()
        bmesh.ops.create_cone(
            bm_h, cap_ends=True, segments=16, radius1=0.72, radius2=0.50, depth=0.70,
            matrix=Matrix.Rotation(math.radians(90), 4, "X")
        )
        mh = bpy.data.meshes.new(f"Hub_{lbl}")
        bm_h.to_mesh(mh)
        bm_h.free()
        oh = bpy.data.objects.new(f"Hub_{lbl}", mh)
        oh.parent = pivot
        oh.data.materials.append(m_blade)
        for p in oh.data.polygons:
            p.use_smooth = True
        bpy.context.collection.objects.link(oh)

        for bi in range(7):
            ang = (bi / 7.0) * math.pi * 2.0
            blade = add_box(
                f"Blade_{lbl}_{bi}", (0.78, 0.14, 2.55),
                loc=(math.sin(ang) * 1.65, 0.0, math.cos(ang) * 1.65),
                rot=(0, ang, math.radians(26)),
                mat=m_blade, bevel=0.025, smooth=True
            )
            blade.parent = pivot

    export_glb("tunnel_portal.glb")


# ---------------------------------------------------------------------------
# 2. EUROPEAN TOWN BUILDING (3D Striped Cafe Awning, Ribbed Shutter, Balconies)
# ---------------------------------------------------------------------------
def build_3d_cafe_awning(center, width, depth, mat_red, mat_white, mat_iron, n_stripes=12):
    """Builds a sculpted 3D striped red & white bistro awning with ridged fabric folds & front valance."""
    parent = bpy.data.objects.new("CafeAwningGroup", None)
    parent.location = center
    bpy.context.collection.objects.link(parent)

    stripe_w = width / n_stripes
    slope_ang = math.radians(24)
    valance_h = 0.34
    front_y = -depth * 0.5 * math.cos(slope_ang)
    front_z = -depth * 0.5 * math.sin(slope_ang) - valance_h * 0.5

    for i in range(n_stripes):
        x = -width * 0.5 + (i + 0.5) * stripe_w
        mat = mat_red if (i % 2 == 0) else mat_white
        # Gently arched fabric ridge strip sloping forward
        strip = add_box(
            f"AwningStrip_{i}", (stripe_w * 0.99, depth, 0.11),
            loc=(x, 0.0, 0.0),
            rot=(slope_ang, 0, 0),
            mat=mat, bevel=0.028, segs=2, uv_scale=0.6, smooth=True
        )
        strip.parent = parent
        # Hanging front valance flap matching the alternating red/white stripe
        flap = add_box(
            f"AwningValance_{i}", (stripe_w * 0.99, 0.08, valance_h),
            loc=(x, front_y, front_z),
            rot=(0, 0, 0),
            mat=mat, bevel=0.022, segs=2, uv_scale=0.6, smooth=True
        )
        flap.parent = parent

    # Side wrought-iron mounting arms
    for sx in (-1, 1):
        arm = add_box(
            f"AwningArm_{sx}", (0.07, depth * 0.85, 0.08),
            loc=(sx * (width * 0.5 - 0.12), 0.15, -0.32),
            rot=(math.radians(-12), 0, 0),
            mat=mat_iron, bevel=0.01, segs=1
        )
        arm.parent = parent


def build_town_building():
    clear_scene()
    m_stucco = make_mat("StuccoWall", hex_rgba("#ded0b6"), roughness=0.86, spec=0.24)
    m_roof = make_mat("TerracottaRoof", hex_rgba("#b85836"), roughness=0.78, spec=0.30)
    m_awning_red = make_mat("CafeAwning", hex_rgba("#b92622"), roughness=0.80, spec=0.20)
    m_awning_white = make_mat("CafeAwningWhite", hex_rgba("#f1ebe0"), roughness=0.82, spec=0.18)
    m_shutter = make_mat("CorrugatedShutter", hex_rgba("#6e757e"), metallic=0.74, roughness=0.40)
    m_glass = make_mat("WinGlass", hex_rgba("#16293d"), metallic=0.88, roughness=0.07, coat=0.9, coat_rough=0.03)
    m_trim = make_mat("StoneTrim", hex_rgba("#cbc1ae"), roughness=0.84, spec=0.26)
    m_iron = make_mat("WroughtIron", hex_rgba("#1f2226"), metallic=0.82, roughness=0.44)

    # Main 3-story corner block
    add_box("FacadeMain", (14.0, 11.5, 13.8), (0, 0, 6.9), mat=m_stucco, bevel=0.08, uv_scale=0.18)
    # Stone ground plinth, corner quoins & floor cornice ledges
    add_box("PlinthBase", (14.3, 11.8, 0.72), (0, 0, 0.36), mat=m_trim, bevel=0.04)
    for cz in (4.5, 9.0, 13.85):
        add_box(f"Cornice_{cz}", (14.7, 12.2, 0.42), (0, 0, cz), mat=m_trim, bevel=0.05)

    # Ground-floor recessed corrugated steel garage shutter with actual 3D horizontal ribs
    add_box("ShutterFrame", (4.7, 0.30, 3.62), (-3.8, -5.78, 1.92), mat=m_trim, bevel=0.03)
    add_box("GarageShutter", (4.35, 0.22, 3.38), (-3.8, -5.80, 1.90), mat=m_shutter, bevel=0.015)
    for slat_i in range(14):
        sz = 0.38 + slat_i * 0.23
        add_box(f"ShutterRib_{slat_i}", (4.30, 0.08, 0.11), (-3.8, -5.92, sz), mat=m_shutter, bevel=0.018, segs=1, smooth=True)

    # Ground-floor storefront glass + dark wrought-iron mullions + 3D striped red/white café awning
    add_box("StoreWindow", (5.4, 0.22, 3.0), (2.8, -5.78, 2.0), mat=m_glass, bevel=0.02)
    for mx in (1.0, 2.8, 4.6):
        add_box(f"StoreMullion_{mx}", (0.10, 0.28, 3.08), (mx, -5.80, 2.0), mat=m_iron, bevel=0.01, segs=1)
    build_3d_cafe_awning((2.8, -6.78, 3.62), width=6.24, depth=2.30, mat_red=m_awning_red, mat_white=m_awning_white, mat_iron=m_iron, n_stripes=12)

    # Upper-floor recessed windows w/ stone sills, mullions & real wrought-iron baluster balconies
    for fz in (6.5, 11.1):
        for wx in (-4.4, -1.5, 1.5, 4.4):
            add_box(f"Win_{fz}_{wx}", (1.55, 0.24, 2.35), (wx, -5.78, fz), mat=m_glass, bevel=0.02)
            add_box(f"WinMullV_{fz}_{wx}", (0.07, 0.28, 2.35), (wx, -5.80, fz), mat=m_trim, bevel=0.01, segs=1)
            add_box(f"WinMullH_{fz}_{wx}", (1.55, 0.28, 0.07), (wx, -5.80, fz + 0.15), mat=m_trim, bevel=0.01, segs=1)
            add_box(f"Sill_{fz}_{wx}", (1.92, 0.42, 0.22), (wx, -5.88, fz - 1.24), mat=m_trim, bevel=0.03)
            add_box(f"Lintel_{fz}_{wx}", (1.92, 0.38, 0.22), (wx, -5.86, fz + 1.25), mat=m_trim, bevel=0.03)
            if fz == 6.5 and wx in (-1.5, 4.4):
                add_box(f"BalcFloor_{wx}", (2.25, 1.15, 0.18), (wx, -6.32, fz - 1.25), mat=m_trim, bevel=0.025)
                add_box(f"BalcTopRail_{wx}", (2.25, 0.09, 0.08), (wx, -6.84, fz - 0.28), mat=m_iron, bevel=0.01, segs=1)
                add_box(f"BalcBotRail_{wx}", (2.25, 0.09, 0.07), (wx, -6.84, fz - 1.10), mat=m_iron, bevel=0.01, segs=1)
                for bi in range(9):
                    bx = wx - 1.04 + bi * 0.26
                    add_box(f"BalcBar_{wx}_{bi}", (0.055, 0.055, 0.84), (bx, -6.84, fz - 0.69), mat=m_iron, bevel=0.008, segs=1)

    # Sloped terracotta roof + ridge cap
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, segments=4, radius1=10.6, radius2=2.8, depth=2.8,
        matrix=Matrix.Rotation(math.radians(45), 4, "Z")
    )
    box_uv(bm, 0.22)
    mr = bpy.data.meshes.new("TerracottaRoof")
    bm.to_mesh(mr)
    bm.free()
    orr = bpy.data.objects.new("TerracottaRoof", mr)
    orr.location = (0, 0, 15.25)
    orr.scale = (0.98, 0.84, 1.0)
    orr.data.materials.append(m_roof)
    bpy.context.collection.objects.link(orr)
    add_box("RoofCap", (4.0, 3.4, 0.34), (0, 0, 16.72), mat=m_roof, bevel=0.06, segs=2)

    export_glb("town_building.glb")


# ---------------------------------------------------------------------------
# 3. JERSEY BARRIER, ROCK BOULDER & STEEL JUMP RAMP
# ---------------------------------------------------------------------------
def build_props():
    # Jersey Barrier (true beveled sloped concrete profile — zero PNG!)
    clear_scene()
    m_conc = make_mat("BarrierConc", hex_rgba("#a8a49c"), roughness=0.86, spec=0.25)
    m_haz = make_mat("HazardStripe", hex_rgba("#eab308"), roughness=0.42, coat=0.30, coat_rough=0.20)
    m_dark = make_mat("FanHousing", hex_rgba("#1e2226"), metallic=0.35, roughness=0.60)

    # True trapezoidal Jersey safety barrier cross-section extruded along X
    profile_yz = [
        (-0.42, 0.0), (0.42, 0.0),
        (0.42, 0.14), (0.28, 0.38), (0.16, 1.18),
        (-0.16, 1.18), (-0.28, 0.38), (-0.42, 0.14),
    ]
    bm = bmesh.new()
    hw = 2.1
    v_l = [bm.verts.new(Vector((-hw, y, z))) for (y, z) in profile_yz]
    v_r = [bm.verts.new(Vector((hw, y, z))) for (y, z) in profile_yz]
    bm.faces.new(list(reversed(v_l)))
    bm.faces.new(v_r)
    m = len(profile_yz)
    for i in range(m):
        inext = (i + 1) % m
        bm.faces.new((v_l[i], v_l[inext], v_r[inext], v_r[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, 0.35)
    mb = bpy.data.meshes.new("JerseyBody")
    bm.to_mesh(mb)
    bm.free()
    ob = bpy.data.objects.new("JerseyBody", mb)
    ob.data.materials.append(m_conc)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bmod = ob.modifiers.new("Bevel", "BEVEL")
    bmod.width = 0.035
    bmod.segments = 2
    bmod.limit_method = "ANGLE"
    bmod.angle_limit = math.radians(30)
    bpy.ops.object.modifier_apply(modifier=bmod.name)

    # Clean beveled recessed racing accent band along front/back upper face
    for sy in (-1, 1):
        add_box(f"BarrierAccent_{sy}", (3.65, 0.04, 0.16), (0, sy * 0.215, 0.88), rot=(sy * math.radians(-8.5), 0, 0), mat=m_haz, bevel=0.012, segs=1)
        add_box(f"BarrierSubAccent_{sy}", (3.65, 0.04, 0.09), (0, sy * 0.242, 0.68), rot=(sy * math.radians(-8.5), 0, 0), mat=m_dark, bevel=0.008, segs=1)

    export_glb("barrier_jersey.glb")

    # Sculpted Angular Fractured Cliff Boulder (pure limestone color + strata vertex colors!)
    clear_scene()
    rng = random.Random(404)
    m_rock = make_mat("CliffRock", hex_rgba("#8a8376"), roughness=0.90, spec=0.22)
    nt = m_rock.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=2.6)
    col_layer = bm.verts.layers.float_color.new("Color")
    c_crevice = Vector(hex_rgba("#46423c")[:3])
    c_mid = Vector(hex_rgba("#7f786b")[:3])
    c_sun = Vector(hex_rgba("#a8a090")[:3])
    for v in bm.verts:
        p = v.co
        strata = math.sin(p.z * 2.2 + p.x * 0.4) * 0.28
        cleave = math.sin(p.x * 0.9) * math.cos(p.z * 0.85) * 0.55 + math.sin(p.y * 1.4) * 0.42
        v.co *= (0.85 + cleave * 0.30 + strata * 0.12 + rng.uniform(-0.07, 0.07))
        v.co.z *= 0.72
        # Subtle limestone strata & top-vs-underside vertex color
        t_up = max(0.0, min(1.0, (v.co.z + 1.8) / 3.6))
        t_str = 0.5 + 0.5 * math.sin(v.co.z * 3.1 + v.co.x * 0.7)
        t = max(0.0, min(1.0, t_up * 0.65 + t_str * 0.35))
        if t < 0.5:
            c = c_crevice * (1.0 - t * 2.0) + c_mid * (t * 2.0)
        else:
            c = c_mid * (1.0 - (t - 0.5) * 2.0) + c_sun * ((t - 0.5) * 2.0)
        v[col_layer] = (c.x, c.y, c.z, 1.0)
    box_uv(bm, 0.28)
    mr = bpy.data.meshes.new("CliffRock")
    bm.to_mesh(mr)
    bm.free()
    if "Color" in mr.color_attributes:
        mr.color_attributes.active_color = mr.color_attributes["Color"]
        mr.color_attributes.render_color_index = list(mr.color_attributes.keys()).index("Color")
    orock = bpy.data.objects.new("CliffRock", mr)
    orock.data.materials.append(m_rock)
    bpy.context.collection.objects.link(orock)
    export_glb("rock_cliff_a.glb")

    # Steel Jump Ramp (facing -Y -> +Z in glTF) with actual 3D beveled yellow/charcoal rails!
    clear_scene()
    m_steel = make_mat("RampSteel", hex_rgba("#3e454e"), metallic=0.84, roughness=0.38)
    m_haz = make_mat("HazardStripe", hex_rgba("#eab308"), roughness=0.40, coat=0.35, coat_rough=0.18)
    m_dark = make_mat("FanHousing", hex_rgba("#1b1f24"), metallic=0.72, roughness=0.42)

    bm = bmesh.new()
    w = 2.6
    ln = 6.2
    h = 2.3
    verts = [
        bm.verts.new((-w, -ln, 0)), bm.verts.new((w, -ln, 0)),
        bm.verts.new((w, ln, 0)), bm.verts.new((-w, ln, 0)),
        bm.verts.new((-w, -ln, h)), bm.verts.new((w, -ln, h)),
    ]
    bm.faces.new((verts[0], verts[1], verts[2], verts[3]))
    bm.faces.new((verts[4], verts[5], verts[1], verts[0]))
    bm.faces.new((verts[3], verts[2], verts[5], verts[4]))
    bm.faces.new((verts[0], verts[3], verts[4]))
    bm.faces.new((verts[2], verts[1], verts[5]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, 0.2)
    mramp = bpy.data.meshes.new("RampWedge")
    bm.to_mesh(mramp)
    bm.free()
    oramp = bpy.data.objects.new("RampWedge", mramp)
    oramp.data.materials.append(m_steel)
    bpy.context.collection.objects.link(oramp)

    ramp_ang = math.atan2(h, ln * 2.0)
    rail_len = math.hypot(ln * 2.0, h)
    # 3D beveled traction ribs across ramp deck
    for ri in range(10):
        t = (ri + 0.5) / 10.0
        ry = ln - t * (ln * 2.0)
        rz = t * h + 0.015
        add_box(f"RampRib_{ri}", (w * 1.92, 0.14, 0.035), (0, ry, rz), rot=(ramp_ang, 0, 0), mat=m_dark, bevel=0.008, segs=1)

    # Side rails with actual alternating yellow & dark-charcoal beveled hazard blocks
    for sx in (-2.62, 2.62):
        add_box(f"RailBase_{sx}", (0.22, rail_len, 0.28), (sx, 0, h * 0.52), rot=(ramp_ang, 0, 0), mat=m_dark, bevel=0.02, segs=1)
        n_segs = 11
        seg_l = rail_len / n_segs
        for si in range(n_segs):
            if si % 2 == 0:
                offset = -rail_len * 0.5 + (si + 0.5) * seg_l
                sy = math.cos(ramp_ang) * offset
                sz = h * 0.52 + math.sin(ramp_ang) * offset
                add_box(
                    f"RailStripe_{sx}_{si}", (0.27, seg_l * 0.90, 0.24),
                    (sx, sy, sz + 0.03),
                    rot=(ramp_ang, 0, 0),
                    mat=m_haz, bevel=0.02, segs=1
                )

    export_glb("ramp_flat.glb")


if __name__ == "__main__":
    build_tunnel_portal()
    build_town_building()
    build_props()
    print("[Arch] All pure-color PBR architectural & track props exported!")
