"""
Costruisce gli oggetti 3D di Spool e li esporta in public/models/props.glb.

Uso (dalla cartella del progetto):
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P blender/build_props.py

Ogni oggetto ha un nome fisso che il gioco usa per trovarlo. Convenzioni (in coordinate del gioco, Y in alto):
  - rocchetto_corpo, rocchetto_gamba  scala reale; il corpo ha l'origine al centro della capsula,
                                      la gamba all'anca. Guardano verso +Z del gioco (-Y in Blender).
  - flangia      raggio 1, spessore 0.1, origine al centro: il gioco la scala per ogni rocchetto.
  - anima        il filo avvolto: raggio 1, altezza 1, origine al centro.
  - bottone      raggio 1, spessore 0.31, origine al centro, quattro fori veri.
  - spillo       lungo 1, punta all'origine, testa in alto.
  - ditale       raggio di base 1, alto 1.5, origine alla base.
  - puntaspilli  raggio 1 come una sfera, origine al centro: segue il collider a sfera del gioco.
  - lama, impugnatura, macchina  scala reale; la macchina ha l'origine alla base.
  - ago          barra e ago della macchina, punta all'origine (sulla macchina: x -32, quota 18 dalla base).
  - piedino      il premistoffa, origine al centro (sulla macchina: x -32, quota 12.7, z +0.5 nel gioco).
  - ferro        ferro da stiro a scala reale: lungo 6 (punta verso +X di Blender), largo 4.6, piastra e
                 scocca alte 1.75, manico dietro alto fino a 3.35. Origine al centro della piastra, in basso.
  - molletta     molletta da bucato lunga 1, origine in fondo, ganasce in alto.
  - gomitolo     gomitolo di raggio 1, origine al centro, capo del filo verso +x a quota -0,78;
                 il filo usa il materiale "filo".
  - manichino    manichino da sarta a scala del gioco, origine alla base sul tavolo; il busto (materiale
                 "tessuto") segue MANICHINO_PROFILO, il pomolo in cima arriva a quota 41.6.
  - tarma        corpo della tarma, testa verso +Z del gioco, origine all'attacco delle ali.
  - tarma_ala    ala destra (verso +X), cerniera all'origine: il gioco la specchia per la sinistra.
I materiali hanno nomi che il gioco riconosce per applicare le sue texture (legno, filo, ditale, tessuto).
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "models", "props.glb")
RENDERS = os.path.join(HERE, "renders")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------------------------------------------------------------- utilità

def srgb(hex_color):
    """Esadecimale sRGB → RGBA lineare, come vuole Blender."""
    h = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def material(name, color, metal=0.0, rough=0.5):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = srgb(color)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    m.diffuse_color = srgb(color)  # per il render di controllo in Workbench
    return m


M = {
    "legno": material("legno", "#b07a48", 0, 0.65),
    "filo": material("filo", "#c8372d", 0, 0.85),
    "foro": material("foro", "#4a2c17", 0, 1.0),
    "bianco": material("occhio", "#fffaf0", 0, 0.25),
    "nero": material("nero", "#1a1210", 0, 0.2),
    "guance": material("guance", "#f08a7a", 0, 0.6),
    "bottone": material("bottone", "#2f6f8f", 0, 0.35),
    "acciaio": material("acciaio", "#d8dde3", 1, 0.22),
    "testa": material("testa", "#c8372d", 0, 0.25),
    "ditale": material("ditale", "#b9bcc2", 0.85, 0.35),
    "tessuto": material("tessuto", "#e8743b", 0, 0.95),
    "feltro": material("feltro", "#4f8a3c", 0, 0.95),
    "plastica": material("plastica_nera", "#2b2b2f", 0, 0.45),
    "smalto": material("smalto", "#1f2a26", 0.35, 0.3),
    "oro": material("oro", "#c99a3c", 1, 0.3),
    "ferro": material("ferro", "#7cc6c0", 0.1, 0.3),
    "manico": material("manico", "#f3e6cf", 0, 0.4),
    "molla": material("molla", "#c9ced4", 1, 0.25),
    "tarma": material("tarma", "#8d7a5e", 0, 0.9),
    "ala": material("ala", "#cdb892", 0, 0.8),
    "macchia": material("macchia", "#6b5a44", 0, 0.85),
}


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def select(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def set_material(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def apply_modifiers(obj):
    select(obj)
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def bevel(obj, width, segments=3, angle=40):
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle)
    apply_modifiers(obj)


def finish(obj, name, angle=35):
    """Applica le trasformazioni (l'origine resta quella del mondo), ammorbidisce e dà il nome definitivo."""
    select(obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    obj.name = name
    obj.data.name = name
    return obj


def join(objs, name):
    select(*objs)
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    return obj


def cylinder(r, depth, z=0.0, mat=None, verts=48, x=0.0, y=0.0, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=(x, y, z))
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=(x, y, z))
    obj = bpy.context.view_layer.objects.active
    if mat:
        set_material(obj, mat)
    return obj


def sphere(r, loc, mat, seg=32, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=loc)
    obj = bpy.context.view_layer.objects.active
    set_material(obj, mat)
    return obj


def box(size, loc, mat, bevel_width=0.0, segments=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.view_layer.objects.active
    obj.scale = size
    select(obj)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    set_material(obj, mat)
    if bevel_width:
        bevel(obj, bevel_width, segments)
    return obj


def lathe(name, profile, mat, steps=64):
    """Rivoluzione di un profilo (raggio, quota) attorno all'asse Z."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0.0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1),
                   angle=2 * math.pi, steps=steps, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link(bpy.data.objects.new(name, me))
    set_material(obj, mat)
    return obj


def cylinder_uv(obj, z_min, z_max, u_repeat=1.0):
    """UV cilindriche: u attorno all'asse, v lungo l'altezza (per le texture disegnate dal gioco)."""
    me = obj.data
    uv = me.uv_layers.new(name="UVMap") if not me.uv_layers else me.uv_layers[0]
    for poly in me.polygons:
        us = []
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            us.append((math.atan2(co.y, co.x) / (2 * math.pi) + 0.5, li, co.z))
        span = max(u for u, _, _ in us) - min(u for u, _, _ in us)
        for u, li, z in us:
            if span > 0.5 and u < 0.5:
                u += 1.0
            uv.data[li].uv = (u * u_repeat, (z - z_min) / (z_max - z_min))


def boolean_difference(obj, cutter):
    mod = obj.modifiers.new("buchi", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    apply_modifiers(obj)
    bpy.data.objects.remove(cutter, do_unlink=True)


# ---------------------------------------------------------------- pezzi del rocchetto

def flangia():
    disc = cylinder(1.0, 0.1, mat=M["legno"], verts=64)
    hole = cylinder(0.22, 0.3, mat=M["legno"], verts=32)
    boolean_difference(disc, hole)
    bevel(disc, 0.025, 3)
    # Fondo scuro del foro, appena sotto la faccia superiore.
    plug = cylinder(0.225, 0.06, z=0.0, mat=M["foro"], verts=32)
    return finish(join([disc, plug], "flangia"), "flangia")


def anima():
    # Il filo avvolto non è mai un cilindro perfetto: un filo di pancia nel mezzo.
    profile = [(0.0, 0.5), (0.97, 0.5), (1.0, 0.45)]
    profile += [(1.0 + 0.025 * math.sin(math.pi * (0.45 - z) / 0.9), z) for z in (0.3, 0.1, -0.1, -0.3)]
    profile += [(1.0, -0.45), (0.97, -0.5), (0.0, -0.5)]
    core = lathe("anima", profile, M["filo"], steps=64)
    cylinder_uv(core, -0.5, 0.5)
    return finish(core, "anima", angle=30)


def bottone(name="bottone"):
    profile = [
        (0.0, 0.08), (0.5, 0.08), (0.62, 0.095), (0.72, 0.14), (0.82, 0.155),
        (0.92, 0.135), (0.985, 0.08), (1.0, 0.0), (0.985, -0.08), (0.94, -0.13),
        (0.85, -0.15), (0.0, -0.15),
    ]
    # 40 passi e fori a 12 lati: è il pezzo più ripetuto (bottoni da raccogliere, pile, piattaforme, piedi di
    # Spool); con 64 e 20 erano 1840 triangoli l'uno. Ai bordi lo smussato morbido nasconde gli spigoli.
    disc = lathe(name, profile, M["bottone"], steps=40)
    cutters = [cylinder(0.09, 0.6, x=x, y=y, verts=12) for x in (-0.21, 0.21) for y in (-0.21, 0.21)]
    boolean_difference(disc, join(cutters, "fori"))
    return finish(disc, name, angle=50)


def rocchetto():
    parts = []
    core = cylinder(0.36, 0.8, z=0.07, mat=M["filo"], verts=40)
    parts.append(core)
    for z in (0.53, -0.39):
        f = cylinder(0.5, 0.12, z=z, mat=M["legno"], verts=48)
        bevel(f, 0.03, 3)
        parts.append(f)
    hole = cylinder(0.12, 0.02, z=0.592, mat=M["foro"], verts=24)
    parts.append(hole)
    # Occhi verso -Y di Blender, che nel gioco è +Z.
    for side in (-1, 1):
        eye = sphere(0.13, (side * 0.15, -0.31, 0.24), M["bianco"])
        eye.scale = (1, 0.55, 1.1)
        pupil = sphere(0.065, (side * 0.14, -0.37, 0.22), M["nero"], 20, 10)
        pupil.scale = (1, 0.6, 1.1)
        shine = sphere(0.022, (side * 0.14 + 0.025, -0.405, 0.255), M["bianco"], 12, 6)
        cheek = sphere(0.06, (side * 0.27, -0.29, 0.08), M["guance"], 16, 8)
        cheek.scale = (1, 0.35, 0.6)
        parts += [eye, pupil, shine, cheek]
    # Il capo del filo: esce dall'avvolgimento e ricade dietro.
    curve = bpy.data.curves.new("capo", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.025
    curve.bevel_resolution = 2
    spline = curve.splines.new("BEZIER")
    pts = [(0.3, 0.2, 0.25), (0.22, 0.42, 0.05), (0.12, 0.55, -0.3)]
    spline.bezier_points.add(len(pts) - 1)
    for bp, p in zip(spline.bezier_points, pts):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    tail = link(bpy.data.objects.new("capo", curve))
    select(tail)
    bpy.ops.object.convert(target="MESH")
    tail = bpy.context.view_layer.objects.active
    set_material(tail, M["filo"])
    parts.append(tail)
    body = finish(join(parts, "rocchetto_corpo"), "rocchetto_corpo")

    stick = cylinder(0.04, 0.2, z=-0.1, mat=M["nero"], verts=12)
    foot = bottone("piede")
    foot.scale = (0.16, 0.16, 0.3)
    foot.location = (0, -0.04, -0.23)
    select(foot)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
    leg = finish(join([stick, foot], "rocchetto_gamba"), "rocchetto_gamba", angle=50)
    return body, leg


# ---------------------------------------------------------------- oggetti della sartoria

def spillo():
    shaft = cylinder(0.018, 0.86, z=0.48, mat=M["acciaio"], verts=12)
    tip = cylinder(0.018, 0.05, z=0.025, mat=M["acciaio"], verts=12, r2=0.0)
    tip.rotation_euler = (math.pi, 0, 0)
    head = sphere(0.1, (0, 0, 0.94), M["testa"], 24, 12)
    return finish(join([shaft, tip, head], "spillo"), "spillo", angle=60)


def ditale():
    profile = [
        (0.0, 1.5), (0.35, 1.49), (0.6, 1.45), (0.78, 1.37), (0.88, 1.25),
        (0.9, 1.15), (0.97, 0.2), (1.02, 0.17), (1.05, 0.1), (1.04, 0.03),
        (1.0, 0.0), (0.0, 0.0),
    ]
    obj = lathe("ditale", profile, M["ditale"], steps=72)
    cylinder_uv(obj, 0.0, 1.5, u_repeat=1.0)
    return finish(obj, "ditale", angle=40)


def puntaspilli():
    """Puntaspilli a pomodoro: otto spicchi e la corona di feltro in cima."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1.0)
    ball = bpy.context.view_layer.objects.active
    set_material(ball, M["tessuto"])
    for v in ball.data.vertices:
        co = v.co
        theta = math.atan2(co.y, co.x)
        lat = math.sqrt(max(0.0, 1 - co.z * co.z))
        groove = (1 - math.cos(8 * theta)) / 2
        v.co = co * (1 - 0.035 * groove ** 3 * lat)
    cylinder_uv(ball, -1.0, 1.0, u_repeat=1.0)

    bm = bmesh.new()
    pts = []
    for i in range(12):
        a = i / 12 * 2 * math.pi
        r = 0.42 if i % 2 == 0 else 0.16
        pts.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, 0)))
    face = bm.faces.new(pts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]:
        v.co.z += 0.03
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("corona")
    bm.to_mesh(me)
    bm.free()
    crown = link(bpy.data.objects.new("corona", me))
    set_material(crown, M["feltro"])
    # Le punte della corona seguono la curva della sfera.
    for v in crown.data.vertices:
        d = math.hypot(v.co.x, v.co.y)
        v.co.z += math.sqrt(max(0.0, 1 - d * d)) - 0.005
    stem = cylinder(0.05, 0.12, z=1.04, mat=M["feltro"], verts=12)
    return finish(join([ball, crown, stem], "puntaspilli"), "puntaspilli", angle=50)


