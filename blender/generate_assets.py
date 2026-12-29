"""
Back To The Race — Realistic Blender 4.0 Asset Generator
Builds realistic automotive and Mediterranean coastal motorsport .glb assets from scratch:
  - hypercar.glb       (Realistic European mid-engine hypercar)
  - traffic_sedan.glb  (Sculpted modern European sedan for highway traffic)
  - race_gantry.glb    (Steel truss start/finish & checkpoint highway gantry)
  - coastal_villa.glb  (Sunlit Mediterranean stucco & terracotta villa)
Run with:
  blender --background --python blender/generate_assets.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "models"))
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.5,
             emission_color=None, emission_strength=0.0, alpha=1.0, coat=0.0, coat_rough=0.05):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if emission_color is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def finalize_obj(obj, mat=None, smooth=True, bevel_width=0.0, bevel_segments=2):
    bpy.context.view_layer.update()
    if bevel_width > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel_width
        mod.segments = bevel_segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(30.0)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if obj.type == "MESH":
        for poly in obj.data.polygons:
            poly.use_smooth = smooth
    if mat is not None:
        if len(obj.data.materials) == 0:
            obj.data.materials.append(mat)
        else:
            obj.data.materials[0] = mat
    return obj


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.02, segs=2, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    return finalize_obj(obj, mat=mat, smooth=smooth, bevel_width=bevel, bevel_segments=segs)


def add_loft(name, profiles, mat, bevel=0.025, segs=2):
    """Creates a smooth closed loft along Y. Each profile is list of (x, z) or (y, pts)."""
    bm = bmesh.new()
    rings = []
    for (y, pts_xz) in profiles:
        rings.append([bm.verts.new(Vector((px, y, pz))) for (px, pz) in pts_xz])
    n_ring = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finalize_obj(obj, mat=mat, smooth=True, bevel_width=bevel, bevel_segments=segs)


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    print(f"[Blender] Exported {path} ({os.path.getsize(path):,} bytes)")


# ---------------------------------------------------------------------------
# 1. REALISTIC EUROPEAN MID-ENGINE HYPERCAR (Facing -Y in Blender -> +Z in glTF)
# ---------------------------------------------------------------------------
def build_hypercar():
    clear_scene()
    m_body = make_mat("CarBody", (0.76, 0.08, 0.07, 1.0), metallic=0.72, roughness=0.14, coat=1.0, coat_rough=0.04)
    m_carbon = make_mat("CarbonFiber", (0.045, 0.048, 0.052, 1.0), metallic=0.25, roughness=0.32, coat=0.7, coat_rough=0.08)
    m_matte = make_mat("MatteTrim", (0.06, 0.065, 0.07, 1.0), metallic=0.15, roughness=0.68)
    m_glass = make_mat("CanopyGlass", (0.03, 0.045, 0.06, 1.0), metallic=0.92, roughness=0.04, alpha=0.86, coat=1.0, coat_rough=0.02)
    m_head = make_mat("Headlight", (0.98, 0.98, 1.0, 1.0), metallic=0.0, roughness=0.05,
                      emission_color=(1.0, 0.98, 0.95, 1.0), emission_strength=4.5)
    m_drl = make_mat("DRL", (0.96, 0.97, 1.0, 1.0), metallic=0.0, roughness=0.08,
                     emission_color=(1.0, 1.0, 1.0, 1.0), emission_strength=3.0)
    m_tail = make_mat("Taillight", (0.92, 0.04, 0.04, 1.0), metallic=0.0, roughness=0.08,
                      emission_color=(1.0, 0.05, 0.04, 1.0), emission_strength=3.8)
    m_metal = make_mat("Titanium", (0.72, 0.74, 0.78, 1.0), metallic=0.96, roughness=0.20)
    m_interior = make_mat("Interior", (0.09, 0.085, 0.08, 1.0), metallic=0.05, roughness=0.78)
    m_stripe = make_mat("RaceStripe", (0.94, 0.94, 0.95, 1.0), metallic=0.35, roughness=0.18, coat=0.9, coat_rough=0.04)

    # 10-point sleek Italian/French hypercar fuselage cross-section
    def ring(wb, wm, wt, zb, zm, zt, hood_dip=0.0):
        return [
            (0.0, zb),
            (wb, zb + 0.02),
            (wm, zm),
            (wm * 0.96, zt - 0.05),
            (wt, zt),
            (0.0, zt + 0.035 - hood_dip),
            (-wt, zt),
            (-wm * 0.96, zt - 0.05),
            (-wm, zm),
            (-wb, zb + 0.02),
        ]

    profiles = [
        (-2.36, ring(0.68, 0.76, 0.56, 0.16, 0.30, 0.42, 0.02)),
        (-2.12, ring(0.86, 0.93, 0.76, 0.15, 0.39, 0.54, 0.03)),
        (-1.62, ring(0.96, 1.03, 0.88, 0.15, 0.48, 0.68, 0.04)),
        (-1.08, ring(0.95, 1.01, 0.84, 0.15, 0.51, 0.76, 0.02)),
        (-0.58, ring(0.94, 0.98, 0.79, 0.15, 0.53, 0.79, 0.0)),
        (0.22,  ring(0.96, 1.01, 0.80, 0.15, 0.56, 0.82, 0.0)),
        (0.98,  ring(1.01, 1.08, 0.90, 0.16, 0.59, 0.85, 0.0)),
        (1.56,  ring(1.00, 1.06, 0.87, 0.18, 0.59, 0.83, 0.01)),
        (2.06,  ring(0.91, 0.96, 0.78, 0.23, 0.56, 0.77, 0.02)),
        (2.30,  ring(0.80, 0.84, 0.68, 0.27, 0.52, 0.70, 0.02)),
    ]
    add_loft("ChassisBody", profiles, m_body, bevel=0.024, segs=3)

    # Subtle twin racing center stripes over nose & roof
    add_box("CenterStripeL", (0.14, 1.68, 0.015), (-0.11, -1.32, 0.71), rot=(math.radians(-10.5), 0, 0), mat=m_stripe, bevel=0.003)
    add_box("CenterStripeR", (0.14, 1.68, 0.015), (0.11, -1.32, 0.71), rot=(math.radians(-10.5), 0, 0), mat=m_stripe, bevel=0.003)

    # Teardrop cockpit greenhouse glass
    def canopy_ring(wb, wt, zb, zt):
        return [
            (0.0, zb),
            (wb, zb),
            (wt, zt),
            (0.0, zt + 0.045),
            (-wt, zt),
            (-wb, zb),
        ]

    canopy_profiles = [
        (-0.92, canopy_ring(0.68, 0.61, 0.74, 0.82)),
        (-0.46, canopy_ring(0.73, 0.56, 0.78, 1.13)),
        (0.04,  canopy_ring(0.72, 0.53, 0.80, 1.20)),
        (0.56,  canopy_ring(0.68, 0.49, 0.81, 1.14)),
        (1.24,  canopy_ring(0.56, 0.40, 0.81, 0.87)),
    ]
    add_loft("CanopyGlass", canopy_profiles, m_glass, bevel=0.02, segs=3)

    # Painted roof panel & A-pillars
    add_box("RoofCap", (0.96, 0.92, 0.065), (0, 0.08, 1.21), rot=(math.radians(3), 0, 0), mat=m_carbon, bevel=0.018)
    for sx in (-1, 1):
        add_box(f"APillar_{sx}", (0.07, 0.78, 0.06), (sx * 0.62, -0.58, 0.98), rot=(math.radians(-35), 0, sx * 0.14), mat=m_carbon, bevel=0.008)
        # Sculpted wing mirrors
        add_box(f"MirrorArm_{sx}", (0.20, 0.055, 0.035), (sx * 0.88, -0.60, 0.83), rot=(0, sx * -0.22, 0), mat=m_carbon, bevel=0.008)
        add_box(f"MirrorHead_{sx}", (0.19, 0.14, 0.078), (sx * 1.00, -0.56, 0.86), mat=m_body, bevel=0.016)
        # Front carbon aero canards & side air intakes
        add_box(f"FrontSplitterFin_{sx}", (0.04, 0.34, 0.16), (sx * 0.97, -2.18, 0.21), mat=m_carbon, bevel=0.006)
        add_box(f"SideSkirt_{sx}", (0.15, 2.08, 0.075), (sx * 1.01, -0.02, 0.16), mat=m_carbon, bevel=0.014)
        add_box(f"SideIntake_{sx}", (0.10, 0.62, 0.28), (sx * 0.99, 0.54, 0.52), mat=m_matte, bevel=0.012)
        add_box(f"IntakeBlade_{sx}", (0.12, 0.54, 0.04), (sx * 1.02, 0.52, 0.52), mat=m_body, bevel=0.008)
        # Sculpted fender arches
        for wy in (-1.36, 1.38):
            add_box(f"WheelArch_{sx}_{wy}", (0.14, 0.84, 0.17), (sx * 1.02, wy, 0.62), mat=m_body, bevel=0.035)

    # Interior buckets & dashboard
    for sx in (-0.31, 0.31):
        add_box(f"SeatBase_{sx}", (0.40, 0.46, 0.13), (sx, 0.12, 0.72), mat=m_interior, bevel=0.02)
        add_box(f"SeatBack_{sx}", (0.37, 0.14, 0.46), (sx, 0.36, 0.92), rot=(math.radians(18), 0, 0), mat=m_interior, bevel=0.02)
    add_box("Dashboard", (1.22, 0.38, 0.18), (0, -0.52, 0.82), mat=m_interior, bevel=0.025)

    # Front splitter & deep intake grille mesh
    add_box("FrontSplitter", (1.96, 0.48, 0.045), (0, -2.22, 0.15), mat=m_carbon, bevel=0.012)
    add_box("FrontGrille", (1.38, 0.14, 0.20), (0, -2.31, 0.27), mat=m_matte, bevel=0.015)

    # Rear engine deck louvers (visible V12 bay slats)
    for i in range(5):
        ly = 0.88 + i * 0.20
        lz = 0.96 - i * 0.042
        add_box(f"EngineLouver_{i}", (0.94 - i * 0.06, 0.13, 0.028), (0, ly, lz), rot=(math.radians(16), 0, 0), mat=m_carbon, bevel=0.005)

    # Aggressive rear diffuser & 6 vertical aero strakes
    add_box("RearDiffuser", (1.72, 0.36, 0.22), (0, 2.22, 0.23), rot=(math.radians(14), 0, 0), mat=m_carbon, bevel=0.015)
    for dx in (-0.72, -0.45, -0.18, 0.18, 0.45, 0.72):
        add_box(f"DiffStrake_{dx}", (0.028, 0.34, 0.21), (dx, 2.28, 0.21), mat=m_carbon, bevel=0.005)

    # Quad brushed titanium exhaust tips
    for ex in (-0.50, -0.34, 0.34, 0.50):
        bm_e = bmesh.new()
        bmesh.ops.create_cone(bm_e, cap_ends=True, cap_tris=False, segments=18, radius1=0.056, radius2=0.056, depth=0.22,
                              matrix=Matrix.Rotation(math.radians(90), 4, "X"))
        me = bpy.data.meshes.new(f"Exhaust_{ex}")
        bm_e.to_mesh(me)
        bm_e.free()
        eo = bpy.data.objects.new(f"Exhaust_{ex}", me)
        eo.location = (ex, 2.27, 0.32)
        bpy.context.collection.objects.link(eo)
        finalize_obj(eo, mat=m_metal, smooth=True)

    # Active Carbon GT Rear Wing (clean motorsport silhouette — NO glowing strip!)
    for sx in (-0.42, 0.42):
        add_box(f"WingPylon_{sx}", (0.042, 0.26, 0.42), (sx, 2.04, 0.93), rot=(math.radians(16), 0, 0), mat=m_carbon, bevel=0.008)
    add_box("WingBlade", (2.06, 0.40, 0.048), (0, 2.16, 1.12), rot=(math.radians(8), 0, 0), mat=m_carbon, bevel=0.012)
    for sx in (-1.03, 1.03):
        add_box(f"WingEndplate_{sx}", (0.036, 0.54, 0.28), (sx, 2.17, 1.08), mat=m_body, bevel=0.01)

    # Realistic recessed LED headlights & crisp white DRL eyebrows
    for sx in (-1, 1):
        add_box(f"HeadlightHousing_{sx}", (0.46, 0.20, 0.075), (sx * 0.65, -2.14, 0.45), rot=(math.radians(12), sx * -0.18, sx * -0.22), mat=m_matte, bevel=0.01)
        add_box(f"Headlight_{sx}", (0.38, 0.14, 0.045), (sx * 0.65, -2.17, 0.45), rot=(math.radians(12), sx * -0.18, sx * -0.22), mat=m_head, bevel=0.006)
        add_box(f"DRL_{sx}", (0.32, 0.05, 0.02), (sx * 0.63, -2.25, 0.36), rot=(0, 0, sx * -0.16), mat=m_drl, bevel=0.004)

    # Full-width motorsport LED taillight bar + quad rear signature housings
    add_box("TailHousing", (1.76, 0.10, 0.12), (0, 2.25, 0.63), mat=m_matte, bevel=0.012)
    add_box("TaillightBar", (1.66, 0.08, 0.045), (0, 2.285, 0.63), mat=m_tail, bevel=0.008)
    for sx in (-0.64, 0.64):
        add_box(f"TailPod_{sx}", (0.34, 0.09, 0.095), (sx, 2.29, 0.63), mat=m_tail, bevel=0.014)

    export_glb("hypercar.glb")


# ---------------------------------------------------------------------------
# 2. SCULPTED MODERN EUROPEAN TRAFFIC SEDAN
# ---------------------------------------------------------------------------
def build_traffic_sedan():
    clear_scene()
    m_body = make_mat("SedanBody", (0.82, 0.84, 0.86, 1.0), metallic=0.62, roughness=0.22, coat=0.9, coat_rough=0.05)
    m_glass = make_mat("SedanGlass", (0.04, 0.06, 0.08, 1.0), metallic=0.9, roughness=0.06, coat=1.0)
    m_trim = make_mat("SedanTrim", (0.08, 0.085, 0.09, 1.0), metallic=0.2, roughness=0.6)
    m_head = make_mat("SedanHead", (1.0, 0.98, 0.92, 1.0), emission_color=(1.0, 0.98, 0.92, 1.0), emission_strength=3.0)
    m_tail = make_mat("SedanTail", (0.95, 0.06, 0.06, 1.0), emission_color=(0.95, 0.06, 0.06, 1.0), emission_strength=2.5)
    m_wheel = make_mat("SedanTire", (0.06, 0.06, 0.065, 1.0), roughness=0.82)
    m_rim = make_mat("SedanRim", (0.76, 0.78, 0.80, 1.0), metallic=0.92, roughness=0.22)

    def sring(w, zb, zt):
        return [
            (0.0, zb), (w, zb + 0.02), (w * 1.02, (zb + zt) * 0.5),
            (w * 0.92, zt), (0.0, zt + 0.02), (-w * 0.92, zt),
            (-w * 1.02, (zb + zt) * 0.5), (-w, zb + 0.02),
        ]

    profiles = [
        (-2.22, sring(0.76, 0.24, 0.62)),
        (-1.82, sring(0.88, 0.22, 0.76)),
        (-1.05, sring(0.92, 0.22, 0.84)),
        (1.05,  sring(0.92, 0.22, 0.88)),
        (1.88,  sring(0.88, 0.24, 0.84)),
        (2.20,  sring(0.78, 0.28, 0.74)),
    ]
    add_loft("SedanBody", profiles, m_body, bevel=0.03, segs=2)

    cabin_profiles = [
        (-0.98, sring(0.76, 0.82, 0.88)),
        (-0.46, sring(0.74, 0.84, 1.38)),
        (0.62,  sring(0.73, 0.86, 1.40)),
        (1.38,  sring(0.76, 0.86, 0.92)),
    ]
    add_loft("SedanCabin", cabin_profiles, m_glass, bevel=0.03, segs=2)
    add_box("SedanRoof", (1.28, 1.18, 0.07), (0, 0.08, 1.42), mat=m_body, bevel=0.02)
    add_box("SedanGrille", (1.10, 0.08, 0.22), (0, -2.20, 0.42), mat=m_trim, bevel=0.01)

    for sx in (-1, 1):
        add_box(f"SHead_{sx}", (0.34, 0.12, 0.09), (sx * 0.62, -2.14, 0.56), mat=m_head, bevel=0.01)
        add_box(f"STail_{sx}", (0.42, 0.12, 0.09), (sx * 0.58, 2.15, 0.64), mat=m_tail, bevel=0.01)
        for wy in (-1.34, 1.34):
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.33, radius2=0.33, depth=0.24,
                                  matrix=Matrix.Rotation(math.radians(90), 4, "Y"))
            me = bpy.data.meshes.new(f"STire_{sx}_{wy}")
            bm.to_mesh(me)
            bm.free()
            to = bpy.data.objects.new(f"STire_{sx}_{wy}", me)
            to.location = (sx * 0.84, wy, 0.33)
            bpy.context.collection.objects.link(to)
            finalize_obj(to, mat=m_wheel, smooth=True)

            bmr = bmesh.new()
            bmesh.ops.create_cone(bmr, cap_ends=True, segments=12, radius1=0.21, radius2=0.21, depth=0.26,
                                  matrix=Matrix.Rotation(math.radians(90), 4, "Y"))
            mer = bpy.data.meshes.new(f"SRim_{sx}_{wy}")
            bmr.to_mesh(mer)
            bmr.free()
            ro = bpy.data.objects.new(f"SRim_{sx}_{wy}", mer)
            ro.location = (sx * 0.84, wy, 0.33)
            bpy.context.collection.objects.link(ro)
            finalize_obj(ro, mat=m_rim, smooth=True)

    export_glb("traffic_sedan.glb")


# ---------------------------------------------------------------------------
# 3. EUROPEAN STEEL-TRUSS START / CHECKPOINT HIGHWAY GANTRY
# ---------------------------------------------------------------------------
def build_race_gantry():
    clear_scene()
    m_steel = make_mat("GantrySteel", (0.76, 0.78, 0.81, 1.0), metallic=0.88, roughness=0.32)
    m_concrete = make_mat("GantryConcrete", (0.58, 0.57, 0.54, 1.0), roughness=0.85)
    m_red = make_mat("GantryRed", (0.86, 0.12, 0.10, 1.0), metallic=0.35, roughness=0.35)
    m_dark = make_mat("GantryDark", (0.12, 0.13, 0.15, 1.0), metallic=0.5, roughness=0.45)

    for sx in (-1, 1):
        add_box(f"ConcreteBase_{sx}", (2.1, 2.1, 1.6), (sx * 12.6, 0, 0.8), mat=m_concrete, bevel=0.08)
        add_box(f"TowerFront_{sx}", (0.65, 0.65, 9.6), (sx * 12.6, -0.55, 6.2), mat=m_steel, bevel=0.04)
        add_box(f"TowerBack_{sx}", (0.65, 0.65, 9.6), (sx * 12.6, 0.55, 6.2), mat=m_steel, bevel=0.04)
        add_box(f"TowerAccent_{sx}", (0.72, 1.35, 1.6), (sx * 12.6, 0, 8.8), mat=m_red, bevel=0.03)
        for z in (3.0, 5.2, 7.4):
            add_box(f"Brace_{sx}_{z}", (0.55, 1.25, 0.25), (sx * 12.6, 0, z), mat=m_steel, bevel=0.02)

    # Overhead truss span
    add_box("SpanTop", (26.6, 0.45, 0.45), (0, 0, 11.2), mat=m_steel, bevel=0.03)
    add_box("SpanBot", (26.6, 0.45, 0.45), (0, 0, 9.6), mat=m_steel, bevel=0.03)
    for x in range(-10, 11, 2):
        add_box(f"Vert_{x}", (0.22, 0.28, 1.6), (x, 0, 10.4), mat=m_steel, bevel=0.01)
    # Center timing signboard frame
    add_box("BannerFrame", (16.5, 0.35, 1.95), (0, -0.45, 10.35), mat=m_dark, bevel=0.04)
    add_box("BannerStripeL", (2.2, 0.40, 1.95), (-9.3, -0.45, 10.35), mat=m_red, bevel=0.03)
    add_box("BannerStripeR", (2.2, 0.40, 1.95), (9.3, -0.45, 10.35), mat=m_red, bevel=0.03)

    export_glb("race_gantry.glb")


# ---------------------------------------------------------------------------
# 4. SUNLIT MEDITERRANEAN COASTAL VILLA
# ---------------------------------------------------------------------------
def build_coastal_villa():
    clear_scene()
    m_stucco = make_mat("VillaStucco", (0.90, 0.85, 0.76, 1.0), roughness=0.88)
    m_stone = make_mat("VillaStone", (0.62, 0.58, 0.51, 1.0), roughness=0.92)
    m_roof = make_mat("TerracottaRoof", (0.68, 0.29, 0.17, 1.0), roughness=0.80)
    m_glass = make_mat("VillaGlass", (0.08, 0.15, 0.22, 1.0), metallic=0.85, roughness=0.08)
    m_wood = make_mat("VillaWood", (0.30, 0.20, 0.12, 1.0), roughness=0.78)

    # Stone foundation plinth
    add_box("Foundation", (13.6, 10.4, 2.2), (0, 0, 1.1), mat=m_stone, bevel=0.08)
    # Main stucco ground floor
    add_box("MainFloor", (12.6, 9.4, 4.2), (0, 0, 4.3), mat=m_stucco, bevel=0.08)
    # Upper wing
    add_box("UpperWing", (8.2, 8.2, 3.8), (-1.8, -0.2, 8.2), mat=m_stucco, bevel=0.08)
    # Terrace balustrade
    add_box("BalconyRail", (4.2, 8.8, 0.95), (4.2, 0, 6.85), mat=m_stone, bevel=0.04)

    # Pitched terracotta hip roofs
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=7.2, radius2=1.4, depth=2.3,
                          matrix=Matrix.Rotation(math.radians(45), 4, "Z"))
    me = bpy.data.meshes.new("MainRoof")
    bm.to_mesh(me)
    bm.free()
    ro = bpy.data.objects.new("MainRoof", me)
    ro.location = (-1.8, -0.2, 11.2)
    ro.scale = (0.95, 0.95, 1.0)
    bpy.context.collection.objects.link(ro)
    finalize_obj(ro, mat=m_roof, smooth=False)

    add_box("LowerEave", (5.2, 9.8, 0.45), (4.2, 0, 6.45), mat=m_roof, bevel=0.05)

    # Windows with dark timber frames
    for wx in (-4.0, -1.6, 0.8, 3.6):
        add_box(f"WinG_{wx}", (1.55, 0.25, 2.0), (wx, -4.68, 4.4), mat=m_glass, bevel=0.02)
        add_box(f"ShutterGL_{wx}", (0.35, 0.28, 2.1), (wx - 0.95, -4.70, 4.4), mat=m_wood, bevel=0.01)
        add_box(f"ShutterGR_{wx}", (0.35, 0.28, 2.1), (wx + 0.95, -4.70, 4.4), mat=m_wood, bevel=0.01)
    for wx in (-4.0, -1.8, 0.4):
        add_box(f"WinU_{wx}", (1.45, 0.25, 1.85), (wx, -4.28, 8.3), mat=m_glass, bevel=0.02)

    export_glb("coastal_villa.glb")


if __name__ == "__main__":
    build_hypercar()
    build_traffic_sedan()
    build_race_gantry()
    build_coastal_villa()
    print("[Blender] All Back To The Race realistic assets exported!")
