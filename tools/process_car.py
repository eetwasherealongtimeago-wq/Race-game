"""Car asset pipeline (Blender as a Python module).

Imports a Sketchfab glTF, normalizes it to the game's car frame and splits it into
animatable parts:

  body            every static part, merged (one primitive per material)
  wheel_XX        spinning parts of each wheel (origin at the hub centre)
  hub_XX          parts that steer but do not spin (calipers)
  steer           steering wheel (origin at its centre), when one can be found

Light lenses are split into front/rear materials (prefix L_HEAD_/L_TAIL_/L_IND_)
so the game can drive headlights, brake lights and indicators.

Blender frame used here: +Y forward, +X right, +Z up. The glTF exporter turns
that into the game frame: -Z forward, +X right, +Y up.

usage: python3 process_car.py <scene.gltf> <out.glb> <out.json> <json-config>
"""
import bpy, bmesh, sys, json, math, re
from mathutils import Vector, Matrix

src, out_glb, out_json, cfg = sys.argv[1], sys.argv[2], sys.argv[3], json.loads(sys.argv[4])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
# Bake every transform into the vertices and drop the hierarchy.
for o in bpy.context.scene.objects:
    o.select_set(False)
for o in meshes:
    mw = o.matrix_world.copy()
    if o.data.users > 1:
        o.data = o.data.copy()
    o.parent = None
    o.matrix_world = mw
for o in meshes:
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH':
        bpy.data.objects.remove(o, do_unlink=True)

def all_bbox(objs):
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for v in o.data.vertices:
            for i in range(3):
                mn[i] = min(mn[i], v.co[i]); mx[i] = max(mx[i], v.co[i])
    return mn, mx

# Drop helper geometry (shadow planes, bounding boxes) that would skew the size.
def _ext(o):
    vs = [v.co for v in o.data.vertices]
    return (Vector((max(v.x for v in vs) - min(v.x for v in vs), max(v.y for v in vs) - min(v.y for v in vs),
                    max(v.z for v in vs) - min(v.z for v in vs))) if vs else Vector())
_all = [_ext(o) for o in meshes]
_med = sorted(e.length for e in _all)[len(_all) // 2] if _all else 1
for o, e in list(zip(meshes, _all)):
    if not o.data.vertices or re.search(r'shadow|ground_?plane|floor|^icosphere|^sphere\b', o.name, re.I) or (len(o.data.vertices) <= 96 and e.length > 12 * _med):
        meshes.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)

# --- orientation: length along X or Y; front found from the tail-light lenses ------
mn, mx = all_bbox(meshes)
ext = mx - mn
len_axis = 0 if ext[0] > ext[1] else 1
fwd = cfg.get('forward')  # +1: the positive end of the length axis is the front
if fwd is None:
    red = re.compile(r'red|glass_r$|light_r$|taillight|tail_light|rear_light|brakelight', re.I)
    s_red = n_red = 0.0
    s_st = n_st = 0.0
    for o in meshes:
        names = [s.material.name if s.material else '' for s in o.material_slots]
        steer_obj = re.search(r'steer|volante', o.name, re.I)
        for p in o.data.polygons:
            n = names[p.material_index] if p.material_index < len(names) else ''
            if red.search(n) and not re.search(r'calip|brake', n, re.I):
                s_red += p.center[len_axis] * p.area; n_red += p.area
            if steer_obj or re.search(r'steer', n, re.I):
                s_st += p.center[len_axis]; n_st += 1
    mid = (mn[len_axis] + mx[len_axis]) / 2
    if n_red > 0:
        fwd = -1 if s_red / n_red > mid else 1
        print('FRONT from tail lights', fwd)
    elif n_st > 0:
        fwd = 1 if s_st / n_st > mid else -1
        print('FRONT from steering wheel', fwd)
    else:
        fwd = 1
        print('FRONT unknown, assuming +')
R = Matrix.Identity(4)
if len_axis == 0:
    R = Matrix.Rotation(math.radians(90 if fwd > 0 else -90), 4, 'Z')  # +X -> +Y
elif fwd < 0:
    R = Matrix.Rotation(math.radians(180), 4, 'Z')
for o in meshes:
    o.data.transform(R)