def lama():
    """Lama a scala reale: larga 1.4, lunga 16, spessa 0.16; in Blender la lunghezza è lungo Y."""
    w, half, t = 0.7, 8.0, 0.16
    outline = [(-w, -half), (w, -half), (w, half * 0.55), (w * 0.35, half), (-w * 0.2, half), (-w, half * 0.2)]
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, -t / 2)) for x, y in outline]
    face = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]:
        v.co.z += t
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("lama")
    bm.to_mesh(me)
    bm.free()
    blade = link(bpy.data.objects.new("lama", me))
    set_material(blade, M["acciaio"])
    bevel(blade, 0.04, 2, angle=30)
    return finish(blade, "lama", angle=30)


def impugnatura():
    bpy.ops.mesh.primitive_torus_add(major_radius=1.6, minor_radius=0.32, major_segments=48, minor_segments=14)
    ring = bpy.context.view_layer.objects.active
    ring.scale = (1.25, 1.0, 1.0)
    set_material(ring, M["plastica"])
    return finish(ring, "impugnatura", angle=60)


def macchina():
    """Macchina da cucire d'epoca, generica e senza marchi. Scala reale, origine alla base."""
    parts = [
        box((80, 34, 6), (0, 0, 3), M["legno"], 0.8),
        box((70, 24, 5), (0, 0, 8.5), M["smalto"], 1.5),
        box((14, 16, 40), (24, 0, 31), M["smalto"], 3.5, 4),
        box((56, 14, 13), (-2, 0, 50), M["smalto"], 4.5, 5),
        box((12, 14, 22), (-30, 0, 42), M["smalto"], 3.0, 4),
        box((57.5, 14.4, 0.7), (-2, 0, 44.6), M["oro"]),
        box((14.4, 16.4, 0.7), (24, 0, 18), M["oro"]),
        box((14.4, 16.4, 0.7), (24, 0, 22), M["oro"]),
        box((40, 14.3, 0.5), (-4, 0, 55.2), M["oro"]),
        # Piastra dell'ago: a filo del piano come su una macchina vera, sporge di 0,2 (prima 1,2, e Spool la
        # attraversava). Il livello 2 le dà un collider (Builder.sewingMachine).
        box((6, 10, 0.4), (-32, 0, 11.0), M["acciaio"], 0.08),
    ]
    # Volano con raggi.
    rim = None
    bpy.ops.mesh.primitive_torus_add(major_radius=8.5, minor_radius=0.9, major_segments=64, minor_segments=12,
                                     location=(33, 0, 44), rotation=(0, math.pi / 2, 0))
    rim = bpy.context.view_layer.objects.active
    set_material(rim, M["smalto"])
    parts.append(rim)
    hub = cylinder(1.6, 3, mat=M["acciaio"], verts=24)
    hub.location = (33, 0, 44)
    hub.rotation_euler = (0, math.pi / 2, 0)
    parts.append(hub)
    for i in range(5):
        a = i / 5 * 2 * math.pi
        spoke = box((1.0, 0.9, 8), (33, 0, 44), M["smalto"])
        spoke.rotation_euler = (a, 0, 0)
        spoke.location = (33, math.sin(a) * -4, 44 + math.cos(a) * 4)
        parts.append(spoke)
    # Ago e piedino sono oggetti a parte (ago(), piedino()): il livello 2 fa muovere l'ago.
    # Portarocchetto in cima, con un rocchetto di filo rosso.
    pin = cylinder(0.4, 6, z=59, x=14, mat=M["acciaio"], verts=12)
    spool_core = cylinder(2.5, 6, z=60.6, x=14, mat=M["filo"], verts=40)
    spool_bottom = cylinder(3, 0.6, z=57.3, x=14, mat=M["legno"], verts=48)
    spool_top = cylinder(3, 0.6, z=63.9, x=14, mat=M["legno"], verts=48)
    parts += [pin, spool_core, spool_bottom, spool_top]
    for p in parts:
        select(p)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return finish(join(parts, "macchina"), "macchina", angle=40)


