"""A plain rally hatchback with everything a RallySim car needs, to replace piece by piece.

    blender --background --python make_car.py        (or: python make_car.py, with bpy installed)

Writes car.glb beside this file. Metres, nose along -Y, left is +X. Wheels sit where the Rally2 has them.
"""
import math
import os

import bpy

WHEELBASE, TRACK, RADIUS, WIDTH = 2.56, 1.56, .325, .22
HERE = os.path.dirname(os.path.abspath(__file__))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, colour, rough=.5, metal=0., alpha=1.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    s = m.node_tree.nodes["Principled BSDF"]
    s.inputs["Base Color"].default_value = (*colour, 1)
    s.inputs["Roughness"].default_value = rough
    s.inputs["Metallic"].default_value = metal
    s.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        m.surface_render_method = "BLENDED"
    return m


# The names matter: "paint" takes a livery, "glass" is a window, "brake" lights up.
PAINT = material("paint", (.03, .16, .42), .3)
DARK = material("trim", (.012, .012, .014), .7)
GLASS = material("window_glass", (.02, .025, .03), .08, 0, .45)
LAMP = material("headlight", (.85, .87, .9), .15)
BRAKE = material("tail_brake", (.45, .01, .01), .3)
TYRE = material("tyre", (.016, .016, .016), .85)
RIM = material("rim", (.75, .75, .72), .3, .8)


