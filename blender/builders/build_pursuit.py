"""
Back To The Race — Pure-Color PBR Pursuit & World Models Builder (Blender 4.0)
Builds 4 optimized GLB assets with ZERO embedded PNG textures (Three.js binds
C99-synthesized PBR normal/roughness maps or uses vertex colors at runtime!).
All directional assets face -Y in Blender -> +Z in glTF (export_yup=True).
Exports:
  - car_police_interceptor.glb  (Dual-tone widebody interceptor w/ bullbar, lightbar, antennas)
  - prison_compound.glb         (Sector-4 Detention Compound w/ sliding PrisonGate & watchtowers)
  - bush_stealth_cluster.glb    (7.6m wide Mediterranean hideout thicket w/ COLOR_0 foliage)
  - service_bay.glb             (Open drive-through motorsport pit/repair gantry)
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


def hex_to_linear(h):
    h = h.lstrip("#")
    return Vector((
        srgb_ch_to_linear(int(h[0:2], 16) / 255.0),
        srgb_ch_to_linear(int(h[2:4], 16) / 255.0),
        srgb_ch_to_linear(int(h[4:6], 16) / 255.0),
    ))


def hex_rgba(h, alpha=1.0):
    v = hex_to_linear(h)
    return (v.x, v.y, v.z, alpha)


def lerp_vec(a, b, t):
    t = max(0.0, min(1.0, t))
    return a * (1.0 - t) + b * t


def make_mat(name, color=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.5,
             coat=0.0, coat_rough=0.05, emission=None, em_str=0.0, alpha=1.0,
             spec=0.5, double_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    if double_sided:
        mat.use_backface_culling = False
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
    if emission is not None and em_str > 0:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = em_str
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def make_foliage_mat(name="BushFoliage"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.74
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.16
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def auto_box_uv(bm, scale=1.0):
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                lp[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                lp[uv_layer].uv = (co.x * scale, co.z * scale)


def finalize(obj, mat=None, subsurf=0, bevel=0.0, segs=1, smooth=True):
    bpy.context.view_layer.objects.active = obj
    if bevel > 0:
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = segs
        m.limit_method = "ANGLE"
        m.angle_limit = math.radians(28)
        bpy.ops.object.modifier_apply(modifier=m.name)
    if subsurf > 0:
        s = obj.modifiers.new("Subsurf", "SUBSURF")
        s.levels = subsurf
        s.render_levels = subsurf
        bpy.ops.object.modifier_apply(modifier=s.name)
    for p in obj.data.polygons:
        p.use_smooth = smooth
    if mat is not None:
        if len(obj.data.materials) == 0:
            obj.data.materials.append(mat)
        else:
            obj.data.materials[0] = mat
    return obj


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.015,
            segs=1, uv_scale=1.0, smooth=True, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    auto_box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if parent is not None:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return finalize(obj, mat=mat, bevel=bevel, segs=segs, smooth=smooth)


def add_cyl(name, r1, r2, depth, segs=16, loc=(0, 0, 0), rot=(0, 0, 0),
            mat=None, uv_scale=1.0, smooth=True, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    auto_box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if parent is not None:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return finalize(obj, mat=mat, smooth=smooth)


def add_loft(name, profiles, mat, subsurf=2, uv_scale=1.6, close_ends=True):
    bm = bmesh.new()
    rings = []
    for (y, pts_xz) in profiles:
        rings.append([bm.verts.new(Vector((px, y, pz))) for (px, pz) in pts_xz])
    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n):
            jn = (j + 1) % n
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    if close_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    auto_box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finalize(obj, mat=mat, subsurf=subsurf, smooth=True)


def merge_boxes_to_mesh(name, boxes, mat, uv_scale=0.25, smooth=False, parent=None, bevel=0.0):
    """Combines multiple (size, loc, rot) box specs into one efficient mesh object."""
    bm = bmesh.new()
    for (size, loc, rot) in boxes:
        m_scale = Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        m_rot = Matrix.Identity(4)
        if rot[2]:
            m_rot = Matrix.Rotation(rot[2], 4, "Z") @ m_rot
        if rot[1]:
            m_rot = Matrix.Rotation(rot[1], 4, "Y") @ m_rot
        if rot[0]:
            m_rot = Matrix.Rotation(rot[0], 4, "X") @ m_rot
        m_trans = Matrix.Translation(loc)
        bmesh.ops.create_cube(bm, size=1.0, matrix=m_trans @ m_rot @ m_scale)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    auto_box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    if parent is not None:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return finalize(obj, mat=mat, bevel=bevel, segs=1, smooth=smooth)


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
    print(f"[Pursuit] Exported {path} ({os.path.getsize(path):,} bytes)")


def ring12(wb, wm, wt, zb, zm, zt, crown=0.03):
    return [
        (0.0, zb),
        (wb * 0.66, zb),
        (wb, zb + 0.03),
        (wm, zm - 0.04),
        (wm * 1.01, zm + 0.06),
        (wt, zt - 0.03),
        (0.0, zt + crown),
        (-wt, zt - 0.03),
        (-wm * 1.01, zm + 0.06),
        (-wm, zm - 0.04),
        (-wb, zb + 0.03),
        (-wb * 0.66, zb),
    ]


# ---------------------------------------------------------------------------
# 1. POLICE INTERCEPTOR (car_police_interceptor.glb)
# ---------------------------------------------------------------------------
def add_interceptor_wheel(label, x_side, y_axle, tire_r, tire_w, mats):
    bm_w = bmesh.new()
    bmesh.ops.create_cone(
        bm_w, cap_ends=True, segments=18,
        radius1=tire_r + 0.085, radius2=tire_r + 0.085, depth=tire_w + 0.14,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y"),
    )
    auto_box_uv(bm_w, 1.0)
    mw = bpy.data.meshes.new(f"Well_{label}")
    bm_w.to_mesh(mw)
    bm_w.free()
    ow = bpy.data.objects.new(f"Well_{label}", mw)
    ow.location = (x_side * 0.79, y_axle, tire_r + 0.01)
    bpy.context.collection.objects.link(ow)
    finalize(ow, mat=mats["well"], smooth=True)

    parent = bpy.data.objects.new(f"Wheel_{label}", None)
    parent.location = (x_side * 0.93, y_axle, tire_r)
    bpy.context.collection.objects.link(parent)

    bm_t = bmesh.new()
    bmesh.ops.create_cone(
        bm_t, cap_ends=True, segments=24,
        radius1=tire_r, radius2=tire_r, depth=tire_w,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y"),
    )
    auto_box_uv(bm_t, 2.0)
    mt = bpy.data.meshes.new(f"Tire_{label}")
    bm_t.to_mesh(mt)
    bm_t.free()
    ot = bpy.data.objects.new(f"Tire_{label}", mt)
    ot.parent = parent
    bpy.context.collection.objects.link(ot)
    finalize(ot, mat=mats["tire"], bevel=0.042, segs=2, smooth=True)

    bm_r = bmesh.new()
    bmesh.ops.create_cone(
        bm_r, cap_ends=True, segments=20,
        radius1=tire_r * 0.69, radius2=tire_r * 0.69, depth=tire_w + 0.016,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y"),
    )
    auto_box_uv(bm_r, 2.0)
    mr = bpy.data.meshes.new(f"RimBarrel_{label}")
    bm_r.to_mesh(mr)
    bm_r.free()
    orr = bpy.data.objects.new(f"RimBarrel_{label}", mr)
    orr.parent = parent
    bpy.context.collection.objects.link(orr)
    finalize(orr, mat=mats["rim_dark"], smooth=True)

    # Merged 5-twin-spoke aggressive forged pursuit wheel face
    face_x = x_side * (tire_w * 0.5 + 0.008)
    spoke_len = tire_r * 0.61
    spoke_mid = tire_r * 0.355
    spoke_specs = []
    for k in range(5):
        base_a = (k / 5.0) * math.pi * 2.0
        for split in (-0.17, 0.17):
            a = base_a + split
            spoke_specs.append((
                (0.032, 0.036, spoke_len),
                (face_x, math.sin(a) * spoke_mid, math.cos(a) * spoke_mid),
                (-a, 0.0, 0.0),
            ))
    merge_boxes_to_mesh(f"Spokes_{label}", spoke_specs, mats["rim_alloy"], uv_scale=2.0, smooth=True, parent=parent, bevel=0.005)

    # Center-lock hub nut
    add_cyl(
        f"CenterLock_{label}", 0.068, 0.056, tire_w + 0.044, segs=12,
        rot=(0.0, math.radians(90), 0.0), mat=mats["caliper"], parent=parent,
    )

    # Ceramic BrakeRotor disc (exact naming for Three.js brake heat glow!)
    bm_d = bmesh.new()
    bmesh.ops.create_cone(
        bm_d, cap_ends=True, segments=24,
        radius1=tire_r * 0.58, radius2=tire_r * 0.58, depth=0.038,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y"),
    )
    uv_l = bm_d.loops.layers.uv.new("UVMap")
    for f in bm_d.faces:
        for lp in f.loops:
            lp[uv_l].uv = (lp.vert.co.y / (tire_r * 1.18) + 0.5, lp.vert.co.z / (tire_r * 1.18) + 0.5)
    md = bpy.data.meshes.new(f"BrakeRotor_{label}")
    bm_d.to_mesh(md)
    bm_d.free()
    od = bpy.data.objects.new(f"BrakeRotor_{label}", md)
    od.location = (x_side * (tire_w * 0.16), 0.0, 0.0)
    od.parent = parent
    bpy.context.collection.objects.link(od)
    finalize(od, mat=mats["rotor"], smooth=True)

    # Rotor center hat collar
    add_cyl(
        f"RotorHat_{label}", tire_r * 0.25, tire_r * 0.25, 0.056, segs=16,
        loc=(x_side * (tire_w * 0.17), 0.0, 0.0), rot=(0.0, math.radians(90), 0.0),
        mat=mats["rim_dark"], parent=parent,
    )

    # Fixed 6-piston Brembo caliper
    add_box(
        f"Caliper_{label}", (0.095, 0.19, 0.13),
        loc=(x_side * (tire_w * 0.22), -tire_r * 0.42, 0.03),
        mat=mats["caliper"], bevel=0.012, segs=1, parent=parent,
    )


def build_police_interceptor():
    clear_scene()
    mats = {
        "body": make_mat("CarBody", (0.028, 0.031, 0.038, 1.0), metallic=0.68, roughness=0.20, coat=0.95, coat_rough=0.04),
        "white": make_mat("CarBodyWhite", (0.91, 0.92, 0.94, 1.0), metallic=0.10, roughness=0.13, coat=1.0, coat_rough=0.03),
        "carbon": make_mat("CarbonFiber", (0.065, 0.070, 0.078, 1.0), metallic=0.30, roughness=0.26, coat=0.88, coat_rough=0.05),
        "bullbar": make_mat("SteelBullbar", (0.052, 0.056, 0.062, 1.0), metallic=0.82, roughness=0.44),
        "glass": make_mat("CanopyGlass", (0.025, 0.042, 0.068, 1.0), metallic=0.92, roughness=0.03, coat=1.0, coat_rough=0.02, alpha=0.76),
        "well": make_mat("WheelWell", (0.024, 0.025, 0.029, 1.0), metallic=0.05, roughness=0.92, spec=0.18),
        "tire": make_mat("TireRubber", (0.048, 0.050, 0.054, 1.0), metallic=0.0, roughness=0.86, spec=0.22),
        "rim_dark": make_mat("RimDark", (0.08, 0.085, 0.098, 1.0), metallic=0.88, roughness=0.28),
        "rim_alloy": make_mat("RimAlloy", (0.64, 0.67, 0.72, 1.0), metallic=0.94, roughness=0.18),
        "rotor": make_mat("BrakeRotor", (0.56, 0.57, 0.60, 1.0), metallic=0.92, roughness=0.28),
        "caliper": make_mat("Caliper", (0.90, 0.11, 0.08, 1.0), metallic=0.35, roughness=0.22, coat=0.95, coat_rough=0.04),
        "metal": make_mat("Titanium", (0.72, 0.74, 0.78, 1.0), metallic=0.96, roughness=0.20),
        "interior": make_mat("Interior", (0.075, 0.078, 0.085, 1.0), metallic=0.0, roughness=0.78, spec=0.20),
        "head": make_mat("Headlight", (1.0, 0.98, 0.94, 1.0), roughness=0.08, emission=(1.0, 0.98, 0.94, 1.0), em_str=5.6),
        "tail": make_mat("Taillight", (0.98, 0.05, 0.04, 1.0), roughness=0.10, emission=(1.0, 0.06, 0.04, 1.0), em_str=4.5),
        "plate": make_mat("LicensePlate", (0.90, 0.91, 0.94, 1.0), metallic=0.12, roughness=0.30, coat=0.45),
        "light_r": make_mat("LightBar_R", (1.0, 0.06, 0.04, 1.0), roughness=0.08, emission=(1.0, 0.05, 0.04, 1.0), em_str=7.5),
        "light_b": make_mat("LightBar_B", (0.06, 0.38, 1.0, 1.0), roughness=0.08, emission=(0.08, 0.44, 1.0, 1.0), em_str=7.5),
        "light_w": make_mat("LightBarWhite", (0.96, 0.98, 1.0, 1.0), roughness=0.08, emission=(0.95, 0.98, 1.0, 1.0), em_str=2.6),
    }

    # Widebody muscular pursuit interceptor chassis (facing -Y in Blender -> +Z in glTF)
    profiles = [
        (-2.34, ring12(0.80, 0.87, 0.72, 0.19, 0.39, 0.59, 0.02)),
        (-1.90, ring12(0.95, 1.01, 0.88, 0.17, 0.47, 0.70, 0.03)),
        (-1.12, ring12(0.98, 1.05, 0.91, 0.17, 0.54, 0.80, 0.02)),
        (0.28,  ring12(0.98, 1.04, 0.90, 0.17, 0.56, 0.83, 0.02)),
        (1.36,  ring12(1.02, 1.09, 0.94, 0.18, 0.59, 0.85, 0.02)),
        (2.08,  ring12(0.93, 0.98, 0.84, 0.23, 0.56, 0.81, 0.01)),
        (2.32,  ring12(0.83, 0.87, 0.74, 0.27, 0.52, 0.76, 0.00)),
    ]
    add_loft("BodyPaint", profiles, mats["body"], subsurf=2)

    # Dual-tone crisp gloss white door skins curving tightly outside black core (zero z-fighting)
    for sx in (-1, 1):
        door_profs = [
            (-0.76, [(sx * 0.96, 0.24), (sx * 1.042, 0.28), (sx * 1.058, 0.52), (sx * 1.026, 0.71), (sx * 0.92, 0.79), (sx * 0.90, 0.74), (sx * 0.94, 0.52)]),
            (-0.22, [(sx * 0.97, 0.23), (sx * 1.052, 0.28), (sx * 1.064, 0.54), (sx * 1.028, 0.74), (sx * 0.92, 0.81), (sx * 0.90, 0.75), (sx * 0.94, 0.54)]),
            (0.46,  [(sx * 0.97, 0.23), (sx * 1.052, 0.29), (sx * 1.064, 0.55), (sx * 1.032, 0.76), (sx * 0.93, 0.82), (sx * 0.90, 0.76), (sx * 0.94, 0.55)]),
            (0.76,  [(sx * 0.96, 0.24), (sx * 1.048, 0.30), (sx * 1.062, 0.56), (sx * 1.030, 0.76), (sx * 0.93, 0.82), (sx * 0.90, 0.76), (sx * 0.94, 0.56)]),
        ]
        add_loft(f"DoorWhite_{'L' if sx > 0 else 'R'}", door_profs, mats["white"], subsurf=1, uv_scale=1.6)

    # Armored tinted fastback greenhouse + crisp white police roof cap
    canopy = [
        (-0.88, [(0, 0.78), (0.74, 0.78), (0.64, 0.89), (0, 0.93), (-0.64, 0.89), (-0.74, 0.78)]),
        (-0.34, [(0, 0.81), (0.76, 0.81), (0.60, 1.24), (0, 1.29), (-0.60, 1.24), (-0.76, 0.81)]),
        (0.56,  [(0, 0.82), (0.74, 0.82), (0.58, 1.24), (0, 1.29), (-0.58, 1.24), (-0.74, 0.82)]),
        (1.42,  [(0, 0.83), (0.65, 0.83), (0.48, 0.92), (0, 0.96), (-0.48, 0.92), (-0.65, 0.83)]),
    ]
    add_loft("GlassCanopy", canopy, mats["glass"], subsurf=2)
    add_box("RoofWhite", (1.10, 0.94, 0.055), (0.0, 0.11, 1.265), mat=mats["white"], bevel=0.018, segs=2)

    # Recessed aggressive front grille + corner brake ducts + hood extractor louvers
    grille_parts = [
        ((1.06, 0.06, 0.16), (0.0, -2.33, 0.42), (math.radians(-4), 0, 0)),
    ]
    merge_boxes_to_mesh("GrilleRecess", grille_parts, mats["well"], bevel=0.008)
    vane_parts = [
        ((1.10, 0.08, 0.024), (0.0, -2.35, 0.34), (0, 0, 0)),
        ((1.10, 0.08, 0.024), (0.0, -2.35, 0.50), (0, 0, 0)),
        ((1.04, 0.08, 0.018), (0.0, -2.355, 0.39), (0, 0, 0)),
        ((1.04, 0.08, 0.018), (0.0, -2.355, 0.45), (0, 0, 0)),
        ((0.028, 0.085, 0.16), (-0.32, -2.355, 0.42), (0, 0, 0)),
        ((0.028, 0.085, 0.16), (0.0, -2.355, 0.42), (0, 0, 0)),
        ((0.028, 0.085, 0.16), (0.32, -2.355, 0.42), (0, 0, 0)),
        # Front splitter & side rocker blades
        ((2.00, 0.42, 0.048), (0.0, -2.23, 0.16), (0, 0, 0)),
        ((0.15, 2.02, 0.062), (1.03, 0.0, 0.165), (0, 0, 0)),
        ((0.15, 2.02, 0.062), (-1.03, 0.0, 0.165), (0, 0, 0)),
        # Rear diffuser + fins
        ((1.72, 0.32, 0.23), (0.0, 2.22, 0.25), (math.radians(12), 0, 0)),
        ((0.032, 0.28, 0.20), (-0.64, 2.28, 0.23), (0, 0, 0)),
        ((0.032, 0.28, 0.20), (-0.32, 2.28, 0.23), (0, 0, 0)),
        ((0.032, 0.28, 0.20), (0.32, 2.28, 0.23), (0, 0, 0)),
        ((0.032, 0.28, 0.20), (0.64, 2.28, 0.23), (0, 0, 0)),
    ]
    # Hood extractors
    for sx in (-1, 1):
        vane_parts.append(((0.24, 0.46, 0.024), (sx * 0.36, -1.56, 0.775), (math.radians(7.5), 0, sx * -0.09)))
    merge_boxes_to_mesh("AeroCarbon", vane_parts, mats["carbon"], bevel=0.008)

    # Aggressive decklid spoiler (twin stanchions + wide blade + endplates)
    wing_parts = [
        ((0.05, 0.24, 0.28), (-0.48, 2.09, 0.94), (math.radians(14), 0, 0)),
        ((0.05, 0.24, 0.28), (0.48, 2.09, 0.94), (math.radians(14), 0, 0)),
        ((1.92, 0.30, 0.044), (0.0, 2.18, 1.07), (math.radians(8), 0, 0)),
        ((0.032, 0.40, 0.20), (-0.96, 2.18, 1.04), (0, 0, 0)),
        ((0.032, 0.40, 0.20), (0.96, 2.18, 1.04), (0, 0, 0)),
    ]
    merge_boxes_to_mesh("DecklidSpoiler", wing_parts, mats["carbon"], bevel=0.008)

    # Heavy front steel PIT push bullbar (dark matte steel)
    bull_specs = [
        # Two vertical reinforced ram uprights angled forward slightly
        ((0.095, 0.24, 0.56), (-0.44, -2.44, 0.44), (math.radians(-8), 0, 0)),
        ((0.095, 0.24, 0.56), (0.44, -2.44, 0.44), (math.radians(-8), 0, 0)),
        # Thick lower/upper bumper crossbars
        ((0.98, 0.11, 0.09), (0.0, -2.53, 0.28), (0, 0, 0)),
        ((0.98, 0.10, 0.085), (0.0, -2.51, 0.50), (0, 0, 0)),
        ((0.94, 0.08, 0.065), (0.0, -2.48, 0.67), (0, 0, 0)),
        # Recessed inner mounting brackets tying cleanly into front bumper
        ((0.08, 0.24, 0.08), (-0.44, -2.30, 0.32), (0, 0, 0)),
        ((0.08, 0.24, 0.08), (0.44, -2.30, 0.32), (0, 0, 0)),
        ((0.08, 0.22, 0.08), (-0.44, -2.29, 0.54), (0, 0, 0)),
        ((0.08, 0.22, 0.08), (0.44, -2.29, 0.54), (0, 0, 0)),
        # Wrap-around corner headlight brush guards
        ((0.46, 0.065, 0.055), (-0.69, -2.42, 0.64), (0, 0, math.radians(24))),
        ((0.46, 0.065, 0.055), (0.69, -2.42, 0.64), (0, 0, math.radians(-24))),
        ((0.46, 0.065, 0.055), (-0.69, -2.44, 0.37), (0, 0, math.radians(24))),
        ((0.46, 0.065, 0.055), (0.69, -2.44, 0.37), (0, 0, math.radians(-24))),
        ((0.065, 0.075, 0.30), (-0.88, -2.33, 0.50), (0, 0, math.radians(24))),
        ((0.065, 0.075, 0.30), (0.88, -2.33, 0.50), (0, 0, math.radians(-24))),
    ]
    merge_boxes_to_mesh("PushBullbar", bull_specs, mats["bullbar"], bevel=0.010, smooth=True)
    # Matte rubber contact strips along front upright faces
    pad_specs = [
        ((0.075, 0.045, 0.50), (-0.44, -2.56, 0.44), (math.radians(-8), 0, 0)),
        ((0.075, 0.045, 0.50), (0.44, -2.56, 0.44), (math.radians(-8), 0, 0)),
    ]
    merge_boxes_to_mesh("BullbarPads", pad_specs, mats["tire"], bevel=0.008, smooth=True)

    # Roof aero lightbar: separate LightBar_R (red), LightBarWhite (center), LightBar_B (blue)
    lb_base_specs = [
        ((0.12, 0.24, 0.06), (-0.50, -0.02, 1.305), (0, 0, 0)),
        ((0.12, 0.24, 0.06), (0.50, -0.02, 1.305), (0, 0, 0)),
        ((1.22, 0.28, 0.025), (0.0, -0.02, 1.335), (0, 0, 0)),
        ((1.20, 0.26, 0.022), (0.0, -0.02, 1.432), (0, 0, 0)),
        ((0.05, 0.27, 0.088), (-0.61, -0.02, 1.384), (0, 0, 0)),
        ((0.05, 0.27, 0.088), (0.61, -0.02, 1.384), (0, 0, 0)),
    ]
    merge_boxes_to_mesh("LightBarFrame", lb_base_specs, mats["bullbar"], bevel=0.008, smooth=True)
    # Separate named emissive lightbar meshes & materials!
    add_box("LightBar_R", (0.44, 0.25, 0.076), (-0.365, -0.02, 1.384), mat=mats["light_r"], bevel=0.012, segs=1, smooth=True)
    add_box("LightBar_Center", (0.29, 0.24, 0.076), (0.0, -0.02, 1.384), mat=mats["light_w"], bevel=0.010, segs=1, smooth=True)
    add_box("LightBar_B", (0.44, 0.25, 0.076), (0.365, -0.02, 1.384), mat=mats["light_b"], bevel=0.012, segs=1, smooth=True)

    # Rear twin flexible whip antennas + spring coil bases
    for sx, lbl in ((-1, "R"), (1, "L")):
        ax = sx * 0.68
        add_cyl(f"AntBase_{lbl}", 0.032, 0.024, 0.07, segs=10, loc=(ax, 1.84, 0.84), mat=mats["bullbar"])
        add_cyl(
            f"Antenna_{lbl}", 0.011, 0.004, 0.86, segs=8,
            loc=(ax, 1.93, 1.27), rot=(math.radians(-12), 0.0, 0.0), mat=mats["metal"],
        )

    # Quad titanium exhaust tips
    for ex in (-0.54, -0.38, 0.38, 0.54):
        add_cyl(
            f"Exh_{ex}", 0.056, 0.054, 0.22, segs=12,
            loc=(ex, 2.31, 0.31), rot=(math.radians(90), 0.0, 0.0), mat=mats["metal"],
        )

    # Headlights, full-width pursuit taillight blades, mirrors, A-pillar spotlights & seats
    for sx in (-1, 1):
        add_box(f"Headlight_{sx}", (0.40, 0.16, 0.062), (sx * 0.65, -2.25, 0.49), rot=(0, 0, sx * -0.14), mat=mats["head"], bevel=0.01)
        add_box(f"TailBar_{sx}", (0.54, 0.09, 0.068), (sx * 0.54, 2.30, 0.63), mat=mats["tail"], bevel=0.01)
        add_box(f"Mirror_{sx}", (0.19, 0.14, 0.082), (sx * 1.03, -0.54, 0.87), mat=mats["body"], bevel=0.014)
        add_cyl(
            f"Spotlight_{sx}", 0.058, 0.065, 0.12, segs=10,
            loc=(sx * 0.84, -0.68, 0.90), rot=(math.radians(90), 0.0, 0.0), mat=mats["bullbar"],
        )
        add_box(f"Seat_{sx}", (0.42, 0.44, 0.46), (sx * 0.32, 0.15, 0.83), mat=mats["interior"], bevel=0.02)

    # License plate
    add_box("LicensePlateFrame", (0.55, 0.022, 0.145), (0.0, 2.315, 0.52), mat=mats["well"], bevel=0.004, smooth=False)
    add_box("LicensePlate", (0.51, 0.024, 0.118), (0.0, 2.322, 0.52), mat=mats["plate"], bevel=0.002, smooth=False)

    for (lbl, xs, ya) in (("FL", 1, -1.36), ("FR", -1, -1.36), ("RL", 1, 1.36), ("RR", -1, 1.36)):
        add_interceptor_wheel(lbl, xs, ya, 0.365, 0.295, mats)

    export_glb("car_police_interceptor.glb")


# ---------------------------------------------------------------------------
# 2. SECTOR-4 DETENTION COMPOUND (prison_compound.glb)
# ---------------------------------------------------------------------------
def build_prison_compound():
    clear_scene()
    m_conc = make_mat("PrisonConcrete", hex_rgba("#6a6e62"), roughness=0.88, spec=0.22)
    m_conc_dk = make_mat("PrisonConcreteDark", hex_rgba("#484b43"), roughness=0.90, spec=0.20)
    m_yard = make_mat("YardAsphalt", hex_rgba("#2d3033"), roughness=0.86, spec=0.22)
    m_steel = make_mat("GateSteel", hex_rgba("#23272c"), metallic=0.84, roughness=0.38)
    m_line = make_mat("HoldingLine", hex_rgba("#d8a228"), roughness=0.68, spec=0.28)
    m_glass = make_mat("WatchGlass", hex_rgba("#122230"), metallic=0.90, roughness=0.06, coat=0.90, coat_rough=0.03)
    m_beacon = make_mat("BeaconAmber", hex_rgba("#ff9a1f"), roughness=0.14, emission=hex_rgba("#ff9a1f"), em_str=6.5)
    m_flood = make_mat("FloodWhite", hex_rgba("#e8f2ff"), roughness=0.12, emission=hex_rgba("#e2eeff"), em_str=4.8)

    # Dimensions: 46m wide (X in [-23,+23]) x 42m deep (Y in [-21,+21]), main gate faces -Y (+Z in glTF)
    # Main open gate opening: X in [-7, +7] (14m wide!)
    wall_h = 6.2
    wall_t = 1.5

    conc_boxes = [
        # Front perimeter left & right wings (leaving 14m gate opening [-7, +7])
        ((16.0, wall_t, wall_h), (-15.0, -20.25, wall_h * 0.5), (0, 0, 0)),
        ((16.0, wall_t, wall_h), (15.0, -20.25, wall_h * 0.5), (0, 0, 0)),
        # Rear perimeter wall (46m wide)
        ((46.0, wall_t, wall_h), (0.0, 20.25, wall_h * 0.5), (0, 0, 0)),
        # Side perimeter walls
        ((wall_t, 39.0, wall_h), (-22.25, 0.0, wall_h * 0.5), (0, 0, 0)),
        ((wall_t, 39.0, wall_h), (22.25, 0.0, wall_h * 0.5), (0, 0, 0)),
        # Heavy gate portal piers flanking opening
        ((2.2, 2.4, 7.2), (-7.9, -20.25, 3.6), (0, 0, 0)),
        ((2.2, 2.4, 7.2), (7.9, -20.25, 3.6), (0, 0, 0)),
        # Low rear detention intake block (keeps main yard wide open for driving!)
        ((24.0, 6.2, 5.2), (0.0, 16.3, 2.6), (0, 0, 0)),
        ((24.6, 6.8, 0.55), (0.0, 16.3, 5.45), (0, 0, 0)),
    ]
    # Recessed exterior/interior structural support buttresses along perimeter walls
    for bx in (-19.0, -13.0, 13.0, 19.0):
        conc_boxes.append(((1.1, 0.85, 5.6), (bx, -21.25, 2.8), (math.radians(-6), 0, 0)))
    for bx in (-18.0, -11.0, -4.0, 4.0, 11.0, 18.0):
        conc_boxes.append(((1.1, 0.85, 5.6), (bx, 21.25, 2.8), (math.radians(6), 0, 0)))
    for by in (-13.0, -5.0, 3.0, 11.0):
        for sx in (-1, 1):
            conc_boxes.append(((0.85, 1.1, 5.6), (sx * 23.25, by, 2.8), (0, sx * math.radians(6), 0)))
            conc_boxes.append(((0.65, 1.0, 5.4), (sx * 21.25, by, 2.7), (0, sx * math.radians(-5), 0)))

    # Sloped anti-climb cap beams & darker concrete base plinth + watchtower lower shafts
    dark_boxes = [
        # Perimeter coping anti-climb caps
        ((16.4, 2.25, 0.55), (-15.0, -20.25, wall_h + 0.25), (math.radians(10), 0, 0)),
        ((16.4, 2.25, 0.55), (15.0, -20.25, wall_h + 0.25), (math.radians(10), 0, 0)),
        ((46.6, 2.25, 0.55), (0.0, 20.25, wall_h + 0.25), (math.radians(-10), 0, 0)),
        ((2.25, 39.6, 0.55), (-22.25, 0.0, wall_h + 0.25), (0, math.radians(-10), 0)),
        ((2.25, 39.6, 0.55), (22.25, 0.0, wall_h + 0.25), (0, math.radians(10), 0)),
        # Gate lintel concrete/beam cap + side bollards flanking gate piers
        ((2.6, 2.8, 0.50), (-7.9, -20.25, 7.35), (0, 0, 0)),
        ((2.6, 2.8, 0.50), (7.9, -20.25, 7.35), (0, 0, 0)),
        # Rear detention garage recessed roller door lintel/frame
        ((5.8, 0.45, 3.6), (-5.2, 13.05, 1.8), (0, 0, 0)),
        ((5.8, 0.45, 3.6), (5.2, 13.05, 1.8), (0, 0, 0)),
    ]

    # Guard watchtowers flanking front gate corners (-21.0, -19.2) and (+21.0, -19.2)
    steel_boxes = [
        # Overhead steel gate portal header truss bridge (clears 6.8m height!)
        ((16.4, 1.8, 0.85), (0.0, -20.25, 7.15), (0, 0, 0)),
        ((14.6, 0.26, 0.26), (0.0, -21.05, 6.75), (0, 0, 0)),
        ((14.6, 0.26, 0.26), (0.0, -19.45, 6.75), (0, 0, 0)),
        # Floor steel slide track for PrisonGate (spans [-7.6, +21.2])
        ((28.8, 0.36, 0.07), (6.8, -19.25, 0.035), (0, 0, 0)),
        # Top sliding guide bracket beam inside right wing
        ((14.5, 0.22, 0.18), (14.2, -19.12, 5.42), (0, 0, 0)),
    ]
    # Anti-climb angled fence uprights along wall caps
    for fx in (-20, -16, -12, -9.5, 9.5, 12, 16, 20):
        steel_boxes.append(((0.10, 0.10, 1.15), (fx, -20.6, wall_h + 0.92), (math.radians(-22), 0, 0)))
    for fx in (-18, -12, -6, 0, 6, 12, 18):
        steel_boxes.append(((0.10, 0.10, 1.15), (fx, 20.6, wall_h + 0.92), (math.radians(22), 0, 0)))

    glass_boxes = []
    beacon_specs = []
    flood_specs = []
    for sx in (-1, 1):
        tx, ty = sx * 21.0, -19.2
        # Watchtower shaft base & cantilevered deck
        conc_boxes.append(((4.2, 4.2, 7.6), (tx, ty, 3.8), (0, 0, 0)))
        dark_boxes.append(((5.8, 5.8, 0.65), (tx, ty, 7.85), (0, 0, 0)))
        dark_boxes.append(((6.0, 6.0, 0.55), (tx, ty, 10.65), (0, 0, 0)))
        # Corner mullions + guard parapet rails
        for mx in (-2.4, 2.4):
            for my in (-2.4, 2.4):
                steel_boxes.append(((0.22, 0.22, 2.35), (tx + mx, ty + my, 9.28), (0, 0, 0)))
        for side_y in (-2.82, 2.82):
            steel_boxes.append(((5.7, 0.14, 0.14), (tx, ty + side_y, 8.95), (0, 0, 0)))
        for side_x in (-2.82, 2.82):
            steel_boxes.append(((0.14, 5.7, 0.14), (tx + side_x, ty, 8.95), (0, 0, 0)))
        # Wrap-around observation cab glass
        glass_boxes.append(((4.75, 4.75, 2.05), (tx, ty, 9.22), (0, 0, 0)))
        # Roof floodlight pods + mast + glowing amber beacons
        steel_boxes.append(((0.14, 0.14, 1.4), (tx, ty, 11.6), (0, 0, 0)))
        beacon_specs.append((tx, ty, 12.42, 0.32, 0.44))
        flood_specs.append(((0.95, 0.40, 0.38), (tx - sx * 1.4, ty - 2.65, 10.95), (math.radians(-22), 0, 0)))
        flood_specs.append(((0.95, 0.40, 0.38), (tx, ty - 2.75, 10.95), (math.radians(-22), 0, 0)))
        # Gate pier warning beacons
        beacon_specs.append((sx * 7.9, -20.25, 7.82, 0.24, 0.30))

    # Concrete guard bollard curbs flanking gate piers & interior holding lanes
    bollard_locs = [
        (-8.6, -22.2), (-6.8, -22.2), (6.8, -22.2), (8.6, -22.2),
        (-9.4, -17.8), (9.4, -17.8), (-15.5, 11.8), (15.5, 11.8),
    ]
    for (bx, by) in bollard_locs:
        add_cyl(f"Bollard_{bx}_{by}", 0.22, 0.19, 1.15, segs=10, loc=(bx, by, 0.575), mat=m_conc_dk)
        add_cyl(f"BollardTip_{bx}_{by}", 0.20, 0.20, 0.14, segs=10, loc=(bx, by, 1.04), mat=m_line)

    merge_boxes_to_mesh("CompoundWalls", conc_boxes, m_conc, uv_scale=0.14, bevel=0.06)
    merge_boxes_to_mesh("CompoundCaps", dark_boxes, m_conc_dk, uv_scale=0.18, bevel=0.04)
    merge_boxes_to_mesh("CompoundSteel", steel_boxes, m_steel, uv_scale=0.25, bevel=0.02)
    merge_boxes_to_mesh("WatchtowerGlass", glass_boxes, m_glass, uv_scale=0.25, bevel=0.02)
    merge_boxes_to_mesh("TowerFloodlights", flood_specs, m_flood, uv_scale=0.5, bevel=0.03)
    for idx, (bx, by, bz, br, bh) in enumerate(beacon_specs):
        add_cyl(f"BeaconAmber_{idx}", br, br * 0.85, bh, segs=14, loc=(bx, by, bz), mat=m_beacon)

    # Interior yard tarmac slab (flush at z=0.04 so zero z-fighting)
    add_box("YardSlab", (44.0, 39.6, 0.04), (0.0, 0.0, 0.02), mat=m_yard, bevel=0.01, uv_scale=0.08, smooth=False)

    # Flush painted holding bay lines & entry lane guide strips
    line_boxes = []
    # Main gate entry lane guides
    for sx in (-4.8, 4.8):
        line_boxes.append(((0.24, 24.0, 0.02), (sx, -6.5, 0.05), (0, 0, 0)))
    # 4 Holding bay parking stalls flanking courtyard
    for sx in (-1, 1):
        for by in (-9.0, -1.0, 7.0):
            line_boxes.append(((8.2, 0.22, 0.02), (sx * 14.5, by, 0.05), (0, 0, 0)))
        line_boxes.append(((0.22, 16.2, 0.02), (sx * 18.5, -1.0, 0.05), (0, 0, 0)))
    # Cross stop-bar inside gate
    line_boxes.append(((9.8, 0.34, 0.02), (0.0, -15.5, 0.05), (0, 0, 0)))
    merge_boxes_to_mesh("HoldingBayLines", line_boxes, m_line, uv_scale=0.4, smooth=False)

    # Sliding heavy steel-bar gate named EXACTLY PrisonGate (pivot bottom-center at y=-19.25)
    gate_pivot = bpy.data.objects.new("PrisonGate", None)
    gate_pivot.location = (0.0, -19.25, 0.0)
    bpy.context.collection.objects.link(gate_pivot)

    gate_w = 13.8
    gate_h = 5.35
    gate_bars = [
        # Outer frame rails & solid armored lower kick plate
        ((gate_w, 0.24, 0.22), (0.0, 0.0, 0.22), (0, 0, 0)),
        ((gate_w, 0.24, 0.22), (0.0, 0.0, gate_h), (0, 0, 0)),
        ((gate_w, 0.20, 0.16), (0.0, 0.0, 2.90), (0, 0, 0)),
        ((0.26, 0.26, gate_h - 0.10), (-gate_w * 0.5 + 0.13, 0.0, gate_h * 0.5 + 0.06), (0, 0, 0)),
        ((0.26, 0.26, gate_h - 0.10), (gate_w * 0.5 - 0.13, 0.0, gate_h * 0.5 + 0.06), (0, 0, 0)),
        ((0.20, 0.24, gate_h - 0.10), (0.0, 0.0, gate_h * 0.5 + 0.06), (0, 0, 0)),
        # Solid armored kick panel along lower 1.25m
        ((gate_w - 0.30, 0.14, 1.15), (0.0, 0.0, 0.85), (0, 0, 0)),
        # Diagonal brace bars
        ((6.8, 0.10, 0.10), (-3.4, 0.0, 3.4), (0, math.radians(-30), 0)),
        ((6.8, 0.10, 0.10), (3.4, 0.0, 3.4), (0, math.radians(30), 0)),
    ]
    # Heavy vertical security bars spaced ~0.46m across the 13.8m sliding gate
    n_bars = 29
    for bi in range(n_bars):
        bx = -gate_w * 0.5 + 0.36 + bi * ((gate_w - 0.72) / (n_bars - 1))
        if abs(bx) < 0.18:
            continue
        gate_bars.append(((0.075, 0.075, gate_h - 1.38), (bx, 0.0, 3.42), (0, 0, 0)))

    merge_boxes_to_mesh("PrisonGateMesh", gate_bars, m_steel, uv_scale=0.35, parent=gate_pivot, bevel=0.01)
    # Amber caution stripe band along gate mid-rail
    add_box(
        "PrisonGateStripe", (gate_w - 0.40, 0.24, 0.18), (0.0, 0.0, 1.50),
        mat=m_line, bevel=0.01, segs=1, parent=gate_pivot,
    )
    # V-groove bottom roller wheels
    for rx in (-5.6, 0.0, 5.6):
        add_cyl(
            f"GateRoller_{rx}", 0.12, 0.12, 0.14, segs=12,
            loc=(rx, 0.0, 0.12), rot=(math.radians(90), 0.0, 0.0),
            mat=m_conc_dk, parent=gate_pivot,
        )

    export_glb("prison_compound.glb")


# ---------------------------------------------------------------------------
# 3. STEALTH HIDEOUT BUSH CLUSTER (bush_stealth_cluster.glb)
# ---------------------------------------------------------------------------
def basis_from_dir(direction):
    fwd = direction.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(fwd.z) < 0.88 else Vector((1.0, 0.0, 0.0))
    right = fwd.cross(ref).normalized()
    up = right.cross(fwd).normalized()
    return fwd, right, up


def add_branch_tube(bm, points, radii, sides=5):
    rings = []
    n_pts = len(points)
    for i, (pt, rad) in enumerate(zip(points, radii)):
        if i == 0:
            tangent = (points[1] - points[0]).normalized()
        elif i == n_pts - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            tangent = (points[i + 1] - points[i - 1]).normalized()
        ref = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.85 else Vector((0.0, 1.0, 0.0))
        binorm = tangent.cross(ref).normalized()
        norm = binorm.cross(tangent).normalized()
        ring = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0
            ring.append(bm.verts.new(pt + (binorm * math.cos(ang) + norm * math.sin(ang)) * rad))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.smooth = True


def add_leaf_blade(bm, origin, direction, length, width, thickness, arch=0.22, roll=0.0, segs=2, vert_meta=None):
    fwd, right, up = basis_from_dir(direction)
    cr, sr = math.cos(roll), math.sin(roll)
    r_rot = right * cr + up * sr
    u_rot = -right * sr + up * cr

    rings = []
    for i in range(segs):
        t = i / segs
        w_env = math.sin(max(0.10, t) * math.pi * 0.86) ** 0.62
        if i == 0:
            w_env = 0.56
        hw = width * 0.5 * w_env
        th_top = thickness * 0.62 * (1.0 - t * 0.50)
        th_bot = thickness * 0.44 * (1.0 - t * 0.62)
        p_ctr = origin + fwd * (t * length) + u_rot * (-arch * (t * t) * length)
        edge_drop = -0.18 * hw
        v_top = bm.verts.new(p_ctr + u_rot * th_top)
        v_rgt = bm.verts.new(p_ctr + r_rot * hw + u_rot * edge_drop)
        v_bot = bm.verts.new(p_ctr - u_rot * th_bot)
        v_lft = bm.verts.new(p_ctr - r_rot * hw + u_rot * edge_drop)
        rings.append([v_top, v_rgt, v_bot, v_lft])
        if vert_meta is not None:
            vert_meta[v_top] = (t, 1.0)
            vert_meta[v_rgt] = (t, 0.72)
            vert_meta[v_bot] = (t, 0.0)
            vert_meta[v_lft] = (t, 0.72)

    p_tip = origin + fwd * length + u_rot * (-arch * length)
    v_tip = bm.verts.new(p_tip)
    if vert_meta is not None:
        vert_meta[v_tip] = (1.0, 0.90)

    for i in range(segs - 1):
        a, b = rings[i], rings[i + 1]
        for s in range(4):
            sn = (s + 1) % 4
            f = bm.faces.new((a[s], a[sn], b[sn], b[s]))
            f.smooth = True
    last = rings[-1]
    for s in range(4):
        sn = (s + 1) % 4
        f = bm.faces.new((last[s], last[sn], v_tip))
        f.smooth = True
    b0 = rings[0]
    fb = bm.faces.new((b0[3], b0[2], b0[1], b0[0]))
    fb.smooth = True


def add_frond_pad(bm, rng, center, base_dir, length, width, n_blades=4, arch=0.22,
                  thickness=0.14, spread_yaw=1.4, vert_meta=None):
    fwd, right, up = basis_from_dir(base_dir)
    for b in range(n_blades):
        frac = (b / max(1, n_blades - 1)) - 0.5
        yaw = frac * spread_yaw + rng.uniform(-0.14, 0.14)
        pitch = rng.uniform(-0.10, 0.18) + (0.12 if abs(frac) < 0.25 else -0.05)
        cy, sy = math.cos(yaw), math.sin(yaw)
        cp, sp = math.cos(pitch), math.sin(pitch)
        d = (fwd * cy + right * sy) * cp + up * sp
        off = right * (frac * width * 0.22) + up * rng.uniform(-0.04, 0.05)
        add_leaf_blade(
            bm, center + off, d,
            length=length * (1.0 - abs(frac) * 0.24 + rng.uniform(-0.08, 0.08)),
            width=width * (1.0 - abs(frac) * 0.16 + rng.uniform(-0.08, 0.08)),
            thickness=thickness * rng.uniform(0.85, 1.15),
            arch=arch * rng.uniform(0.85, 1.2),
            roll=frac * -0.25 + rng.uniform(-0.14, 0.14),
            segs=2, vert_meta=vert_meta,
        )


def apply_blended_normals(obj, center, up_bias=0.45, blend=0.66):
    mesh = obj.data
    mesh.calc_normals_split()
    custom_normals = []
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            loop = mesh.loops[li]
            p = mesh.vertices[loop.vertex_index].co
            sph = p - center
            sph.z += up_bias * max(1.0, sph.length)
            sph = sph.normalized() if sph.length > 1e-4 else Vector((0, 0, 1))
            geo = loop.normal if loop.normal.length > 1e-4 else sph
            custom_normals.append((sph * blend + geo * (1.0 - blend)).normalized())
    mesh.normals_split_custom_set(custom_normals)


def build_bush_stealth_cluster():
    clear_scene()
    rng = random.Random(303)
    bm_bark = bmesh.new()
    bm_leaf = bmesh.new()
    vert_meta = {}

    # Multi-lobed Mediterranean hideout bush (~7.6m wide x 3.1m tall x 7.2m deep)
    # 5 organic woody root hubs arranged wide enough to engulf a supercar cleanly inside!
    lobes = [
        (Vector((0.0, 0.0, 0.0)), 1.00, 1.95, 2.35),
        (Vector((1.85, -1.35, 0.0)), 0.88, 1.65, 1.85),
        (Vector((-1.90, -1.20, 0.0)), 0.86, 1.60, 1.80),
        (Vector((1.65, 1.45, 0.0)), 0.88, 1.62, 1.85),
        (Vector((-1.75, 1.40, 0.0)), 0.90, 1.68, 1.88),
    ]

    frond_anchors = []
    for li, (lpos, scale, h_max, spread) in enumerate(lobes):
        n_stems = 5 if li == 0 else 4
        for si in range(n_stems):
            ang = (si / n_stems) * math.pi * 2.0 + li * 0.72 + rng.uniform(-0.25, 0.25)
            dx, dy = math.cos(ang), math.sin(ang)
            reach = spread * rng.uniform(0.68, 0.96)
            h_tip = h_max * rng.uniform(0.68, 1.02)
            p0 = lpos + Vector((dx * 0.16, dy * 0.16, -0.18))
            p1 = lpos + Vector((dx * reach * 0.42, dy * reach * 0.42, h_tip * 0.48))
            p2 = lpos + Vector((dx * reach * 0.82, dy * reach * 0.82, h_tip * 0.88))
            add_branch_tube(bm_bark, [p0, p1, p2], [0.11 * scale, 0.068 * scale, 0.032 * scale], sides=5)
            out_dir = Vector((dx, dy, 0.28)).normalized()
            frond_anchors.append((p2, out_dir, scale, 0.95))
            frond_anchors.append((p1 + Vector((0, 0, 0.12)), Vector((dx, dy, 0.56)).normalized(), scale * 0.92, 0.88))

            # Low skirting perimeter twig to conceal car lower sills
            sk_tip = lpos + Vector((dx * reach * 0.98, dy * reach * 0.98, 0.52 + rng.uniform(0.0, 0.28)))
            add_branch_tube(bm_bark, [p1 * 0.65 + p0 * 0.35, sk_tip], [0.052 * scale, 0.022 * scale], sides=4)
            frond_anchors.append((sk_tip, Vector((dx, dy, 0.12)).normalized(), scale * 0.96, 0.82))

    # Build lush layered overlapping 3D frond pads across every stem & skirting perimeter
    for (pt, bdir, sc, dens) in frond_anchors:
        add_frond_pad(
            bm_leaf, rng,
            pt + Vector((rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rng.uniform(-0.12, 0.18))),
            bdir,
            length=rng.uniform(1.15, 1.55) * sc * dens,
            width=rng.uniform(0.68, 0.92) * sc,
            n_blades=rng.randint(3, 4),
            arch=rng.uniform(0.18, 0.32),
            thickness=rng.uniform(0.18, 0.26),
            spread_yaw=rng.uniform(1.45, 1.95),
            vert_meta=vert_meta,
        )

    # Crown apex fronds capping height cleanly ~3.05m
    for k in range(8):
        ang = (k / 8.0) * math.pi * 2.0 + rng.uniform(-0.2, 0.2)
        cpos = Vector((math.cos(ang) * rng.uniform(0.3, 1.35), math.sin(ang) * rng.uniform(0.25, 1.25), 2.05 + rng.uniform(-0.15, 0.22)))
        add_frond_pad(
            bm_leaf, rng, cpos,
            Vector((math.cos(ang) * 0.72, math.sin(ang) * 0.72, 0.68)).normalized(),
            length=rng.uniform(1.05, 1.38), width=rng.uniform(0.64, 0.84),
            n_blades=3, arch=0.22, thickness=0.20, spread_yaw=1.55, vert_meta=vert_meta,
        )

    # Vertex color gradient: dark forest core (#1f3318) -> rich olive (#355022) -> sunlit olive tips (#557432)
    c_core = hex_to_linear("#1f3318")
    c_mid = hex_to_linear("#355022")
    c_tip = hex_to_linear("#557432")
    sun = Vector((0.45, -0.35, 0.82)).normalized()
    col_layer = bm_leaf.verts.layers.float_color.new("Color")
    crown_center = Vector((0.0, 0.0, 1.25))
    for v in bm_leaf.verts:
        p = v.co
        # Clamp bounding footprint gently inside ~3.8m X, ~3.6m Y, ~3.1m Z top
        if p.z < 0.04:
            p.z = 0.04
        rel = Vector((p.x / 3.85, p.y / 3.65, (p.z - 1.25) / 1.90))
        rad_t = min(1.0, rel.length)
        height_t = max(0.0, min(1.0, p.z / 3.05))
        tip_t, ridge_t = vert_meta.get(v, (0.5, 0.5))
        n_dir = (p - crown_center).normalized() if (p - crown_center).length > 1e-4 else Vector((0, 0, 1))
        sun_t = max(0.0, min(1.0, n_dir.dot(sun) * 0.5 + 0.5))
        lit = rad_t * 0.34 + tip_t * 0.28 + ridge_t * 0.16 + height_t * 0.16 + sun_t * 0.16 + rng.uniform(-0.04, 0.04)
        lit = max(0.0, min(1.0, (lit - 0.14) / 0.80))
        col = lerp_vec(c_core, c_mid, lit / 0.52) if lit < 0.52 else lerp_vec(c_mid, c_tip, (lit - 0.52) / 0.48)
        v[col_layer] = (col.x, col.y, col.z, 1.0)

    bmesh.ops.recalc_face_normals(bm_bark, faces=bm_bark.faces)
    m_bark = bpy.data.meshes.new("BushBark")
    bm_bark.to_mesh(m_bark)
    bm_bark.free()
    for p in m_bark.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new("BushBark", m_bark)
    ob.data.materials.append(make_mat("BarkMat", hex_rgba("#3b291c"), roughness=0.90, spec=0.16))
    bpy.context.collection.objects.link(ob)

    bmesh.ops.recalc_face_normals(bm_leaf, faces=bm_leaf.faces)
    m_leaf = bpy.data.meshes.new("BushFoliage")
    bm_leaf.to_mesh(m_leaf)
    bm_leaf.free()
    for p in m_leaf.polygons:
        p.use_smooth = True
    if "Color" in m_leaf.color_attributes:
        m_leaf.color_attributes.active_color = m_leaf.color_attributes["Color"]
        m_leaf.color_attributes.render_color_index = list(m_leaf.color_attributes.keys()).index("Color")
    ol = bpy.data.objects.new("BushFoliage", m_leaf)
    ol.data.materials.append(make_foliage_mat("BushFoliage"))
    bpy.context.collection.objects.link(ol)
    apply_blended_normals(ol, Vector((0.0, 0.0, 1.15)), up_bias=0.52, blend=0.66)

    export_glb("bush_stealth_cluster.glb")


# ---------------------------------------------------------------------------
# 4. OPEN DRIVE-THROUGH SERVICE BAY GANTRY (service_bay.glb)
# ---------------------------------------------------------------------------
def build_service_bay():
    clear_scene()
    m_steel = make_mat("BaySteel", hex_rgba("#2b323b"), metallic=0.84, roughness=0.34)
    m_alum = make_mat("BaySteelLight", hex_rgba("#8e98a3"), metallic=0.90, roughness=0.25)
    m_conc = make_mat("BayConcrete", hex_rgba("#90938c"), roughness=0.82, spec=0.24)
    m_pad = make_mat("BayPadDark", hex_rgba("#24282c"), roughness=0.58, spec=0.36)
    m_strip = make_mat("BayStrip", hex_rgba("#22d3ee"), roughness=0.12, emission=hex_rgba("#22d3ee"), em_str=4.5)
    m_amber = make_mat("BayAmber", hex_rgba("#f59e0b"), roughness=0.16, emission=hex_rgba("#f59e0b"), em_str=3.6)

    # Clear drive-through opening straight along Y (Z in glTF): ~9.6m wide x ~4.95m tall!
    # Outer bounds: ~14m wide x 10m deep x 6.4m tall.
    add_box("BayPadBase", (13.8, 10.0, 0.04), (0.0, 0.0, 0.02), mat=m_pad, bevel=0.012, uv_scale=0.14, smooth=False)

    conc_boxes = []
    steel_boxes = []
    alum_boxes = []
    strip_boxes = []
    amber_boxes = []

    # 3 portal arch frames along Y = -4.2, 0.0, +4.2
    for py in (-4.2, 0.0, 4.2):
        for sx in (-1, 1):
            # Precast concrete plinth base
            conc_boxes.append(((1.55, 1.15, 0.65), (sx * 5.95, py, 0.325), (0, 0, 0)))
            # Sleek canted steel arch pillar rising smoothly inward
            steel_boxes.append(((0.76, 0.72, 4.85), (sx * 5.82, py, 2.95), (0, sx * math.radians(-8), 0)))
            # Knee haunch gusset tying pillar cleanly into overhead cantilever beam
            steel_boxes.append(((1.45, 0.66, 0.76), (sx * 4.85, py, 5.10), (0, sx * math.radians(28), 0)))
            # Recessed vertical glowing cyan strip on inner face of arch pillars
            strip_boxes.append(((0.08, 0.14, 3.65), (sx * 5.36, py, 2.75), (0, sx * math.radians(-8), 0)))
        # Overhead portal cross-girder
        steel_boxes.append(((11.2, 0.68, 0.56), (0.0, py, 5.42), (0, 0, 0)))

    # Sculpted overhanging cantilever canopy roof (top at z = 6.40m!)
    steel_boxes.extend([
        ((14.0, 10.0, 0.42), (0.0, 0.0, 6.18), (0, 0, 0)),
        # Deep aerodynamic entrance fascias on front & rear
        ((14.0, 0.48, 0.92), (0.0, -4.76, 5.92), (0, 0, 0)),
        ((14.0, 0.48, 0.92), (0.0, 4.76, 5.92), (0, 0, 0)),
        # Side roof parapet beams
        ((0.46, 9.6, 0.68), (-6.77, 0.0, 5.84), (0, 0, 0)),
        ((0.46, 9.6, 0.68), (6.77, 0.0, 5.84), (0, 0, 0)),
    ])
    # Brushed aluminum underside acoustic ribs & trim molding
    for rx in (-4.4, -2.2, 0.0, 2.2, 4.4):
        alum_boxes.append(((0.22, 9.1, 0.18), (rx, 0.0, 5.84), (0, 0, 0)))
    alum_boxes.extend([
        ((14.1, 0.18, 0.14), (0.0, -5.02, 6.32), (0, 0, 0)),
        ((14.1, 0.18, 0.14), (0.0, 5.02, 6.32), (0, 0, 0)),
        # Side diagnostic / tool chests outside clear drive-through lane (x = ±5.95)
        ((0.72, 2.1, 1.05), (-5.95, 2.1, 0.56), (0, 0, 0)),
        ((0.72, 2.1, 1.05), (5.95, 2.1, 0.56), (0, 0, 0)),
        ((0.72, 2.1, 1.05), (-5.95, -2.1, 0.56), (0, 0, 0)),
        ((0.72, 2.1, 1.05), (5.95, -2.1, 0.56), (0, 0, 0)),
    ])

    # Crisp clean glowing cyan BayStrip LED indicators (fascia bars, ceiling rails, flush floor guides)
    strip_boxes.extend([
        # Front & rear overhead gantry entrance strips
        ((11.6, 0.08, 0.12), (0.0, -5.02, 5.56), (0, 0, 0)),
        ((11.6, 0.08, 0.12), (0.0, 5.02, 5.56), (0, 0, 0)),
        # Underside linear LED bay ceiling rails
        ((0.14, 8.6, 0.06), (-2.8, 0.0, 5.82), (0, 0, 0)),
        ((0.14, 8.6, 0.06), (2.8, 0.0, 5.82), (0, 0, 0)),
        # Flush epoxy pad drive-through lane guide strips
        ((0.14, 9.6, 0.018), (-2.95, 0.0, 0.049), (0, 0, 0)),
        ((0.14, 9.6, 0.018), (2.95, 0.0, 0.049), (0, 0, 0)),
    ])

    # 4 corner concrete guard bollard curbs with glowing amber indicator collars
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx, by = sx * 6.45, sy * 4.72
            add_cyl(f"BayBollard_{sx}_{sy}", 0.18, 0.16, 0.88, segs=10, loc=(bx, by, 0.44), mat=m_conc)
            amber_boxes.append(((0.34, 0.34, 0.10), (bx, by, 0.82), (0, 0, 0)))

    merge_boxes_to_mesh("BayConcretePlinths", conc_boxes, m_conc, uv_scale=0.22, bevel=0.04)
    merge_boxes_to_mesh("BaySteelFrame", steel_boxes, m_steel, uv_scale=0.18, bevel=0.03)
    merge_boxes_to_mesh("BayAluminumTrim", alum_boxes, m_alum, uv_scale=0.25, bevel=0.02)
    merge_boxes_to_mesh("BayStrip", strip_boxes, m_strip, uv_scale=0.4, bevel=0.008)
    merge_boxes_to_mesh("BayAmberMarkers", amber_boxes, m_amber, uv_scale=0.4, bevel=0.012)

    export_glb("service_bay.glb")


if __name__ == "__main__":
    build_police_interceptor()
    build_prison_compound()
    build_bush_stealth_cluster()
    build_service_bay()
    print("[Pursuit] All 4 pure-color PBR pursuit assets exported!")
