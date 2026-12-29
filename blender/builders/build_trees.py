"""
Back To The Race — Pure-Color Geometric Botanical Tree Builder (Blender 4.0)
Builds lush, sculpted 3D geometric trees with ZERO PNG cutouts, ZERO icosahedron
blobs, and ZERO single cones:
  - Recursive tapered curved trunks with buttress flare roots & crooked forked limbs
  - Smooth-shaded rich dark brown BarkMat (pure Principled BSDF)
  - Dense overlapping 3D multi-blade curved frond pads & bevel-edged needle wedges
    with smooth-shaded vertex color gradients (`Color` attribute) transitioning from
    deep shadowed core (#1a2b14) -> rich mid green -> sunlit warm/frosted tips
  - Softly blended outward canopy normals for painterly sunlight catch
  - Matte botanical roughness (0.72), zero glossy plastic shine
Exports:
  - tree_stone_pine.glb
  - tree_cypress.glb
  - tree_alpine_pine.glb
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Vector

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
    r = srgb_ch_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_ch_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_ch_to_linear(int(h[4:6], 16) / 255.0)
    return Vector((r, g, b))


def lerp_vec(a, b, t):
    t = max(0.0, min(1.0, t))
    return a * (1.0 - t) + b * t


def make_bark_mat(name="BarkMat", base_hex="#3a271b"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    col = hex_to_linear(base_hex)
    bsdf.inputs["Base Color"].default_value = (col.x, col.y, col.z, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.90
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.16
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    return mat


def make_foliage_mat(name):
    """Pure vertex-colored matte botanical foliage material (zero PNG textures)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.18
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0

    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def basis_from_dir(direction):
    fwd = direction.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(fwd.z) < 0.88 else Vector((1.0, 0.0, 0.0))
    right = fwd.cross(ref).normalized()
    up = right.cross(fwd).normalized()
    return fwd, right, up


def add_branch_tube(bm, points, radii, sides=7, cap_tip=True, flute_base=0.0):
    """Adds a smooth-shaded tapered organic wood tube along points."""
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

        # Subtle root fluting near base of trunk
        base_fac = max(0.0, 1.0 - (i / max(1.0, min(2.0, n_pts - 1)))) if flute_base > 0 else 0.0
        ring = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0
            r_mod = 1.0 + flute_base * base_fac * (0.5 + 0.5 * math.cos(ang * 5.0))
            offset = (binorm * math.cos(ang) + norm * math.sin(ang)) * (rad * r_mod)
            ring.append(bm.verts.new(pt + offset))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.smooth = True

    if cap_tip and len(rings[-1]) >= 3:
        tip_center = points[-1] + (points[-1] - points[-2]).normalized() * radii[-1] * 0.9
        v_tip = bm.verts.new(tip_center)
        last = rings[-1]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((last[s], last[sn], v_tip))
            f.smooth = True


def add_flare_roots(bm, rng, count=5, start_z=0.55, reach_min=0.95, reach_max=1.55, r_base=0.20):
    """Adds curving buttress roots radiating outward and anchoring below z=0."""
    for i in range(count):
        ang = (i / count) * math.pi * 2.0 + rng.uniform(-0.24, 0.24)
        reach = rng.uniform(reach_min, reach_max)
        dx, dy = math.cos(ang), math.sin(ang)
        pts = [
            Vector((dx * r_base * 0.5, dy * r_base * 0.5, start_z)),
            Vector((dx * reach * 0.42, dy * reach * 0.42, start_z * 0.36 + rng.uniform(-0.04, 0.08))),
            Vector((dx * reach * 0.78, dy * reach * 0.78, 0.02)),
            Vector((dx * reach, dy * reach, -0.32)),
        ]
        radii = [r_base, r_base * 0.68, r_base * 0.38, r_base * 0.16]
        add_branch_tube(bm, pts, radii, sides=5, cap_tip=False)