def ago():
    """Barra e ago della macchina, con la punta all'origine. Sulla macchina va a (-32, 0, 18) di Blender."""
    bar = cylinder(0.7, 10, z=11, mat=M["acciaio"], verts=16)
    needle = cylinder(0.35, 6, z=3, mat=M["acciaio"], verts=12, r2=0.08)
    needle.rotation_euler = (math.pi, 0, 0)
    select(needle)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return finish(join([bar, needle], "ago"), "ago", angle=50)


def piedino():
    """Piedino premistoffa, origine al centro. Sulla macchina va a (-32, -0.5, 12.7) di Blender."""
    return finish(box((3, 5, 0.8), (0, 0, 0), M["acciaio"], 0.2), "piedino")


def prism(name, outline, z0, z1, mat):
    """Prisma da un contorno (x, y) chiuso, tra le quote z0 e z1."""
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, z0)) for x, y in outline]
    face = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]:
        v.co.z = z1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link(bpy.data.objects.new(name, me))
    set_material(obj, mat)
    return obj


def iron_outline(half_len, half_w, inset=0.0):
    """Pianta del ferro: dietro dritto, davanti a punta arrotondata verso +X."""
    pts = [(-half_len + inset, -half_w + inset)]
    for i in range(13):
        a = i / 12
        # Dal fianco destro alla punta e al fianco sinistro: una curva a ogiva.
        y = (-half_w + inset) * math.cos(a * math.pi / 2) if a < 1 else 0.0
        pts.append((-0.2 + (half_len - inset + 0.2) * math.sin(a * math.pi / 2), y))
    for x, y in reversed(pts[1:-1]):
        pts.append((x, -y))
    pts.append((-half_len + inset, half_w - inset))
    return pts


