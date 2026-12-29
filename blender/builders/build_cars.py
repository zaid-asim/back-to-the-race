"""
Back To The Race — Pure-Color PBR Mathematical Supercar Builder (Blender 4.0)
Builds 3 hero European supercars + 1 sculpted traffic sedan with Catmull-Clark
Subdivision Surface smoothing, creased fenders, recessed dark wheel wells,
recessed front grille vents with aero strakes, crisp multi-element rocker blades,
sculpted hood extractor vents, visible V12 engine bay under glass, cockpit seats,
Y-spoke forged wheels, BrakeRotor discs, 6-piston Brembo calipers, clean pure-color
Principled BSDF materials (ZERO embedded PNG textures — Three.js binds C99 PBR
normal/roughness maps at runtime!).
Exports (facing -Y in Blender -> +Z in glTF):
  - car_gt_coupe.glb   (Metallic cobalt mid-engine coupe)
  - car_hyper_v12.glb  (Aggressive V12 wedge hypercar)
  - car_muscle_rs.glb  (Muscular widebody GT coupe)
  - traffic_sedan.glb  (Sleek sculpted civilian sedan)
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.5,
             coat=0.0, coat_rough=0.04, emission=None, em_str=0.0, alpha=1.0,
             spec=0.5):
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
    if emission is not None and em_str > 0:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = em_str
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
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


def finalize(obj, mat=None, subsurf=0, bevel=0.0, segs=2, smooth=True):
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


def add_loft(name, profiles, mat, subsurf=2, uv_scale=1.6, close_ends=True):
    """Smooth parametric mathematical loft along Y axis with Catmull-Clark subdivision."""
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


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.015, segs=2, uv_scale=1.8, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    auto_box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    return finalize(obj, mat=mat, bevel=bevel, segs=segs, smooth=smooth)


def add_grille_vents(y_front, z_low, width, height, mats, vanes=2, strakes=2, tilt_deg=-8.0):
    """Clean recessed dark intake cavity with crisp carbon aero vanes & vertical strakes."""
    tilt = math.radians(tilt_deg)
    # Dark recessed backing aperture
    add_box("GrilleRecess", (width, 0.06, height), (0, y_front, z_low), rot=(tilt, 0, 0), mat=mats["well"], bevel=0.008, segs=1)
    # Lower/upper crisp surround lip bars
    add_box("GrilleLipBot", (width + 0.04, 0.09, 0.024), (0, y_front - 0.015, z_low - height * 0.5), mat=mats["carbon"], bevel=0.005, segs=1)
    add_box("GrilleLipTop", (width + 0.04, 0.08, 0.024), (0, y_front - 0.012, z_low + height * 0.5), mat=mats["carbon"], bevel=0.005, segs=1)
    # Horizontal aero vanes
    for i in range(vanes):
        t = (i + 1) / (vanes + 1) - 0.5
        add_box(f"GrilleVane_{i}", (width - 0.04, 0.075, 0.016), (0, y_front - 0.018, z_low + t * height * 0.85), rot=(tilt, 0, 0), mat=mats["carbon"], bevel=0.004, segs=1)
    # Vertical splitter strakes
    for s in range(strakes):
        if strakes == 1:
            sx = 0.0
        else:
            frac = (s / (strakes - 1)) - 0.5
            sx = frac * (width * 0.68)
        add_box(f"GrilleStrake_{s}", (0.024, 0.085, height + 0.01), (sx, y_front - 0.020, z_low), rot=(tilt, 0, 0), mat=mats["carbon"], bevel=0.005, segs=1)


def add_corner_intakes(x_off, y_front, z_c, w, h, mats, yaw=0.20):
    """Sculpted recessed left/right bumper brake-cooling ducts with twin carbon dive planes."""
    for sx in (-1, 1):
        add_box(
            f"CornerIntake_{sx}", (w, 0.07, h),
            (sx * x_off, y_front, z_c),
            rot=(math.radians(-6), 0, sx * -yaw),
            mat=mats["well"], bevel=0.008, segs=1
        )
        add_box(
            f"CornerVane_{sx}", (w * 0.96, 0.085, 0.018),
            (sx * x_off, y_front - 0.016, z_c + h * 0.04),
            rot=(math.radians(-6), 0, sx * -yaw),
            mat=mats["carbon"], bevel=0.004, segs=1
        )
        add_box(
            f"CornerOuterFin_{sx}", (0.028, 0.09, h + 0.02),
            (sx * (x_off + w * 0.48), y_front - 0.018, z_c),
            rot=(math.radians(-6), 0, sx * -yaw),
            mat=mats["carbon"], bevel=0.005, segs=1
        )


def add_hood_vents(y_center, z_surf, pitch_deg, x_spread, w, length, mats, louvers=3):
    """Sculpted recessed hood extractor vents with angled carbon slats."""
    pitch = math.radians(pitch_deg)
    for sx in (-1, 1):
        xc = sx * x_spread
        add_box(
            f"HoodVentRecess_{sx}", (w, length, 0.028),
            (xc, y_center, z_surf),
            rot=(pitch, 0, sx * -0.10),
            mat=mats["well"], bevel=0.006, segs=1
        )
        # Perimeter trim frame
        add_box(
            f"HoodVentFrameOut_{sx}", (0.024, length + 0.04, 0.036),
            (xc + sx * (w * 0.5), y_center, z_surf + 0.008),
            rot=(pitch, 0, sx * -0.10),
            mat=mats["carbon"], bevel=0.005, segs=1
        )
        add_box(
            f"HoodVentFrameIn_{sx}", (0.022, length + 0.04, 0.034),
            (xc - sx * (w * 0.5), y_center, z_surf + 0.008),
            rot=(pitch, 0, sx * -0.10),
            mat=mats["carbon"], bevel=0.005, segs=1
        )
        # Angled heat extractor louvers
        for k in range(louvers):
            off_y = ((k / max(1, louvers - 1)) - 0.5) * (length * 0.68)
            off_z = off_y * math.tan(pitch)
            add_box(
                f"HoodLouver_{sx}_{k}", (w - 0.02, 0.045, 0.018),
                (xc, y_center + off_y, z_surf + off_z + 0.014),
                rot=(pitch + math.radians(20), 0, sx * -0.10),
                mat=mats["carbon"], bevel=0.004, segs=1
            )


def add_rocker_blade(x_side_abs, y_center, length, z_base, mats, include_scoop=True, scoop_y=0.45, scoop_z=0.52):
    """Crisp sculpted multi-part carbon rocker skirt blade + upturned rear aero winglet."""
    for sx in (-1, 1):
        # Main lower blade ledge
        add_box(
            f"SideSkirt_{sx}", (0.14, length, 0.062),
            (sx * x_side_abs, y_center, z_base),
            mat=mats["carbon"], bevel=0.010, segs=2
        )
        # Crisp upper crease edge blade
        add_box(
            f"RockerCrease_{sx}", (0.065, length * 0.94, 0.034),
            (sx * (x_side_abs + 0.048), y_center + 0.02, z_base + 0.052),
            rot=(0, sx * math.radians(-14), 0),
            mat=mats["carbon"], bevel=0.007, segs=1
        )
        # Upturned rear aero bargeboard fin just ahead of rear tire
        add_box(
            f"RockerFin_{sx}", (0.045, 0.24, 0.16),
            (sx * (x_side_abs + 0.062), y_center + length * 0.42, z_base + 0.095),
            rot=(math.radians(-18), 0, sx * math.radians(6)),
            mat=mats["carbon"], bevel=0.008, segs=1
        )
        if include_scoop:
            # Side intake recess + crisp carbon splitter vane behind door
            add_box(
                f"SideScoop_{sx}", (0.08, 0.42, 0.28),
                (sx * (x_side_abs - 0.025), scoop_y, scoop_z),
                rot=(0, 0, sx * math.radians(-6)),
                mat=mats["well"], bevel=0.008, segs=1
            )
            add_box(
                f"SideScoopBezel_{sx}", (0.04, 0.12, 0.31),
                (sx * (x_side_abs + 0.012), scoop_y + 0.16, scoop_z),
                rot=(math.radians(-12), 0, sx * math.radians(-4)),
                mat=mats["carbon"], bevel=0.006, segs=1
            )
            add_box(
                f"SideScoopVane_{sx}", (0.06, 0.28, 0.024),
                (sx * (x_side_abs + 0.005), scoop_y + 0.04, scoop_z + 0.01),
                rot=(0, 0, sx * math.radians(-6)),
                mat=mats["carbon"], bevel=0.004, segs=1
            )


def add_wheel_well_and_wheel(label, x_side, y_axle, tire_r, tire_w, mats, add_wheel_mesh=True):
    """Builds dark recessed inner wheel-well arch liner so body never looks hollow."""
    bm_w = bmesh.new()
    bmesh.ops.create_cone(
        bm_w, cap_ends=True, segments=22,
        radius1=tire_r + 0.09, radius2=tire_r + 0.09, depth=tire_w + 0.14,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y")
    )
    auto_box_uv(bm_w, 1.0)
    mw = bpy.data.meshes.new(f"Well_{label}")
    bm_w.to_mesh(mw)
    bm_w.free()
    ow = bpy.data.objects.new(f"Well_{label}", mw)
    ow.location = (x_side * 0.78, y_axle, tire_r + 0.01)
    bpy.context.collection.objects.link(ow)
    finalize(ow, mat=mats["well"], smooth=True)

    if not add_wheel_mesh:
        return

    # Wheel parent node for runtime steering/spinning (exact naming for Three.js!)
    parent = bpy.data.objects.new(f"Wheel_{label}", None)
    parent.location = (x_side * 0.92, y_axle, tire_r)
    bpy.context.collection.objects.link(parent)

    # Sculpted contoured Tire
    bm_t = bmesh.new()
    bmesh.ops.create_cone(
        bm_t, cap_ends=True, segments=28,
        radius1=tire_r, radius2=tire_r, depth=tire_w,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y")
    )
    auto_box_uv(bm_t, 2.0)
    mt = bpy.data.meshes.new(f"Tire_{label}")
    bm_t.to_mesh(mt)
    bm_t.free()
    ot = bpy.data.objects.new(f"Tire_{label}", mt)
    ot.parent = parent
    bpy.context.collection.objects.link(ot)
    finalize(ot, mat=mats["tire"], bevel=0.045, segs=3, smooth=True)

    # Forged dark inner barrel rim
    bm_r = bmesh.new()
    bmesh.ops.create_cone(
        bm_r, cap_ends=True, segments=24,
        radius1=tire_r * 0.70, radius2=tire_r * 0.70, depth=tire_w + 0.016,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y")
    )
    auto_box_uv(bm_r, 2.0)
    mr = bpy.data.meshes.new(f"RimBarrel_{label}")
    bm_r.to_mesh(mr)
    bm_r.free()
    orr = bpy.data.objects.new(f"RimBarrel_{label}", mr)
    orr.parent = parent
    bpy.context.collection.objects.link(orr)
    finalize(orr, mat=mats["rim_dark"], smooth=True)

    # 10 Radial Y-spoke machined alloy spokes radiating cleanly from center-lock hub to rim barrel
    face_x = x_side * (tire_w * 0.5 + 0.008)
    spoke_len = tire_r * 0.62
    spoke_mid = tire_r * 0.36
    for k in range(5):
        base_a = (k / 5.0) * math.pi * 2.0
        for split in (-0.17, 0.17):
            a = base_a + split
            spoke = add_box(
                f"Spoke_{label}_{k}_{split}", (0.032, 0.034, spoke_len),
                loc=(face_x, math.sin(a) * spoke_mid, math.cos(a) * spoke_mid),
                rot=(-a, 0, 0),
                mat=mats["rim_alloy"], bevel=0.005, segs=1
            )
            spoke.parent = parent

    # Center-lock nut
    bm_c = bmesh.new()
    bmesh.ops.create_cone(
        bm_c, cap_ends=True, segments=12,
        radius1=0.068, radius2=0.056, depth=tire_w + 0.045,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y")
    )
    mc = bpy.data.meshes.new(f"CenterLock_{label}")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new(f"CenterLock_{label}", mc)
    oc.parent = parent
    bpy.context.collection.objects.link(oc)
    finalize(oc, mat=mats["caliper"], smooth=True)

    # Ceramic BrakeRotor disc (name starts with BrakeRotor for heat glow in Three.js!)
    bm_d = bmesh.new()
    bmesh.ops.create_cone(
        bm_d, cap_ends=True, segments=28,
        radius1=tire_r * 0.58, radius2=tire_r * 0.58, depth=0.038,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y")
    )
    uv_l = bm_d.loops.layers.uv.new("UVMap")
    for f in bm_d.faces:
        for lp in f.loops:
            lp[uv_l].uv = (lp.vert.co.y / (tire_r * 1.18) + 0.5, lp.vert.co.z / (tire_r * 1.18) + 0.5)
    md = bpy.data.meshes.new(f"BrakeRotor_{label}")
    bm_d.to_mesh(md)
    bm_d.free()
    od = bpy.data.objects.new(f"BrakeRotor_{label}", md)
    od.location = (x_side * (tire_w * 0.16), 0, 0)
    od.parent = parent
    bpy.context.collection.objects.link(od)
    finalize(od, mat=mats["rotor"], smooth=True)

    # Rotor center hat collar (dark alloy)
    bm_hat = bmesh.new()
    bmesh.ops.create_cone(
        bm_hat, cap_ends=True, segments=20,
        radius1=tire_r * 0.25, radius2=tire_r * 0.25, depth=0.056,
        matrix=Matrix.Rotation(math.radians(90), 4, "Y")
    )
    mhat = bpy.data.meshes.new(f"RotorHat_{label}")
    bm_hat.to_mesh(mhat)
    bm_hat.free()
    ohat = bpy.data.objects.new(f"RotorHat_{label}", mhat)
    ohat.location = (x_side * (tire_w * 0.17), 0, 0)
    ohat.parent = parent
    bpy.context.collection.objects.link(ohat)
    finalize(ohat, mat=mats["rim_dark"], smooth=True)

    # Fixed 6-piston Brembo caliper
    cal = add_box(
        f"Caliper_{label}", (0.095, 0.19, 0.13),
        loc=(x_side * (tire_w * 0.22), -tire_r * 0.42, 0.03),
        mat=mats["caliper"], bevel=0.014, segs=2
    )
    cal.parent = parent


def add_license_plate(y_rear, z_h, mats):
    """Crisp pure-color rear license plate with dark frame bezel (zero PNG)."""
    # Thin dark backing frame
    add_box("LicensePlateFrame", (0.55, 0.022, 0.145), (0, y_rear - 0.004, z_h), mat=mats["well"], bevel=0.004, segs=1, smooth=False)
    # Main crisp white/silver plate
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.51, 0.024, 0.118, 1.0)))
    uv_l = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for lp in f.loops:
            u = (lp.vert.co.x / 0.51) + 0.5
            v = (lp.vert.co.z / 0.118) + 0.5
            lp[uv_l].uv = (u, v)
    mp = bpy.data.meshes.new("LicensePlate")
    bm.to_mesh(mp)
    bm.free()
    op = bpy.data.objects.new("LicensePlate", mp)
    op.location = (0, y_rear, z_h)
    bpy.context.collection.objects.link(op)
    finalize(op, mat=mats["plate"], smooth=False)
    # Subtle embossed dark glyph bars so plate reads cleanly up close
    for gx, gw in ((-0.17, 0.035), (-0.11, 0.032), (-0.05, 0.035), (0.01, 0.030), (0.10, 0.032), (0.16, 0.022)):
        add_box(f"PlateGlyph_{gx}", (gw, 0.012, 0.058), (gx, y_rear + 0.012, z_h), mat=mats["well"], bevel=0.002, segs=1, smooth=False)


def add_engine_bay(y_center, z_base, mats):
    """Modeled V12 intake plenum, strut bars & twin valve covers visible through rear glass."""
    add_box("EngineBlock", (0.72, 0.92, 0.24), (0, y_center, z_base), mat=mats["well"], bevel=0.02)
    for sx in (-0.22, 0.22):
        add_box(f"ValveCover_{sx}", (0.20, 0.80, 0.12), (sx, y_center, z_base + 0.14), mat=mats["caliper"], bevel=0.015)
        for k in range(6):
            add_box(f"IntakeRunner_{sx}_{k}", (0.06, 0.06, 0.10), (sx * 0.55, y_center - 0.30 + k * 0.12, z_base + 0.21), mat=mats["metal"], bevel=0.008)
    add_box("StrutBraceL", (0.035, 0.96, 0.03), (-0.34, y_center, z_base + 0.22), rot=(0, 0, -0.22), mat=mats["metal"], bevel=0.005)
    add_box("StrutBraceR", (0.035, 0.96, 0.03), (0.34, y_center, z_base + 0.22), rot=(0, 0, 0.22), mat=mats["metal"], bevel=0.005)


def make_common_mats(paint_rgb, caliper_rgb):
    """Clean pure-color Principled BSDF materials — zero embedded PNG textures."""
    return {
        "body": make_mat("CarBody", (*paint_rgb, 1.0), metallic=0.78, roughness=0.14, coat=1.0, coat_rough=0.03),
        "carbon": make_mat("CarbonFiber", (0.065, 0.070, 0.078, 1.0), metallic=0.30, roughness=0.26, coat=0.88, coat_rough=0.05),
        "glass": make_mat("CanopyGlass", (0.03, 0.05, 0.075, 1.0), metallic=0.92, roughness=0.03, coat=1.0, coat_rough=0.02, alpha=0.72),
        "well": make_mat("WheelWell", (0.025, 0.026, 0.030, 1.0), metallic=0.05, roughness=0.92, spec=0.18),
        "tire": make_mat("TireRubber", (0.048, 0.050, 0.054, 1.0), metallic=0.0, roughness=0.86, spec=0.22),
        "rim_dark": make_mat("RimDark", (0.12, 0.13, 0.15, 1.0), metallic=0.88, roughness=0.26),
        "rim_alloy": make_mat("RimAlloy", (0.78, 0.80, 0.84, 1.0), metallic=0.96, roughness=0.15),
        "rotor": make_mat("BrakeRotor", (0.56, 0.57, 0.60, 1.0), metallic=0.92, roughness=0.28),
        "caliper": make_mat("Caliper", (*caliper_rgb, 1.0), metallic=0.35, roughness=0.22, coat=0.95, coat_rough=0.04),
        "metal": make_mat("Titanium", (0.74, 0.76, 0.80, 1.0), metallic=0.96, roughness=0.18),
        "interior": make_mat("Interior", (0.08, 0.082, 0.09, 1.0), metallic=0.0, roughness=0.78, spec=0.20),
        "head": make_mat("Headlight", (1.0, 0.98, 0.94, 1.0), roughness=0.08, emission=(1.0, 0.98, 0.94, 1.0), em_str=5.2),
        "tail": make_mat("Taillight", (0.98, 0.05, 0.04, 1.0), roughness=0.10, emission=(1.0, 0.06, 0.04, 1.0), em_str=4.2),
        "plate": make_mat("LicensePlate", (0.90, 0.91, 0.94, 1.0), metallic=0.12, roughness=0.30, coat=0.45),
    }


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[Cars] Exported {path} ({os.path.getsize(path):,} bytes)")


def ring12(wb, wm, wt, zb, zm, zt, crown=0.04):
    return [
        (0.0, zb),
        (wb * 0.65, zb),
        (wb, zb + 0.03),
        (wm, zm - 0.04),
        (wm * 1.01, zm + 0.06),
        (wt, zt - 0.03),
        (0.0, zt + crown),
        (-wt, zt - 0.03),
        (-wm * 1.01, zm + 0.06),
        (-wm, zm - 0.04),
        (-wb, zb + 0.03),
        (-wb * 0.65, zb),
    ]


# ---------------------------------------------------------------------------
# CAR 1: VELOCE GT-S (Metallic Cobalt Mid-Engine Coupe)
# ---------------------------------------------------------------------------
def build_gt_coupe():
    clear_scene()
    mats = make_common_mats((0.06, 0.25, 0.66), (0.92, 0.14, 0.10))

    profiles = [
        (-2.24, ring12(0.72, 0.78, 0.62, 0.18, 0.34, 0.45, 0.02)),
        (-1.98, ring12(0.88, 0.94, 0.78, 0.17, 0.43, 0.60, 0.02)),
        (-1.42, ring12(0.96, 1.02, 0.88, 0.17, 0.51, 0.74, 0.01)),
        (-0.82, ring12(0.94, 0.99, 0.83, 0.17, 0.53, 0.79, 0.02)),
        (0.18,  ring12(0.95, 1.01, 0.84, 0.17, 0.56, 0.83, 0.02)),
        (0.98,  ring12(1.01, 1.07, 0.90, 0.18, 0.60, 0.86, 0.03)),
        (1.58,  ring12(0.99, 1.05, 0.87, 0.20, 0.60, 0.84, 0.02)),
        (2.04,  ring12(0.90, 0.94, 0.79, 0.25, 0.56, 0.78, 0.01)),
        (2.24,  ring12(0.80, 0.84, 0.70, 0.29, 0.52, 0.72, 0.00)),
    ]
    add_loft("BodyPaint", profiles, mats["body"], subsurf=2)

    canopy = [
        (-0.86, [(0, 0.76), (0.68, 0.76), (0.60, 0.85), (0, 0.88), (-0.60, 0.85), (-0.68, 0.76)]),
        (-0.42, [(0, 0.79), (0.72, 0.79), (0.56, 1.15), (0, 1.21), (-0.56, 1.15), (-0.72, 0.79)]),
        (0.10,  [(0, 0.81), (0.71, 0.81), (0.53, 1.19), (0, 1.24), (-0.53, 1.19), (-0.71, 0.81)]),
        (0.70,  [(0, 0.82), (0.66, 0.82), (0.48, 1.11), (0, 1.15), (-0.48, 1.11), (-0.66, 0.82)]),
        (1.52,  [(0, 0.83), (0.58, 0.83), (0.40, 0.88), (0, 0.90), (-0.40, 0.88), (-0.58, 0.83)]),
    ]
    add_loft("GlassCanopy", canopy, mats["glass"], subsurf=2)

    # Recessed front grille vents, brake ducts & sculpted hood extractors
    add_grille_vents(-2.22, 0.26, 0.92, 0.14, mats, vanes=2, strakes=2, tilt_deg=-10.0)
    add_corner_intakes(0.64, -2.14, 0.28, 0.30, 0.13, mats, yaw=0.22)
    add_hood_vents(-1.58, 0.70, 12.0, 0.36, 0.22, 0.44, mats, louvers=3)

    # Carbon louvered engine decklid & roof cap
    add_box("CarbonRoof", (0.94, 0.86, 0.05), (0, 0.06, 1.22), mat=mats["carbon"], bevel=0.015)
    for i in range(6):
        add_box(f"Louver_{i}", (0.86 - i * 0.05, 0.14, 0.028), (0, 0.86 + i * 0.17, 1.01 - i * 0.042),
                rot=(math.radians(17), 0, 0), mat=mats["carbon"], bevel=0.005)
    add_engine_bay(1.18, 0.68, mats)

    # Carbon splitter, sculpted rocker blades, ducktail lip, rear diffuser & central dual exhaust
    add_box("FrontSplitter", (1.94, 0.44, 0.045), (0, -2.14, 0.16), mat=mats["carbon"], bevel=0.012)
    add_rocker_blade(0.99, -0.02, 1.98, 0.165, mats, include_scoop=True, scoop_y=0.46, scoop_z=0.52)
    add_box("Ducktail", (1.66, 0.24, 0.055), (0, 2.16, 0.77), rot=(math.radians(24), 0, 0), mat=mats["carbon"], bevel=0.012)
    add_box("RearDiffuser", (1.62, 0.34, 0.22), (0, 2.16, 0.25), rot=(math.radians(14), 0, 0), mat=mats["carbon"], bevel=0.015)
    for dx in (-0.64, -0.36, 0.36, 0.64):
        add_box(f"DiffFin_{dx}", (0.03, 0.30, 0.19), (dx, 2.22, 0.23), mat=mats["carbon"], bevel=0.005)
    bm_e = bmesh.new()
    bmesh.ops.create_cone(bm_e, cap_ends=True, segments=18, radius1=0.095, radius2=0.088, depth=0.22,
                          matrix=Matrix.Rotation(math.radians(90), 4, "X"))
    me = bpy.data.meshes.new("ExhaustCenter")
    bm_e.to_mesh(me)
    bm_e.free()
    oe = bpy.data.objects.new("ExhaustCenter", me)
    oe.location = (0, 2.24, 0.30)
    bpy.context.collection.objects.link(oe)
    finalize(oe, mat=mats["metal"])

    for sx in (-1, 1):
        add_box(f"Mirror_{sx}", (0.19, 0.14, 0.078), (sx * 0.98, -0.56, 0.86), mat=mats["body"], bevel=0.016)
        add_box(f"Headlight_{sx}", (0.36, 0.22, 0.065), (sx * 0.64, -2.02, 0.50), rot=(math.radians(16), sx * -0.15, sx * -0.2), mat=mats["head"], bevel=0.01)
        bpy.ops.mesh.primitive_torus_add(
            major_segments=24, minor_segments=10, major_radius=0.105, minor_radius=0.022,
            location=(sx * 0.66, 2.22, 0.62), rotation=(math.radians(90), 0, 0)
        )
        tl = bpy.context.active_object
        tl.name = f"TailRing_{sx}"
        tl.data.materials.append(mats["tail"])
        for p in tl.data.polygons:
            p.use_smooth = True
        add_box(f"Seat_{sx}", (0.40, 0.44, 0.46), (sx * 0.31, 0.22, 0.82), mat=mats["interior"], bevel=0.025)

    add_license_plate(2.24, 0.53, mats)
    for (lbl, xs, ya) in (("FL", 1, -1.34), ("FR", -1, -1.34), ("RL", 1, 1.32), ("RR", -1, 1.32)):
        add_wheel_well_and_wheel(lbl, xs, ya, 0.355, 0.29, mats)

    export_glb("car_gt_coupe.glb")


# ---------------------------------------------------------------------------
# CAR 2: APEX STRADALE V12 (Aggressive Wedge Hypercar w/ GT Wing & Y-Tails)
# ---------------------------------------------------------------------------
def build_hyper_v12():
    clear_scene()
    mats = make_common_mats((0.18, 0.20, 0.26), (0.95, 0.62, 0.12))

    profiles = [
        (-2.38, ring12(0.68, 0.78, 0.58, 0.15, 0.29, 0.40, 0.01)),
        (-2.06, ring12(0.90, 0.98, 0.78, 0.14, 0.37, 0.52, 0.01)),
        (-1.46, ring12(1.00, 1.07, 0.91, 0.14, 0.46, 0.66, 0.00)),
        (-0.84, ring12(0.98, 1.04, 0.86, 0.14, 0.49, 0.73, 0.01)),
        (0.24,  ring12(1.01, 1.08, 0.87, 0.14, 0.53, 0.78, 0.01)),
        (1.04,  ring12(1.07, 1.15, 0.96, 0.15, 0.56, 0.81, 0.02)),
        (1.68,  ring12(1.05, 1.12, 0.92, 0.17, 0.56, 0.79, 0.01)),
        (2.14,  ring12(0.94, 0.99, 0.82, 0.22, 0.53, 0.74, 0.00)),
        (2.34,  ring12(0.84, 0.88, 0.72, 0.26, 0.49, 0.68, 0.00)),
    ]
    add_loft("BodyPaint", profiles, mats["body"], subsurf=2)

    canopy = [
        (-0.98, [(0, 0.72), (0.72, 0.72), (0.64, 0.81), (0, 0.84), (-0.64, 0.81), (-0.72, 0.72)]),
        (-0.44, [(0, 0.76), (0.76, 0.76), (0.58, 1.10), (0, 1.15), (-0.58, 1.10), (-0.76, 0.76)]),
        (0.14,  [(0, 0.78), (0.74, 0.78), (0.54, 1.12), (0, 1.17), (-0.54, 1.12), (-0.74, 0.78)]),
        (0.76,  [(0, 0.79), (0.68, 0.79), (0.48, 1.04), (0, 1.08), (-0.48, 1.04), (-0.68, 0.79)]),
        (1.58,  [(0, 0.79), (0.58, 0.79), (0.42, 0.84), (0, 0.86), (-0.42, 0.84), (-0.58, 0.79)]),
    ]
    add_loft("GlassCanopy", canopy, mats["glass"], subsurf=2)
    add_engine_bay(1.22, 0.64, mats)

    # Aggressive recessed aero grille intakes & twin hood extractor vents
    add_grille_vents(-2.36, 0.24, 1.02, 0.14, mats, vanes=2, strakes=3, tilt_deg=-12.0)
    add_corner_intakes(0.70, -2.26, 0.25, 0.34, 0.13, mats, yaw=0.25)
    add_hood_vents(-1.66, 0.62, 11.0, 0.34, 0.26, 0.50, mats, louvers=4)

    # Tall carbon twin-pylon GT Wing
    for sx in (-0.44, 0.44):
        add_box(f"WingPylon_{sx}", (0.045, 0.28, 0.46), (sx, 2.08, 0.90), rot=(math.radians(18), 0, 0), mat=mats["carbon"], bevel=0.008)
    add_box("WingBlade", (2.18, 0.42, 0.048), (0, 2.22, 1.12), rot=(math.radians(9), 0, 0), mat=mats["carbon"], bevel=0.012)
    for sx in (-1.09, 1.09):
        add_box(f"WingEnd_{sx}", (0.036, 0.56, 0.30), (sx, 2.22, 1.06), mat=mats["carbon"], bevel=0.01)

    add_box("FrontSplitter", (2.06, 0.52, 0.048), (0, -2.26, 0.14), mat=mats["carbon"], bevel=0.012)
    add_rocker_blade(1.07, -0.02, 2.18, 0.145, mats, include_scoop=True, scoop_y=0.44, scoop_z=0.50)
    add_box("RearDiffuser", (1.84, 0.38, 0.24), (0, 2.24, 0.22), rot=(math.radians(14), 0, 0), mat=mats["carbon"], bevel=0.015)
    for dx in (-0.78, -0.48, -0.18, 0.18, 0.48, 0.78):
        add_box(f"DiffFin_{dx}", (0.03, 0.34, 0.21), (dx, 2.30, 0.20), mat=mats["carbon"], bevel=0.005)
    for ex in (-0.46, -0.26, 0.26, 0.46):
        bm_e = bmesh.new()
        bmesh.ops.create_cone(bm_e, cap_ends=True, segments=16, radius1=0.058, radius2=0.056, depth=0.24,
                              matrix=Matrix.Rotation(math.radians(90), 4, "X"))
        me = bpy.data.meshes.new(f"Exh_{ex}")
        bm_e.to_mesh(me)
        bm_e.free()
        oe = bpy.data.objects.new(f"Exh_{ex}", me)
        oe.location = (ex, 2.34, 0.32)
        bpy.context.collection.objects.link(oe)
        finalize(oe, mat=mats["metal"])

    for sx in (-1, 1):
        add_box(f"Mirror_{sx}", (0.20, 0.15, 0.072), (sx * 1.04, -0.62, 0.82), mat=mats["carbon"], bevel=0.014)
        add_box(f"Headlight_{sx}", (0.44, 0.16, 0.055), (sx * 0.68, -2.14, 0.44), rot=(math.radians(12), sx * -0.18, sx * -0.24), mat=mats["head"], bevel=0.008)
        for k in range(3):
            add_box(f"TailY_{sx}_{k}", (0.14, 0.07, 0.032), (sx * (0.42 + k * 0.22), 2.32, 0.61), rot=(0, sx * 0.28, 0), mat=mats["tail"], bevel=0.005)
        add_box(f"Seat_{sx}", (0.42, 0.44, 0.44), (sx * 0.32, 0.18, 0.78), mat=mats["interior"], bevel=0.025)

    add_license_plate(2.34, 0.50, mats)
    for (lbl, xs, ya) in (("FL", 1, -1.40), ("FR", -1, -1.40), ("RL", 1, 1.38), ("RR", -1, 1.38)):
        add_wheel_well_and_wheel(lbl, xs, ya, 0.36, 0.31, mats)

    export_glb("car_hyper_v12.glb")


# ---------------------------------------------------------------------------
# CAR 3: VALKYRIE RS-8 (Champagne Gold Widebody GT Muscle)
# ---------------------------------------------------------------------------
def build_muscle_rs():
    clear_scene()
    mats = make_common_mats((0.76, 0.62, 0.36), (0.88, 0.12, 0.10))

    profiles = [
        (-2.30, ring12(0.80, 0.86, 0.72, 0.20, 0.40, 0.62, 0.02)),
        (-1.86, ring12(0.92, 0.98, 0.85, 0.18, 0.48, 0.72, 0.03)),
        (-1.02, ring12(0.95, 1.01, 0.89, 0.18, 0.54, 0.82, 0.02)),
        (0.32,  ring12(0.96, 1.02, 0.90, 0.18, 0.56, 0.84, 0.02)),
        (1.42,  ring12(0.98, 1.04, 0.91, 0.19, 0.58, 0.85, 0.02)),
        (2.10,  ring12(0.90, 0.95, 0.82, 0.23, 0.55, 0.80, 0.01)),
        (2.30,  ring12(0.82, 0.86, 0.74, 0.26, 0.52, 0.75, 0.00)),
    ]
    add_loft("BodyPaint", profiles, mats["body"], subsurf=2)

    canopy = [
        (-0.88, [(0, 0.78), (0.72, 0.78), (0.64, 0.88), (0, 0.92), (-0.64, 0.88), (-0.72, 0.78)]),
        (-0.34, [(0, 0.82), (0.74, 0.82), (0.60, 1.24), (0, 1.30), (-0.60, 1.24), (-0.74, 0.82)]),
        (0.56,  [(0, 0.83), (0.72, 0.83), (0.58, 1.24), (0, 1.30), (-0.58, 1.24), (-0.72, 0.83)]),
        (1.42,  [(0, 0.84), (0.64, 0.84), (0.48, 0.92), (0, 0.96), (-0.48, 0.92), (-0.64, 0.84)]),
    ]
    add_loft("GlassCanopy", canopy, mats["glass"], subsurf=2)

    # Muscle GT recessed upper & lower front grille vents + power-dome hood extractors
    add_grille_vents(-2.29, 0.44, 0.96, 0.14, mats, vanes=2, strakes=2, tilt_deg=-4.0)
    add_corner_intakes(0.66, -2.26, 0.28, 0.30, 0.12, mats, yaw=0.14)
    add_hood_vents(-1.52, 0.78, 7.5, 0.32, 0.24, 0.46, mats, louvers=3)

    add_box("FrontSplitter", (1.92, 0.40, 0.05), (0, -2.20, 0.17), mat=mats["carbon"], bevel=0.012)
    add_rocker_blade(1.00, 0.0, 2.02, 0.175, mats, include_scoop=False)
    add_box("SpoilerLip", (1.68, 0.22, 0.06), (0, 2.24, 0.80), mat=mats["carbon"], bevel=0.014)
    add_box("RearDiffuser", (1.66, 0.30, 0.22), (0, 2.20, 0.25), mat=mats["carbon"], bevel=0.015)
    for sx in (-0.60, 0.60):
        bm_e = bmesh.new()
        bmesh.ops.create_cone(bm_e, cap_ends=True, segments=16, radius1=0.065, radius2=0.062, depth=0.22,
                              matrix=Matrix.Rotation(math.radians(90), 4, "X"))
        me = bpy.data.meshes.new(f"Exh_{sx}")
        bm_e.to_mesh(me)
        bm_e.free()
        oe = bpy.data.objects.new(f"Exh_{sx}", me)
        oe.location = (sx, 2.29, 0.31)
        bpy.context.collection.objects.link(oe)
        finalize(oe, mat=mats["metal"])

    for sx in (-1, 1):
        add_box(f"Headlight_{sx}", (0.40, 0.16, 0.06), (sx * 0.64, -2.22, 0.50), mat=mats["head"], bevel=0.01)
        add_box(f"TailBar_{sx}", (0.52, 0.09, 0.07), (sx * 0.54, 2.28, 0.63), mat=mats["tail"], bevel=0.01)
        add_box(f"Mirror_{sx}", (0.18, 0.14, 0.085), (sx * 0.99, -0.52, 0.88), mat=mats["body"], bevel=0.016)
        add_box(f"Seat_{sx}", (0.42, 0.44, 0.46), (sx * 0.32, 0.16, 0.84), mat=mats["interior"], bevel=0.025)

    add_license_plate(2.30, 0.52, mats)
    for (lbl, xs, ya) in (("FL", 1, -1.36), ("FR", -1, -1.36), ("RL", 1, 1.36), ("RR", -1, 1.36)):
        add_wheel_well_and_wheel(lbl, xs, ya, 0.365, 0.285, mats)

    export_glb("car_muscle_rs.glb")


# ---------------------------------------------------------------------------
# TRAFFIC SEDAN
# ---------------------------------------------------------------------------
def build_traffic_sedan():
    clear_scene()
    mats = make_common_mats((0.80, 0.82, 0.85), (0.30, 0.32, 0.35))
    profiles = [
        (-2.18, ring12(0.76, 0.82, 0.72, 0.22, 0.48, 0.70, 0.02)),
        (-1.72, ring12(0.86, 0.91, 0.82, 0.21, 0.54, 0.80, 0.02)),
        (0.95,  ring12(0.88, 0.92, 0.84, 0.21, 0.58, 0.86, 0.01)),
        (1.86,  ring12(0.84, 0.88, 0.78, 0.23, 0.56, 0.84, 0.01)),
        (2.16,  ring12(0.76, 0.80, 0.68, 0.27, 0.52, 0.74, 0.00)),
    ]
    add_loft("SedanBody", profiles, mats["body"], subsurf=1)
    canopy = [
        (-0.98, [(0, 0.82), (0.76, 0.82), (0.72, 0.90), (0, 0.94), (-0.72, 0.90), (-0.76, 0.82)]),
        (-0.42, [(0, 0.84), (0.75, 0.84), (0.62, 1.38), (0, 1.43), (-0.62, 1.38), (-0.75, 0.84)]),
        (0.68,  [(0, 0.85), (0.75, 0.85), (0.62, 1.38), (0, 1.43), (-0.62, 1.38), (-0.75, 0.85)]),
        (1.36,  [(0, 0.85), (0.74, 0.85), (0.68, 0.94), (0, 0.98), (-0.68, 0.94), (-0.74, 0.85)]),
    ]
    add_loft("SedanGlass", canopy, mats["glass"], subsurf=1)

    # Subtle recessed sedan grille, lower bumper trim & twin Titanium exhaust tips
    add_grille_vents(-2.16, 0.50, 0.78, 0.14, mats, vanes=2, strakes=1, tilt_deg=-4.0)
    add_box("SedanRearTrim", (1.36, 0.08, 0.09), (0, 2.15, 0.30), mat=mats["carbon"], bevel=0.01, segs=1)
    for ex in (-0.48, 0.48):
        bm_e = bmesh.new()
        bmesh.ops.create_cone(bm_e, cap_ends=True, segments=14, radius1=0.048, radius2=0.046, depth=0.18,
                              matrix=Matrix.Rotation(math.radians(90), 4, "X"))
        me = bpy.data.meshes.new(f"SExh_{ex}")
        bm_e.to_mesh(me)
        bm_e.free()
        oe = bpy.data.objects.new(f"SExh_{ex}", me)
        oe.location = (ex, 2.17, 0.28)
        bpy.context.collection.objects.link(oe)
        finalize(oe, mat=mats["metal"])
    add_license_plate(2.17, 0.52, mats)

    for sx in (-1, 1):
        add_box(f"SHead_{sx}", (0.34, 0.12, 0.09), (sx * 0.62, -2.12, 0.58), mat=mats["head"], bevel=0.01)
        add_box(f"STail_{sx}", (0.40, 0.10, 0.09), (sx * 0.58, 2.12, 0.65), mat=mats["tail"], bevel=0.01)
        add_box(f"SMirror_{sx}", (0.16, 0.12, 0.075), (sx * 0.90, -0.58, 0.92), mat=mats["body"], bevel=0.014)
        add_box(f"SSeat_{sx}", (0.38, 0.42, 0.44), (sx * 0.30, 0.12, 0.88), mat=mats["interior"], bevel=0.02)

    # Consistent Wheel_FL/FR/RL/RR empty parent nodes for Three.js steering/spinning
    for (lbl, xs, ya) in (("FL", 1, -1.32), ("FR", -1, -1.32), ("RL", 1, 1.32), ("RR", -1, 1.32)):
        add_wheel_well_and_wheel(lbl, xs, ya, 0.33, 0.24, mats, add_wheel_mesh=True)

    export_glb("traffic_sedan.glb")


if __name__ == "__main__":
    build_gt_coupe()
    build_hyper_v12()
    build_muscle_rs()
    build_traffic_sedan()
    print("[Cars] All pure-color PBR high-detail supercars exported!")