def add_needle_blade(bm, origin, direction, length, width, thickness, arch=0.22, roll=0.0,
                     cup=0.18, segs=3, vert_meta=None):
    """
    Adds a sculpted 3D bevel-edged botanical frond blade / needle wedge:
    Each cross-section has 4 vertices around a diamond-beveled ridge (top crest,
    right edge, bottom keel, left edge) tapering cleanly from stem to sharp tip.
    This gives rich 3D volume, crisp light-catching planes, and zero flat cards.
    """
    fwd, right, up = basis_from_dir(direction)
    cr, sr = math.cos(roll), math.sin(roll)
    r_rot = right * cr + up * sr
    u_rot = -right * sr + up * cr

    # Cross-section ring offsets (segments 0..segs-1, tip point at segs)
    rings = []
    for i in range(segs):
        t = i / segs
        # Broad mid-section leaf silhouette tapering into tip
        w_env = math.sin(max(0.08, t) * math.pi * 0.88) ** 0.65
        if i == 0:
            w_env = 0.52
        hw = width * 0.5 * w_env
        th_top = thickness * 0.65 * (1.0 - t * 0.55)
        th_bot = thickness * 0.45 * (1.0 - t * 0.65)
        ly = t * length
        lz = -arch * (t * t) * length
        edge_drop = -cup * hw

        p_ctr = origin + fwd * ly + u_rot * lz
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
        vert_meta[v_tip] = (1.0, 0.88)

    # Side quads along blade
    for i in range(segs - 1):
        a, b = rings[i], rings[i + 1]
        for s in range(4):
            sn = (s + 1) % 4
            f = bm.faces.new((a[s], a[sn], b[sn], b[s]))
            f.smooth = True

    # Tapered beveled tip fan
    last = rings[-1]
    for s in range(4):
        sn = (s + 1) % 4
        f = bm.faces.new((last[s], last[sn], v_tip))
        f.smooth = True

    # Base cap facing inward toward branch
    b0 = rings[0]
    fb = bm.faces.new((b0[3], b0[2], b0[1], b0[0]))
    fb.smooth = True


def add_frond_pad(bm, rng, center, base_dir, length, width, n_blades=5, arch=0.22,
                  thickness=0.14, spread_yaw=1.35, pitch_jitter=0.18, vert_meta=None):
    """Clusters multiple angled overlapping 3D needle blades into a lush botanical frond pad."""
    fwd, right, up = basis_from_dir(base_dir)
    for b in range(n_blades):
        frac = (b / max(1, n_blades - 1)) - 0.5
        yaw = frac * spread_yaw + rng.uniform(-0.12, 0.12)
        pitch = rng.uniform(-0.08, pitch_jitter) + (0.14 if abs(frac) < 0.25 else -0.04)
        cy, sy = math.cos(yaw), math.sin(yaw)
        cp, sp = math.cos(pitch), math.sin(pitch)
        d = (fwd * cy + right * sy) * cp + up * sp
        scale_len = 1.0 - abs(frac) * 0.26 + rng.uniform(-0.08, 0.08)
        scale_w = 1.0 - abs(frac) * 0.18 + rng.uniform(-0.08, 0.10)
        off = right * (frac * width * 0.20) + up * (0.04 * (1.0 - abs(frac) * 2.0) + rng.uniform(-0.04, 0.04))
        add_needle_blade(
            bm,
            center + off,
            d,
            length=length * scale_len,
            width=width * scale_w,
            thickness=thickness * rng.uniform(0.85, 1.15),
            arch=arch * rng.uniform(0.82, 1.22),
            roll=frac * -0.28 + rng.uniform(-0.16, 0.16),
            cup=0.18,
            segs=3,
            vert_meta=vert_meta,
        )


def apply_crown_vertex_colors(bm, vert_meta, crown_center, crown_radii, c_core, c_mid, c_tip,
                              sun_dir=Vector((0.45, -0.35, 0.82)), frost_mix=0.0, seed=1):
    """
    Writes smooth-shaded linear vertex colors to the `Color` attribute (FLOAT_COLOR)
    transitioning from deep shadowed core -> rich mid green -> sunlit warm/frosted tips.
    """
    rng = random.Random(seed)
    sun = sun_dir.normalized()
    color_layer = bm.verts.layers.float_color.new("Color")
    rx, ry, rz = crown_radii

    for v in bm.verts:
        p = v.co
        rel = Vector(((p.x - crown_center.x) / rx, (p.y - crown_center.y) / ry, (p.z - crown_center.z) / rz))
        rad_t = min(1.0, rel.length)
        height_t = max(0.0, min(1.0, (rel.z + 0.85) / 1.75))

        tip_t, ridge_t = vert_meta.get(v, (0.5, 0.5))
        n_dir = (p - crown_center)
        n_dir.z *= 1.25
        if n_dir.length > 1e-4:
            n_dir.normalize()
        else:
            n_dir = Vector((0, 0, 1))
        sun_t = max(0.0, min(1.0, n_dir.dot(sun) * 0.5 + 0.5))

        # Combine radial exposure, blade tip position, upper ridge face, height & sun angle
        lit = (
            rad_t * 0.34
            + tip_t * 0.28
            + ridge_t * 0.16
            + height_t * 0.14
            + sun_t * 0.18
            + rng.uniform(-0.04, 0.04)
        )
        lit = max(0.0, min(1.0, (lit - 0.14) / 0.82))

        if lit < 0.52:
            col = lerp_vec(c_core, c_mid, lit / 0.52)
        else:
            col = lerp_vec(c_mid, c_tip, (lit - 0.52) / 0.48)

        # Optional alpine snow-frosting strictly on upward-facing outer wedge crests
        if frost_mix > 0.0:
            frost = max(0.0, (ridge_t - 0.55) / 0.45) * max(0.0, (tip_t - 0.18) / 0.82)
            frost *= max(0.0, (sun_t - 0.22) / 0.78) * (0.45 + 0.55 * height_t)
            frost = max(0.0, min(1.0, frost * frost_mix))
            col = lerp_vec(col, c_tip, frost)

        v[color_layer] = (col.x, col.y, col.z, 1.0)