def ferro():
    """Ferro da stiro gigante: piastra d'acciaio, scocca turchese, manico color crema sulla parte dietro."""
    sole = prism("piastra", iron_outline(3.0, 2.3), 0.0, 0.35, M["acciaio"])
    bevel(sole, 0.06, 2, angle=30)
    shell = prism("scocca", iron_outline(3.0, 2.3, 0.12), 0.35, 1.75, M["ferro"])
    bevel(shell, 0.28, 4, angle=30)
    grip = box((2.6, 0.9, 0.42), (-1.5, 0, 3.13), M["manico"], 0.18, 4)
    rear_post = box((0.55, 0.8, 1.5), (-2.5, 0, 2.4), M["manico"], 0.15, 3)
    front_post = box((0.55, 0.8, 1.5), (-0.5, 0, 2.4), M["manico"], 0.15, 3)
    dial = cylinder(0.45, 0.25, z=1.8, x=-1.5, y=1.55, mat=M["manico"], verts=24)
    mark = box((0.1, 0.5, 0.06), (-1.5, 1.75, 1.95), M["nero"])
    cord = cylinder(0.18, 1.6, z=1.0, x=-3.6, mat=M["plastica"], verts=12)
    cord.rotation_euler = (0, math.radians(70), 0)
    parts = [sole, shell, grip, rear_post, front_post, dial, mark, cord]
    for p in parts:
        select(p)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return finish(join(parts, "ferro"), "ferro", angle=40)