mn, mx = all_bbox(meshes)
length = mx.y - mn.y
scale = cfg['length'] / length
center = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
T = Matrix.Scale(scale, 4) @ Matrix.Translation(-center)
for o in meshes:
    o.data.transform(T)
mn, mx = all_bbox(meshes)

# --- split into loose islands so wheel parts can be found geometrically --------
def mat_name(o, idx):
    if idx < len(o.material_slots) and o.material_slots[idx].material:
        return o.material_slots[idx].material.name
    return ''

def island_count(me):
    bm = bmesh.new(); bm.from_mesh(me)
    seen = set(); n = 0
    for f in bm.faces:
        if f.index in seen:
            continue
        n += 1; stack = [f]; seen.add(f.index)
        while stack:
            g = stack.pop()
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index); stack.append(h)
    bm.free()
    return n

islands = []  # (object, name)
for o in meshes:
    many = island_count(o.data) > 400
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    # meshes split along every seam would become thousands of objects: weld coincident
    # vertices first (face-corner UVs and normals are kept)
    if many:
        bpy.ops.mesh.remove_doubles(threshold=0.00001)
        bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='LOOSE')
    bpy.ops.object.mode_set(mode='OBJECT')
    for s in bpy.context.selected_objects:
        islands.append(s)
        s.select_set(False)
    o.select_set(False)

def info(o):
    vs = [v.co for v in o.data.vertices]
    if not vs:
        return None
    a = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    b = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    c = sum(vs, Vector()) / len(vs)
    mats = {mat_name(o, p.material_index) for p in o.data.polygons}
    return {'min': a, 'max': b, 'c': c, 'mats': mats, 'name': o.name, 'n': len(vs)}

infos = {o.name: info(o) for o in islands}
H = mx.z - mn.z
TIRE_RX = re.compile(cfg.get('tire_rx', r'tire|tyre|tread|llanta|wheel1a|tireblur|rubber'), re.I)

# Tyres. Round in side view, low, plausible size. A tyre is often several islands
# (tread, two sidewalls), so islands sharing an axle centre are merged.
def corner_of(c):
    return ('F' if c.y > 0 else 'R') + ('L' if c.x < 0 else 'R')

cands = []
for o in islands:
    i = infos[o.name]
    if not i:
        continue
    d = i['max'] - i['min']
    dia = max(d.y, d.z)
    if cfg.get('debug') and dia > 0.3 and i['min'].z < 0.2:
        print('CAND', i['name'][:40], [round(x, 3) for x in d], 'minz', round(i['min'].z, 3), 'c', [round(x, 2) for x in i['c']], sorted(i['mats'])[:2], file=sys.stderr)
    if not (0.34 < dia < 1.3) or abs(d.y - d.z) > 0.12 * dia or d.x > 0.6 * dia:
        continue
    if i['min'].z > 0.2 * dia:
        continue
    if abs(i['min'].x + i['max'].x) / 2 < 0.25 * mx.x:
        continue  # on the centreline: a spare, fan or engine part, not a road wheel
    named = any(TIRE_RX.search(m) for m in i['mats']) or bool(TIRE_RX.search(i['name']))
    cands.append({'o': o, 'i': i, 'dia': dia, 'named': named, 'k': corner_of(i['c']),
                  'yc': (i['min'].y + i['max'].y) / 2, 'zc': (i['min'].z + i['max'].z) / 2})

wheels = {}
for k in ('FL', 'FR', 'RL', 'RR'):
    cs = [c for c in cands if c['k'] == k]
    if any(c['named'] for c in cs):
        cs = [c for c in cs if c['named']]
    if not cs:
        continue
    anchor = max(cs, key=lambda c: c['dia'])
    grp = [c for c in cs if abs(c['yc'] - anchor['yc']) < 0.06 * anchor['dia'] and abs(c['zc'] - anchor['zc']) < 0.06 * anchor['dia']]
    a = Vector((min(c['i']['min'].x for c in grp), min(c['i']['min'].y for c in grp), min(c['i']['min'].z for c in grp)))
    b = Vector((max(c['i']['max'].x for c in grp), max(c['i']['max'].y for c in grp), max(c['i']['max'].z for c in grp)))
    dia = max(b.y - a.y, b.z - a.z)
    wheels[k] = {'center': (a + b) / 2, 'radius': dia / 2, 'xmin': a.x, 'xmax': b.x}