def apply_blended_foliage_normals(obj, center, up_bias=0.40, blend=0.68):
    """Blends outward spherical canopy normals with true 3D blade normals for lush volume."""
    mesh = obj.data
    mesh.calc_normals_split()
    custom_normals = []
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            loop = mesh.loops[li]
            p = mesh.vertices[loop.vertex_index].co
            sph = (p - center)
            sph.z += up_bias * max(1.0, sph.length)
            if sph.length < 1e-4:
                sph = Vector((0.0, 0.0, 1.0))
            else:
                sph.normalize()
            geo = loop.normal
            if geo.length < 1e-4:
                geo = sph
            n = (sph * blend + geo * (1.0 - blend)).normalized()
            custom_normals.append(n)
    mesh.normals_split_custom_set(custom_normals)


def make_mesh_object(name, bm, mat):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    # Set smooth shading on all polygons
    for p in mesh.polygons:
        p.use_smooth = True
    # Ensure Color attribute is active if present
    if "Color" in mesh.color_attributes:
        mesh.color_attributes.active_color = mesh.color_attributes["Color"]
        mesh.color_attributes.render_color_index = list(mesh.color_attributes.keys()).index("Color")
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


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
    print(f"[Trees] Exported {path} ({os.path.getsize(path):,} bytes)")