def molletta():
    """Molletta di legno lunga 1: due rebbi e la molla d'acciaio, origine in fondo."""
    parts = []
    for side in (-1, 1):
        prong = box((0.16, 0.11, 1.0), (0, side * 0.075, 0.5), M["legno"], 0.03, 2)
        # Le ganasce in alto si stringono sul filo, la coda in basso si allarga un poco.
        prong.rotation_euler = (side * math.radians(3), 0, 0)
        parts.append(prong)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.12, minor_radius=0.025, major_segments=24, minor_segments=8,
                                     location=(0, 0, 0.42), rotation=(0, math.pi / 2, 0))
    spring = bpy.context.view_layer.objects.active
    set_material(spring, M["molla"])
    parts.append(spring)
    for p in parts:
        select(p)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return finish(join(parts, "molletta"), "molletta", angle=50)


def gomitolo():
    """
    Gomitolo di raggio 1: un'anima sferica coperta da fasce di filo avvolte in direzioni diverse, una sopra
    l'altra, più il capo del filo che scende e si appoggia a terra verso +x (a quota -0,78: i gomitoli del
    gioco affondano un po' sotto il fondo del cesto). Nelle UV delle fasce u corre lungo la fascia e v la
    attraversa da 0 a 0,25: le righe della texture del filo (orizzontali) diventano i fili paralleli.
    """
    import random
    rng = random.Random(11)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    def quad(a, b, c, d, uvs):
        f = bm.faces.new((a, b, c, d))
        for loop, co in zip(f.loops, uvs):
            loop[uv].uv = co

    seg, rows = 48, 5
    for k in range(14):
        n = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        e1 = n.orthogonal().normalized()
        e2 = n.cross(e1)
        w = rng.uniform(0.2, 0.32)
        base = 1.0 + 0.012 * k
        grid = []
        for i in range(seg + 1):
            a = 2 * math.pi * i / seg
            ring = []
            for j in range(rows):
                t = -w + 2 * w * j / (rows - 1)
                d = (e1 * math.cos(a) + e2 * math.sin(a)) * math.cos(t) + n * math.sin(t)
                bulge = 0.025 * (1 - (t / w) ** 2)
                ring.append(bm.verts.new(d * (base + bulge)) if i < seg else None)
            grid.append(ring)
        grid[seg] = grid[0]  # la fascia si chiude: stessi vertici, UV diverse
        for i in range(seg):
            for j in range(rows - 1):
                u0, u1 = 3 * i / seg, 3 * (i + 1) / seg
                v0, v1 = 0.25 * j / (rows - 1), 0.25 * (j + 1) / (rows - 1)
                quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1],
                     ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))

    # Il capo del filo: un tubo lungo una Catmull-Rom dal fianco del gomitolo fino a terra.
    pts = [Vector(p) for p in ((0.7, -0.05, -0.55), (0.86, 0.0, -0.52), (1.02, 0.14, -0.7), (1.16, 0.3, -0.78),
                               (1.6, 0.5, -0.78), (2.05, 0.38, -0.78), (2.3, 0.2, -0.78))]
    def cr(p0, p1, p2, p3, t):
        return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                      + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
    path = []
    for i in range(1, len(pts) - 2):
        for s in range(8):
            path.append(cr(pts[i - 1], pts[i], pts[i + 1], pts[i + 2], s / 8))
    path.append(pts[-2])
    sides, radius = 6, 0.045
    rings = []
    for i, p in enumerate(path):
        tan = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a1 = tan.orthogonal().normalized()
        a2 = tan.cross(a1)
        rings.append([bm.verts.new(p + (a1 * math.cos(2 * math.pi * k / sides) + a2 * math.sin(2 * math.pi * k / sides)) * radius)
                      for k in range(sides)])
    for i in range(len(rings) - 1):
        for k in range(sides):
            k1 = (k + 1) % sides
            u0, u1 = i / 4, (i + 1) / 4
            v0, v1 = 0.03 * k / sides, 0.03 * (k + 1) / sides
            quad(rings[i][k], rings[i + 1][k], rings[i + 1][k1], rings[i][k1], ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))

    mesh = bpy.data.meshes.new("gomitolo_fasce")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    wraps = bpy.data.objects.new("gomitolo_fasce", mesh)
    link(wraps)
    set_material(wraps, M["filo"])
    core = sphere(0.99, (0, 0, 0), M["filo"], 32, 16)
    return finish(join([core, wraps], "gomitolo"), "gomitolo", angle=60)