if len(wheels) != 4:
    print('WHEEL DETECTION FAILED', list(wheels.keys()), file=sys.stderr)
    sys.exit(3)
# The lowest tyre point defines the ground plane.
ground = min(w['center'].z - w['radius'] for w in wheels.values())
if abs(ground) > 1e-4:
    G = Matrix.Translation(Vector((0, 0, -ground)))
    for o in islands:
        o.data.transform(G)
    infos = {o.name: info(o) for o in islands}
    for w in wheels.values():
        w['center'] = w['center'] - Vector((0, 0, ground))
# Put the origin midway between the axles.
mid = (sum(w['center'].y for w in wheels.values()) / 4)
if abs(mid) > 1e-4:
    G = Matrix.Translation(Vector((0, -mid, 0)))
    for o in islands:
        o.data.transform(G)
    infos = {o.name: info(o) for o in islands}
    for w in wheels.values():
        w['center'] = w['center'] - Vector((0, mid, 0))

CAL_RX = re.compile(r'calip|calli|pastilla|brake(?!disc)|breaks', re.I)
STEER_RX = re.compile(cfg.get('steer_rx', r'steer|volante'), re.I)

groups = {k: {'spin': [], 'hub': []} for k in wheels}
body, steer = [], []
for o in islands:
    i = infos[o.name]
    if not i:
        bpy.data.objects.remove(o, do_unlink=True)
        continue
    placed = False
    for k, w in wheels.items():
        c, r = w['center'], w['radius']
        inner = 0.12  # brakes and hubs sit inboard of the tyre
        xlo = w['xmin'] - (inner if k[1] == 'L' else 0.02)
        xhi = w['xmax'] + (inner if k[1] == 'R' else 0.02)
        if k[1] == 'L':
            xhi = w['xmax'] + inner
        else:
            xlo = w['xmin'] - inner
        if i['min'].x < xlo - 1e-3 or i['max'].x > xhi + 1e-3:
            continue
        ok = True
        for v in o.data.vertices:
            if (Vector((0, v.co.y - c.y, v.co.z - c.z))).length > r * 1.03:
                ok = False
                break
        if not ok:
            continue
        groups[k].setdefault('all', []).append(o)
        placed = True
        break
    if placed:
        continue
    named_steer = STEER_RX.search(i['name']) or any(STEER_RX.search(m) for m in i['mats'])
    if named_steer and i['c'].z > 0.4 and abs(i['c'].x) < 0.7:
        steer.append(o)
    else:
        body.append(o)

# Within each wheel: parts repeated around the axis (spokes, vanes, nuts) spin;
# a unique, large, off-axis part is a caliper and only steers.
for k, w in wheels.items():
    c, r = w['center'], w['radius']
    parts = groups[k].pop('all', [])
    sig = {}
    for o in parts:
        i = infos[o.name]
        off = Vector((0, i['c'].y - c.y, i['c'].z - c.z)).length
        sig[o.name] = (i['n'], round(off / r * 20))
    for o in parts:
        i = infos[o.name]
        d = i['max'] - i['min']
        off = Vector((0, i['c'].y - c.y, i['c'].z - c.z)).length
        twins = sum(1 for q in parts if sig[q.name] == sig[o.name])
        named_cal = any(CAL_RX.search(m) for m in i['mats']) or bool(CAL_RX.search(i['name']))
        big_offaxis = off > 0.3 * r and max(d.y, d.z) > 0.2 * r
        hub = (named_cal or big_offaxis) and twins < 3
        groups[k]['hub' if hub else 'spin'].append(o)

def join(objs, name):
    objs = [o for o in objs if o.name in bpy.data.objects]
    if not objs:
        return None
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    j.name = name
    j.data.name = name
    return j

def set_origin(o, p):
    o.data.transform(Matrix.Translation(-p))
    o.location = p