# ---------------------------------------------------------------------------
# 1. MEDITERRANEAN UMBRELLA STONE PINE
# ---------------------------------------------------------------------------
def build_stone_pine():
    clear_scene()
    rng = random.Random(42)
    bm_bark = bmesh.new()
    bm_leaf = bmesh.new()
    vert_meta = {}

    # Anchored curving trunk with flared buttress roots
    add_flare_roots(bm_bark, rng, count=5, start_z=0.72, reach_min=0.95, reach_max=1.55, r_base=0.22)
    trunk_pts = [
        Vector((0.0, 0.0, -0.35)),
        Vector((0.06, -0.04, 1.35)),
        Vector((-0.16, 0.10, 3.05)),
        Vector((0.14, 0.08, 4.75)),
        Vector((0.08, -0.06, 6.05)),
        Vector((-0.02, 0.04, 6.95)),
    ]
    trunk_r = [0.46, 0.34, 0.28, 0.25, 0.22, 0.18]
    add_branch_tube(bm_bark, trunk_pts, trunk_r, sides=8, cap_tip=True, flute_base=0.14)

    # Crooked primary umbrella limbs + forked secondary limbs
    canopy_tips = []
    n_limbs = 8
    for i in range(n_limbs):
        ang = (i / n_limbs) * math.pi * 2.0 + rng.uniform(-0.18, 0.18)
        base = trunk_pts[-1] + Vector((0.0, 0.0, rng.uniform(-0.75, 0.05)))
        reach = rng.uniform(2.7, 3.9)
        height = rng.uniform(1.6, 2.55)
        mid = base + Vector((
            math.cos(ang + rng.uniform(-0.15, 0.15)) * reach * 0.50,
            math.sin(ang + rng.uniform(-0.15, 0.15)) * reach * 0.50,
            height * 0.62,
        ))
        tip = base + Vector((
            math.cos(ang) * reach,
            math.sin(ang) * reach,
            height,
        ))
        add_branch_tube(bm_bark, [base, mid, tip], [0.16, 0.10, 0.045], sides=6)
        canopy_tips.append((tip, Vector((math.cos(ang), math.sin(ang), 0.32)).normalized(), 1.0))

        # Two crooked secondary forks per primary limb
        for sf in (-0.52, 0.52):
            sang = ang + sf + rng.uniform(-0.14, 0.14)
            s_reach = rng.uniform(1.45, 2.25)
            s_h = rng.uniform(0.85, 1.55)
            smid = mid + Vector((math.cos(sang) * s_reach * 0.52, math.sin(sang) * s_reach * 0.52, s_h * 0.58))
            stip = mid + Vector((math.cos(sang) * s_reach, math.sin(sang) * s_reach, s_h))
            add_branch_tube(bm_bark, [mid, smid, stip], [0.095, 0.06, 0.032], sides=5)
            canopy_tips.append((stip, Vector((math.cos(sang), math.sin(sang), 0.38)).normalized(), 0.88))

    # Central crown riser limb so umbrella dome has lush volume
    crown_top = trunk_pts[-1] + Vector((0.05, -0.04, 2.35))
    add_branch_tube(bm_bark, [trunk_pts[-1], trunk_pts[-1] + Vector((-0.08, 0.06, 1.2)), crown_top], [0.14, 0.09, 0.04], sides=6)
    for k in range(5):
        ang = (k / 5.0) * math.pi * 2.0 + rng.uniform(-0.2, 0.2)
        canopy_tips.append((
            crown_top + Vector((math.cos(ang) * 0.85, math.sin(ang) * 0.85, rng.uniform(-0.1, 0.35))),
            Vector((math.cos(ang) * 0.85, math.sin(ang) * 0.85, 0.45)).normalized(),
            0.96,
        ))

    # Sculpted 3D overlapping pine needle frond pads radiating from every branch tip
    for (tip, out_dir, sc) in canopy_tips:
        for tier_idx, (pitch_off, z_off, len_sc) in enumerate(((0.08, -0.10, 1.05), (0.34, 0.24, 0.88))):
            yaw_off = rng.uniform(-0.55, 0.55) + tier_idx * 0.45
            ang = math.atan2(out_dir.y, out_dir.x) + yaw_off
            d = Vector((math.cos(ang), math.sin(ang), pitch_off + rng.uniform(-0.08, 0.12))).normalized()
            add_frond_pad(
                bm_leaf,
                rng,
                tip + Vector((rng.uniform(-0.28, 0.28), rng.uniform(-0.28, 0.28), z_off)),
                d,
                length=rng.uniform(1.45, 1.95) * sc * len_sc,
                width=rng.uniform(0.76, 1.02) * sc,
                n_blades=rng.randint(4, 5),
                arch=rng.uniform(0.14, 0.28),
                thickness=rng.uniform(0.20, 0.30),
                spread_yaw=rng.uniform(1.45, 1.95),
                pitch_jitter=0.20,
                vert_meta=vert_meta,
            )

    c_core = hex_to_linear("#1a2b14")
    c_mid = hex_to_linear("#355224")
    c_tip = hex_to_linear("#4f6e2d")
    apply_crown_vertex_colors(
        bm_leaf, vert_meta,
        crown_center=Vector((0.0, 0.0, 8.75)),
        crown_radii=(4.8, 4.8, 2.1),
        c_core=c_core, c_mid=c_mid, c_tip=c_tip,
        frost_mix=0.0, seed=42,
    )

    make_mesh_object("PineBark", bm_bark, make_bark_mat("BarkMat", "#3c291c"))
    o_leaf = make_mesh_object("PineFoliage", bm_leaf, make_foliage_mat("StonePineLeaf"))
    apply_blended_foliage_normals(o_leaf, Vector((0.0, 0.0, 8.4)), up_bias=0.48, blend=0.66)
    export_glb("tree_stone_pine.glb")