# Profilo del busto del manichino: (raggio, quota sopra il tavolo). Lo stesso elenco è MANNEQUIN_PROFILE in
# src/level.ts, che ne ricava collider e rampa del metro: se cambi l'uno, cambia l'altro.
MANICHINO_PROFILO = [
    (0.0, 15.6), (5.2, 16.0), (6.8, 17.3), (7.4, 19.5), (7.0, 22.0), (5.8, 25.0), (5.4, 27.0), (6.0, 29.5),
    (7.0, 32.0), (7.1, 33.8), (6.6, 35.3), (5.4, 36.2), (3.4, 36.7), (2.1, 36.9), (0.0, 37.0),
]


def manichino():
    """
    Manichino da sarta a scala del gioco, origine alla base sul tavolo: busto di tela sul profilo
    MANICHINO_PROFILO, collo con il pomolo di legno (cima a quota 41.6), asta e treppiede di legno.
    """
    torso = lathe("busto", MANICHINO_PROFILO, M["tessuto"], steps=72)
    cylinder_uv(torso, 15.6, 37.0, u_repeat=1.0)
    # La cucitura del davanti: un cordoncino lungo il profilo, sul lato -Y di Blender (+Z del gioco).
    seam_pts = [(r + 0.04, h) for r, h in MANICHINO_PROFILO[1:-2]]
    curve = bpy.data.curves.new("cucitura", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.09
    curve.bevel_resolution = 2
    spline = curve.splines.new("POLY")
    spline.points.add(len(seam_pts) - 1)
    for p, (r, h) in zip(spline.points, seam_pts):
        p.co = (0.0, -r, h, 1.0)
    seam = link(bpy.data.objects.new("cucitura", curve))
    select(seam)
    bpy.ops.object.convert(target="MESH")
    seam = bpy.context.view_layer.objects.active
    set_material(seam, M["legno"])
    neck = cylinder(2.0, 4.0, z=38.5, mat=M["tessuto"], verts=48)
    knob = cylinder(2.6, 1.1, z=41.05, mat=M["legno"], verts=48)
    bevel(knob, 0.2, 3)
    pole = cylinder(0.6, 15.8, z=7.9, mat=M["legno"], verts=24)
    collar = cylinder(1.1, 1.2, z=4.0, mat=M["oro"], verts=24)
    parts = [torso, seam, neck, knob, pole, collar]
    for k in range(3):
        a = 2 * math.pi * k / 3 + math.pi / 2
        leg = cylinder(0.35, 8.0, mat=M["legno"], verts=12)
        leg.location = (math.cos(a) * 3.3, math.sin(a) * 3.3, 2.0)
        leg.rotation_euler = (0, math.radians(-62), a)
        foot = sphere(0.55, (math.cos(a) * 6.8, math.sin(a) * 6.8, 0.3), M["oro"], 16, 8)
        parts += [leg, foot]
    return finish(join(parts, "manichino"), "manichino", angle=40)


def tarma():
    """
    Corpo della tarma, lungo ~2,3 con la testa verso -Y di Blender (+Z del gioco), origine all'attacco delle ali.
    Le ali sono un oggetto a parte (`tarma_ala`) perché il gioco le fa battere.
    """
    belly = sphere(1.0, (0, 0.5, -0.05), M["tarma"], 24, 12)
    belly.scale = (0.36, 0.72, 0.32)
    chest = sphere(0.4, (0, -0.3, 0.02), M["tarma"], 24, 12)
    head = sphere(0.27, (0, -0.8, 0.05), M["tarma"], 20, 10)
    parts = [belly, chest, head]
    for side in (-1, 1):
        eye = sphere(0.11, (side * 0.17, -0.95, 0.1), M["nero"], 16, 8)
        antenna = cylinder(0.035, 0.9, mat=M["macchia"], verts=8, r2=0.012)
        antenna.location = (side * 0.28, -1.3, 0.4)
        antenna.rotation_euler = (math.radians(-60), side * math.radians(-30), 0)
        parts += [eye, antenna]
    return finish(join(parts, "tarma"), "tarma", angle=60)


def tarma_ala():
    """Ala destra della tarma (verso +X), cerniera all'origine: due lobi e due macchie scure sopra."""
    front = prism("ala_davanti", [(0, -0.45), (0.7, -0.85), (1.6, -0.75), (1.9, -0.3), (1.4, 0.15), (0, 0.15)],
                  -0.025, 0.025, M["ala"])
    back = prism("ala_dietro", [(0, 0.05), (1.1, 0.25), (1.25, 0.65), (0.8, 0.95), (0, 0.6)], -0.03, 0.02, M["ala"])
    spots = []
    for x, y, r in ((1.15, -0.45, 0.22), (0.7, 0.5, 0.16)):
        spot = sphere(r, (x, y, 0.03), M["macchia"], 16, 8)
        spot.scale = (1, 0.8, 0.12)
        spots.append(spot)
    return finish(join([front, back] + spots, "tarma_ala"), "tarma_ala", angle=60)


# ---------------------------------------------------------------- costruzione, export e render

objs = []
body, leg = rocchetto()
objs += [body, leg]
for build in (flangia, anima, bottone, spillo, ditale, puntaspilli, lama, impugnatura, macchina, ago, piedino,
              ferro, molletta, gomitolo, manichino, tarma, tarma_ala):
    objs.append(build())

# Il gioco ignora la posizione degli oggetti: li mettiamo in fila solo per il render di controllo.
for o in objs:
    o.location = (0, 0, 0)

bpy.ops.export_scene.gltf(
    filepath=os.path.abspath(OUT),
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
)
print("ESPORTATO", os.path.abspath(OUT), os.path.getsize(OUT))

if "--no-render" not in sys.argv:
    os.makedirs(RENDERS, exist_ok=True)
    showcase = {
        "rocchetto_corpo": (0.0, 2.2), "rocchetto_gamba": (0.0, 2.2),
        "flangia": (1.6, 0.8), "anima": (1.6, 0.35), "bottone": (3.6, 0.6),
        "spillo": (5.2, 1.6), "ditale": (6.8, 0.6), "puntaspilli": (9.4, 1.0),
    }
    keep = set(showcase)
    for o in objs:
        if o.name in keep:
            x, s = showcase[o.name]
            o.scale = (s, s, s)
            o.location = (x, 0, 0)
        else:
            o.hide_render = True
    body.location = (0, 0, 1.6)
    leg.location = (0.18 * 2.2, 0, 1.6 - 0.45 * 2.2)
    leg2 = leg.copy()
    leg2.location = (-0.18 * 2.2, 0, 1.6 - 0.45 * 2.2)
    link(leg2)
    bpy.data.objects["flangia"].location = (1.6, 0, 0.9)
    bpy.data.objects["anima"].location = (1.6, 0, 0.45)

    cam_data = bpy.data.cameras.new("cam")
    cam = link(bpy.data.objects.new("cam", cam_data))
    cam.location = (4.8, -14, 5)
    cam.rotation_euler = (math.radians(76), 0, 0)
    cam_data.lens = 42
    scene.camera = cam
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.render.resolution_x, scene.render.resolution_y = 1600, 700
    scene.render.filepath = os.path.join(RENDERS, "props.png")
    bpy.ops.render.render(write_still=True)

    for o in scene.objects:
        o.hide_render = o.name not in ("macchina", "ago", "piedino", "cam")
    m = bpy.data.objects["macchina"]
    m.scale = (1, 1, 1)
    m.location = (0, 0, 0)
    m.hide_render = False
    bpy.data.objects["ago"].location = (-32, 0, 18)
    bpy.data.objects["piedino"].location = (-32, -0.5, 12.7)
    cam.location = (-60, -150, 70)
    cam.rotation_euler = (math.radians(78), 0, math.radians(-22))
    scene.render.filepath = os.path.join(RENDERS, "macchina.png")
    bpy.ops.render.render(write_still=True)

    for o in scene.objects:
        o.hide_render = o.name not in ("lama", "impugnatura", "cam")
    bpy.data.objects["lama"].location = (0, 0, 0)
    bpy.data.objects["impugnatura"].location = (0, -10, 0)
    cam.location = (14, -30, 18)
    cam.rotation_euler = (math.radians(60), 0, math.radians(28))
    scene.render.filepath = os.path.join(RENDERS, "forbici.png")
    bpy.ops.render.render(write_still=True)

    for o in scene.objects:
        o.hide_render = o.name not in ("ferro", "molletta", "gomitolo", "cam")
    bpy.data.objects["ferro"].location = (0, 0, 0)
    g = bpy.data.objects["gomitolo"]
    g.scale = (1.6, 1.6, 1.6)
    g.location = (6.5, 0, 1.6)
    mol = bpy.data.objects["molletta"]
    mol.scale = (2.5, 2.5, 2.5)
    mol.location = (-6, 0, 0)
    cam.location = (3, -16, 9)
    cam.rotation_euler = (math.radians(66), 0, math.radians(6))
    scene.render.filepath = os.path.join(RENDERS, "stiro.png")
    bpy.ops.render.render(write_still=True)

    # Spool da solo, quadrato e su fondo trasparente: la sorgente delle icone dell'app (scripts/icone.mjs).
    for o in scene.objects:
        o.hide_render = o not in (body, leg, leg2, cam)
    body.location = (0, 0, 1.6)
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 3.4
    cam.location = (0, -12, 1.55 + 12 * math.tan(math.radians(8)))
    cam.rotation_euler = (math.radians(82), 0, 0)
    scene.render.resolution_x = scene.render.resolution_y = 1024
    scene.render.filepath = os.path.join(RENDERS, "spool.png")
    bpy.ops.render.render(write_still=True)
    print("RENDER FATTI")