# --- lights: split lens/light materials into front and rear ------------------
HEAD_RX = re.compile(cfg.get('light_rx', r'light|lamp|glow|emiss|(?<![a-z])led(?![a-z])|glass_r$|red_glass|orange_glass|lightglass|light_glass|glass_light'), re.I)
NOT_LIGHT = re.compile(r'bucket|cockpit_glow|dashboard|gauge', re.I)
RED_RX = re.compile(r'red|glass_r$|light_r$', re.I)
ORANGE_RX = re.compile(r'orange|amber', re.I)

body_obj = join(body, 'body')
light_meta = []
if body_obj:
    me = body_obj.data
    newmats = {}
    def get_mat(orig, prefix):
        key = (orig.name if orig else '', prefix)
        if key in newmats:
            return newmats[key]
        m = orig.copy() if orig else bpy.data.materials.new('light')
        m.name = prefix + (orig.name if orig else 'light')
        body_obj.data.materials.append(m)
        newmats[key] = len(body_obj.data.materials) - 1
        return newmats[key]
    polys = list(me.polygons)
    for p in polys:
        m = body_obj.material_slots[p.material_index].material if p.material_index < len(body_obj.material_slots) else None
        n = m.name if m else ''
        if not HEAD_RX.search(n) or NOT_LIGHT.search(n):
            continue
        cy = p.center.y
        if abs(cy) < cfg.get('light_end', 0):
            continue  # shares its material with parts along the sides
        if ORANGE_RX.search(n):
            prefix = 'L_IND_'
        elif RED_RX.search(n):
            prefix = 'L_TAIL_'
        else:
            prefix = 'L_HEAD_' if cy > 0 else 'L_TAIL_'
        p.material_index = get_mat(m, prefix)

wheel_meta = {}
for k, w in wheels.items():
    c = w['center']
    sp = join(groups[k]['spin'], 'wheel_' + k)
    hb = join(groups[k]['hub'], 'hub_' + k)
    if sp:
        set_origin(sp, c)
    if hb:
        set_origin(hb, c)
    wheel_meta[k] = {'x': c.x, 'y': c.y, 'z': c.z, 'radius': w['radius'], 'width': w['xmax'] - w['xmin'],
                     'spin_parts': len(groups[k]['spin']), 'hub_parts': len(groups[k]['hub'])}

steer_meta = None
st = join(steer, 'steer')
if st:
    vs = [v.co.copy() for v in st.data.vertices]
    c = sum(vs, Vector()) / len(vs)
    # axis = direction of least variance (normal of the rim plane)
    cov = [[0.0] * 3 for _ in range(3)]
    for v in vs:
        d = v - c
        for a in range(3):
            for b in range(3):
                cov[a][b] += d[a] * d[b]
    M = Matrix(cov)
    # power iteration on inverse is awkward; use eigen via numpy if present
    import numpy as np
    w_, V_ = np.linalg.eigh(np.array(cov))
    ax = Vector(V_[:, 0].tolist())
    if ax.y > 0:
        ax = -ax  # point toward the driver (rearwards)
    set_origin(st, c)
    steer_meta = {'x': c.x, 'y': c.y, 'z': c.z, 'axis': [ax.x, ax.y, ax.z]}

# --- textures: cap size ---------------------------------------------------------
MAXT = cfg.get('max_tex', 2048)
pass

# --- summary -------------------------------------------------------------------
mn, mx = all_bbox([o for o in bpy.context.scene.objects if o.type == 'MESH'])
mats = sorted({m.name for m in bpy.data.materials if m.users})
meta = {
    'bbox': {'min': list(mn), 'max': list(mx)},
    'wheels': wheel_meta,
    'steer': steer_meta,
    'materials': mats,
    'scale': scale,
    'tris': sum(len(o.data.loop_triangles) if o.data.calc_loop_triangles() is None else len(o.data.loop_triangles) for o in bpy.context.scene.objects if o.type == 'MESH'),
}
json.dump(meta, open(out_json, 'w'), indent=1)

bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_image_format='AUTO', export_apply=False, export_yup=True,
                          export_materials='EXPORT', export_cameras=False, export_lights=False,
                          export_extras=False, export_animations=False)
print('OK', json.dumps({k: (v['spin_parts'], v['hub_parts']) for k, v in wheel_meta.items()}), 'steer', bool(steer_meta))