# ---------------------------------------------------------------------------
# 2. TUSCAN FLAME CYPRESS
# ---------------------------------------------------------------------------
def build_cypress():
    clear_scene()
    rng = random.Random(77)
    bm_bark = bmesh.new()
    bm_leaf = bmesh.new()
    vert_meta = {}

    add_flare_roots(bm_bark, rng, count=4, start_z=0.55, reach_min=0.52, reach_max=0.82, r_base=0.14)
    trunk_pts = [
        Vector((0.0, 0.0, -0.30)),
        Vector((0.04, -0.02, 2.8)),
        Vector((-0.05, 0.04, 6.2)),
        Vector((0.02, -0.02, 9.8)),
    ]
    add_branch_tube(bm_bark, trunk_pts, [0.24, 0.16, 0.10, 0.035], sides=7, cap_tip=True, flute_base=0.10)

    # Interior ascending short limbs + dense flame-shaped 3D scale-leaf wedges
    n_tiers = 14
    for tier in range(n_tiers):
        t = tier / (n_tiers - 1)
        z = 1.45 + t * 8.65
        # Classic tapered cypress flame silhouette
        r_max = 1.22 * (math.sin(max(0.08, t * 0.94 + 0.06) * math.pi) ** 0.68) * (1.0 - t * 0.22) + 0.16
        n_clusters = 6 if t < 0.72 else (4 if t < 0.9 else 3)
        for k in range(n_clusters):
            ang = (k / n_clusters) * math.pi * 2.0 + tier * 0.67 + rng.uniform(-0.20, 0.20)
            rad_off = r_max * rng.uniform(0.18, 0.42)
            base = Vector((0.0, 0.0, z - 0.35))
            tip = Vector((math.cos(ang) * rad_off, math.sin(ang) * rad_off, z + 0.15))
            if tier < n_tiers - 2:
                add_branch_tube(bm_bark, [base, tip], [0.048, 0.022], sides=4, cap_tip=False)

            out_dir = Vector((math.cos(ang) * (0.46 - t * 0.22), math.sin(ang) * (0.46 - t * 0.22), 0.92)).normalized()
            add_frond_pad(
                bm_leaf,
                rng,
                tip + Vector((math.cos(ang) * r_max * 0.12, math.sin(ang) * r_max * 0.12, rng.uniform(-0.18, 0.18))),
                out_dir,
                length=rng.uniform(1.25, 1.75) * (0.72 + 0.35 * (1.0 - t * 0.55)),
                width=rng.uniform(0.46, 0.66) * (0.55 + 0.55 * (r_max / 1.22)),
                n_blades=3 if t > 0.72 else 4,
                arch=-0.16,
                thickness=rng.uniform(0.18, 0.26),
                spread_yaw=rng.uniform(0.72, 1.08),
                pitch_jitter=0.14,
                vert_meta=vert_meta,
            )

    # Narrow sculpted flame tip tuft
    for k in range(3):
        ang = (k / 3.0) * math.pi * 2.0 + rng.uniform(-0.2, 0.2)
        add_needle_blade(
            bm_leaf,
            Vector((math.cos(ang) * 0.08, math.sin(ang) * 0.08, 9.85)),
            Vector((math.cos(ang) * 0.14, math.sin(ang) * 0.14, 1.0)).normalized(),
            length=1.45, width=0.38, thickness=0.16, arch=-0.06, segs=3, vert_meta=vert_meta,
        )

    c_core = hex_to_linear("#1a2b14")
    c_mid = hex_to_linear("#233d1e")
    c_tip = hex_to_linear("#2d4a26")
    apply_crown_vertex_colors(
        bm_leaf, vert_meta,
        crown_center=Vector((0.0, 0.0, 5.7)),
        crown_radii=(1.65, 1.65, 5.1),
        c_core=c_core, c_mid=c_mid, c_tip=c_tip,
        frost_mix=0.0, seed=77,
    )

    make_mesh_object("CypressBark", bm_bark, make_bark_mat("BarkMat", "#38261a"))
    o_leaf = make_mesh_object("CypressFoliage", bm_leaf, make_foliage_mat("CypressLeaf"))
    apply_blended_foliage_normals(o_leaf, Vector((0.0, 0.0, 5.7)), up_bias=0.22, blend=0.64)
    export_glb("tree_cypress.glb")