def mesh(name, verts, faces, mat, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.validate()
    o = bpy.data.objects.new(name, data)
    scene.collection.objects.link(o)
    data.materials.append(mat)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
    o.select_set(False)
    return o


def loft(name, rings, mat, smooth=False, closed=True):
    """Joins rings of the same number of points and closes both ends, or joins the last to the first."""
    n = len(rings[0])
    faces = [(r * n + k, r * n + (k + 1) % n, (r + 1) * n + (k + 1) % n, (r + 1) * n + k) for r in range(len(rings) - 1) for k in range(n)]
    last = (len(rings) - 1) * n
    faces += [tuple(range(n)), tuple(range(last, last + n))] if closed else [(last + k, last + (k + 1) % n, (k + 1) % n, k) for k in range(n)]
    return mesh(name, [p for r in rings for p in r], faces, mat, smooth)


def box(name, centre, size, mat, bevel=0.):
    x, y, z = centre
    a, b, c = (s / 2 for s in size)
    o = loft(name, [[(x - a, y + e, z - c), (x + a, y + e, z - c), (x + a, y + e, z + c), (x - a, y + e, z + c)] for e in (-b, b)], mat)
    if bevel:
        m = o.modifiers.new("bevel", "BEVEL")
        m.width, m.segments = bevel, 3
    return o


def turned(name, profile, mat, at=(0, 0, 0), n=40, closed=True):
    """Spins (across, radius) points round the X axis."""
    rings = [[(at[0] + a, at[1] + r * math.cos(t), at[2] + r * math.sin(t)) for t in (2 * math.pi * k / n for k in range(n))] for a, r in profile]
    return loft(name, rings, mat, True, closed)


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        bpy.context.view_layer.objects.active = p
        p.select_set(True)
        for m in list(p.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    o.select_set(False)
    return o


# ---- Body: rows from nose to tail of (y, half width, underside, waist, top of the panel) ----
ROWS = [(-1.93, .66, .30, .46, .56), (-1.86, .80, .22, .50, .64), (-1.55, .87, .18, .60, .76), (-1.0, .885, .17, .66, .87), (-.62, .885, .17, .68, .93),
        (.4, .885, .17, .70, .95), (1.2, .885, .17, .72, .97), (1.62, .87, .20, .74, .97), (1.88, .82, .28, .72, .93), (1.94, .76, .34, .66, .88)]
body = loft("shell", [[(-w * .93, y, lo), (w * .93, y, lo), (w, y, lo + .1), (w, y, mid), (w * .93, y, top - .03), (w * .8, y, top), (-w * .8, y, top), (-w * .93, y, top - .03), (-w, y, mid), (-w, y, lo + .1)] for y, w, lo, mid, top in ROWS], PAINT, True)
# Two wheel arches, and room for the seats.
for cutter in [turned("cutter", [(-1.2, .385), (1.2, .385)], DARK, (0, y, RADIUS + .015)) for y in (-WHEELBASE / 2, WHEELBASE / 2)] + [box("cutter", (0, .36, .82), (1.36, 1.68, 1.1), DARK)]:
    cut = body.modifiers.new("cut", "BOOLEAN")
    cut.object, cut.solver = cutter, "EXACT"
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier="cut")
    bpy.data.objects.remove(cutter)

# ---- Cabin: windows, roof and pillars ----
LOW, HIGH = [(-.78, .74), (1.55, .72)], [(-.02, .56), (1.12, .55)]  # (y, half width) at the waist and the roof
WAIST, ROOF = .93, 1.40
corners = [[(-w, y, z), (w, y, z)] for (y, w), z in ((LOW[0], WAIST), (HIGH[0], ROOF), (HIGH[1], ROOF), (LOW[1], WAIST))]
glass = mesh("windows", [p for c in corners for p in c], [(0, 1, 3, 2), (4, 5, 7, 6), (0, 2, 4, 6), (1, 3, 5, 7)], GLASS)
parts = [body, glass, box("roof", (0, .55, ROOF + .012), (1.14, 1.2, .045), PAINT, .018), box("scoop", (0, .12, ROOF + .06), (.3, .34, .07), DARK, .02)]
for s in (0, 1):
    for a, b in ((0, 1), (1, 2), (2, 3)):
        p, q = corners[a][s], corners[b][s]
        r = .032
        parts.append(loft("pillar", [[(e[0] - r, e[1] - r, e[2]), (e[0] + r, e[1] - r, e[2]), (e[0] + r, e[1] + r, e[2] + r), (e[0] - r, e[1] + r, e[2] + r)] for e in (p, q)], PAINT))
parts += [box("floor", (0, .4, .27), (1.45, 2.0, .04), DARK), box("dash", (0, -.38, .86), (1.3, .3, .16), DARK, .03), box("splitter", (0, -1.86, .2), (1.5, .3, .03), DARK), box("grille", (0, -1.925, .42), (1.0, .05, .16), DARK, .01),
          box("diffuser", (0, 1.86, .3), (1.3, .22, .14), DARK, .02), box("wing", (0, 1.72, 1.36), (1.36, .3, .03), PAINT, .012)]
for side in (-1, 1):
    parts += [box("lamp", (side * .56, -1.875, .56), (.3, .1, .1), LAMP, .02), box("tail", (side * .62, 1.925, .78), (.26, .06, .1), BRAKE, .015), box("strut", (side * .5, 1.62, 1.17), (.025, .2, .4), DARK),
              box("mirror", (side * .86, -.56, .99), (.2, .1, .12), PAINT, .025), box("skirt", (side * .87, 0, .2), (.06, 1.75, .09), DARK, .015), box("seat", (side * .36, .45, .62), (.46, .5, .68), DARK, .06)]
join("body", parts)

# ---- Wheels: one object each, named, with the tyre and rim and nothing that must stay still ----
for name, x, y in (("wheel_fl", 1, -1), ("wheel_fr", -1, -1), ("wheel_rl", 1, 1), ("wheel_rr", -1, 1)):
    at, h = (x * TRACK / 2, y * WHEELBASE / 2, RADIUS), WIDTH / 2
    tyre = turned("t", [(-h * .8, .225), (-h, .26), (-h, .3), (-h * .82, RADIUS), (h * .82, RADIUS), (h, .3), (h, .26), (h * .8, .225)], TYRE, at, closed=False)
    rim = turned("r", [(x * h * .78, .235), (x * h * .5, .215), (x * h * .3, .06), (x * h * .55, .045), (x * h * .55, .01), (x * h * .2, .01), (x * h * .2, .235)], RIM, at, closed=False)
    spokes = []
    for k in range(6):
        t = math.pi * 2 * k / 6
        c, s = math.cos(t), math.sin(t)
        across, along = (-s * .026, c * .026), (c, s)
        spokes.append(loft("s", [[(at[0] + x * d, at[1] + along[0] * r + across[0] * e, at[2] + along[1] * r + across[1] * e) for d, e in ((h * .35, -1), (h * .35, 1), (h * .72, 1), (h * .72, -1))] for r in (.03, .222)], RIM))
    wheel = join(name, [tyre, rim, *spokes])
    scene.cursor.location = at
    bpy.context.view_layer.objects.active = wheel
    wheel.select_set(True)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    wheel.select_set(False)

# ---- The driver: an empty at the eyes, and a wheel whose own axis is the column ----
eye = bpy.data.objects.new("driver_eye", None)
eye.location = (.36, .22, 1.16)
scene.collection.objects.link(eye)
bpy.ops.mesh.primitive_torus_add(major_radius=.165, minor_radius=.014, major_segments=32, minor_segments=8, location=(.36, -.16, .93), rotation=(math.radians(68), 0, 0))
steering = bpy.context.object
steering.name = steering.data.name = "steering_wheel"
steering.data.materials.append(DARK)

bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "car.glb"), export_format="GLB", export_yup=True, export_apply=True)