# ---------------------------------------------------------------------------
# 3. FROSTED ALPINE SPRUCE / PINE
# ---------------------------------------------------------------------------
def build_alpine_pine():
    clear_scene()
    rng = random.Random(108)
    bm_bark = bmesh.new()
    bm_leaf = bmesh.new()
    vert_meta = {}

    add_flare_roots(bm_bark, rng, count=5, start_z=0.62, reach_min=0.80, reach_max=1.35, r_base=0.18)
    trunk_pts = [
        Vector((0.0, 0.0, -0.35)),
        Vector((0.05, -0.04, 3.2)),
        Vector((-0.07, 0.06, 6.8)),
        Vector((0.03, -0.02, 9.8)),
        Vector((0.0, 0.0, 11.4)),
    ]
    add_branch_tube(bm_bark, trunk_pts, [0.35, 0.24, 0.16, 0.085, 0.03], sides=7, cap_tip=True, flute_base=0.12)

    # Whorled drooping boughs + layered multi-blade snow-frosted conifer needle wedges
    n_tiers = 10
    for tier in range(n_tiers):
        t = tier / (n_tiers - 1)
        z = 1.85 + t * 8.65
        reach = (1.0 - t * 0.78) * 3.15 + 0.48
        n_boughs = 7 if tier < 3 else (6 if tier < 6 else (5 if tier < 8 else 4))
        for k in range(n_boughs):
            ang = (k / n_boughs) * math.pi * 2.0 + tier * 0.58 + rng.uniform(-0.18, 0.18)
            dx, dy = math.cos(ang), math.sin(ang)
            b_base = Vector((0.0, 0.0, z))
            b_mid = Vector((dx * reach * 0.52, dy * reach * 0.52, z - reach * 0.14 + t * 0.18))
            b_tip = Vector((dx * reach, dy * reach, z - reach * 0.18 + t * 0.34))
            add_branch_tube(bm_bark, [b_base, b_mid, b_tip], [0.085 * (1.0 - t * 0.55), 0.05 * (1.0 - t * 0.5), 0.022], sides=5)

            # Outward drooping bough direction (gently sweeps up near top)
            b_dir = (b_tip - b_base).normalized()
            add_frond_pad(
                bm_leaf,
                rng,
                b_mid * 0.45 + b_base * 0.55 + Vector((0.0, 0.0, 0.08)),
                b_dir,
                length=reach * rng.uniform(0.88, 1.08),
                width=rng.uniform(0.62, 0.86) * (0.62 + 0.48 * (1.0 - t * 0.55)),
                n_blades=3 if t > 0.75 else 4,
                arch=0.22 - t * 0.12,
                thickness=rng.uniform(0.18, 0.28) * (0.72 + 0.35 * (1.0 - t * 0.45)),
                spread_yaw=rng.uniform(1.05, 1.48),
                pitch_jitter=0.10,
                vert_meta=vert_meta,
            )

            # Secondary outer drooping needle spray cluster
            if t < 0.82:
                add_frond_pad(
                    bm_leaf,
                    rng,
                    b_mid + Vector((0.0, 0.0, 0.04)),
                    (b_dir + Vector((0.0, 0.0, 0.12))).normalized(),
                    length=reach * rng.uniform(0.55, 0.72),
                    width=rng.uniform(0.50, 0.68) * (0.65 + 0.42 * (1.0 - t * 0.5)),
                    n_blades=3,
                    arch=0.28 - t * 0.14,
                    thickness=rng.uniform(0.16, 0.24),
                    spread_yaw=rng.uniform(1.15, 1.55),
                    pitch_jitter=0.08,
                    vert_meta=vert_meta,
                )

    # Frosted spire cluster at the apex
    for k in range(4):
        ang = (k / 4.0) * math.pi * 2.0 + rng.uniform(-0.2, 0.2)
        add_needle_blade(
            bm_leaf,
            Vector((0.0, 0.0, 10.65)),
            Vector((math.cos(ang) * 0.34, math.sin(ang) * 0.34, 0.94)).normalized(),
            length=1.45, width=0.42, thickness=0.18, arch=0.06, segs=3, vert_meta=vert_meta,
        )

    c_core = hex_to_linear("#1a2b14")
    c_mid = hex_to_linear("#264334")
    c_frost = hex_to_linear("#dbeaf5")
    apply_crown_vertex_colors(
        bm_leaf, vert_meta,
        crown_center=Vector((0.0, 0.0, 5.8)),
        crown_radii=(3.8, 3.8, 5.4),
        c_core=c_core, c_mid=c_mid, c_tip=c_frost,
        frost_mix=0.92, seed=108,
    )

    make_mesh_object("AlpineBark", bm_bark, make_bark_mat("BarkMat", "#36251a"))
    o_leaf = make_mesh_object("AlpineFoliage", bm_leaf, make_foliage_mat("AlpineLeaf"))
    apply_blended_foliage_normals(o_leaf, Vector((0.0, 0.0, 5.6)), up_bias=0.38, blend=0.62)
    export_glb("tree_alpine_pine.glb")


if __name__ == "__main__":
    build_stone_pine()
    build_cypress()
    build_alpine_pine()
    print("[Trees] All pure-color 3D geometric botanical GLB trees built successfully!")
