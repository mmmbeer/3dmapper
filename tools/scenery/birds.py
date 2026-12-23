"""Bake Poly Pizza GLBs with Blender 4.3.2. See README.md for credits."""
import sys
from pathlib import Path
from math import copysign, cos, sin
import bmesh
import bpy
from mathutils import Vector

source = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
target = Path(__file__).resolve().parents[2] / 'dist' / 'bird-models.js'

# Forward, up and span axes in Blender. Negative axes point backwards.
# Last four values are body center, shoulder offset and raised wing angle.
models = {
    'bird': ('8Ph79kHbt9s', 190, (1, 2, 3), -12, -84, 20, .20),
    'parrot': ('dpl7B31PqWX', 236, (1, 3, 2), -26, 0, 17, .55),
    'gull': ('eMNhHDZakYp', 168, (1, 3, 2), -4, 2, 8, .55),
    'seagull': ('6Tpj_vcWP3f', 168, (1, 3, 2), -4, 2, 8, .55),
    'eagle': ('1Z5L1v0bfu7', 212, (2, 3, 1), -36, 25, 12, 0),
    'restParrot': ('dfNjMLtO0pd', 178, (-2, 3, 1), 16, 0, 0, 0),
    'restGull': ('0WRzrtCIIRp', 158, (-2, 3, 1), 6, 0, 0, 0),
    'restEagle': ('d7CSLvsHULY', 182, (-2, 3, 1), 16, 0, 0, 0),
    'penguin': ('fBXvsC6pe_V', 166, (-2, 3, 1), 0, 0, 0, 0),
}


def srgb(v):
    return round(255 * (12.92*v if v < .0031308 else 1.055*v**(1/2.4)-.055))


def bake_colors(obj, name):
    # Preserve original texture swatches across UV seams before decimation.
    data = obj.data
    palette = []
    images = {}
    for mat in data.materials:
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE':
                img = node.image
                images[mat.name] = (*img.size, img.pixels[:])
    for poly in data.polygons:
        mat = data.materials[poly.material_index]
        if mat.name in images:
            w, h, pixels = images[mat.name]
            uv = data.uv_layers.active.data
            u, v = sum((uv[i].uv for i in poly.loop_indices), Vector((0, 0))) / len(poly.vertices)
            start = (int(u*w) % w + w * (int(v*h) % h))*4
            rgb = list(map(srgb, pixels[start:start+3]))
        else:
            rgb = list(map(srgb, mat.diffuse_color[:3]))
        if name == 'bird':
            rgb = [43, 49, 61]
        color = tuple(rgb)
        if color not in palette:
            palette.append(color)
        poly.material_index = palette.index(color)
    return palette


def feather_groups(mesh):
    # The macaw has hundreds of overlapping feather cards. Preserve their
    # outline by simplifying the primary, secondary and tail fans separately.
    seen, groups = set(), {}
    for vert in mesh.verts:
        if vert in seen:
            continue
        part = [vert]
        seen.add(vert)
        for v in part:
            for edge in v.link_edges:
                other = edge.other_vert(v)
                if other not in seen:
                    part.append(other)
                    seen.add(other)
        if len(part) > 8:
            continue
        mid = sum((v.co for v in part), Vector()) / len(part)
        mat = part[0].link_faces[0].material_index
        if abs(mid.y) < 19 and mid.x > -85:
            # Skip tiny overlapping body feathers.
            key = None
        elif abs(mid.y) < 26 and mid.x < -85:
            key = (mat, 0, 0)
        else:
            key = (mat, 1 if mid.y > 0 else -1, int(abs(mid.y)//68))
        groups.setdefault(key, []).extend(part)
    for key, part in groups.items():
        coords = [v.co.copy() for v in part]
        bmesh.ops.delete(mesh, geom=part, context='VERTS')
        if key is None:
            continue
        hull = bmesh.ops.convex_hull(mesh, input=[mesh.verts.new(co) for co in coords])
        for f in hull['geom']:
            if isinstance(f, bmesh.types.BMFace):
                f.material_index = key[0]
        bmesh.ops.delete(mesh, geom=hull['geom_unused'], context='VERTS')
    bmesh.ops.triangulate(mesh, faces=mesh.faces[:])


def simplify(obj, budget, name):
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts[:], dist=.0001)
    if name == 'parrot':
        feather_groups(mesh)
    mesh.to_mesh(obj.data)
    mesh.free()
    mod = obj.modifiers.new('Map detail', 'DECIMATE')
    mod.ratio = min(1, budget / len(obj.data.polygons))
    result = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    result.calc_loop_triangles()
    return result


def encode(name, asset, budget, axes, center, height, shoulder, angle):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source / (asset + '.glb')))
    obj, = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    obj.data.transform(obj.matrix_world)
    palette = bake_colors(obj, name)
    mesh = simplify(obj, budget, name)

    def local(v):
        return [v[abs(i)-1] * (1 if i > 0 else -1) for i in axes]

    base = [local(v.co) for v in mesh.vertices]
    if not shoulder:
        height = min(v[1] for v in base)
    coords = []
    for x, y, z in base:
        x -= center
        y -= height
        # Bring raised wings toward glide pose, without moving the breast.
        if abs(z) > shoulder and angle:
            r = abs(z) - shoulder
            a = angle * min(1, r/shoulder)
            z = copysign(shoulder + r*cos(a) + y*sin(a), z)
            y = y*cos(a) - r*sin(a)
        coords.append((x, y, z))
    scale = max(abs(p[2]) if shoulder else p[1] for p in coords)
    points = [tuple(round(i*256/scale) for i in v) for v in coords]
    faces, colors = [], []
    for tri in mesh.loop_triangles:
        a, b, c = tri.vertices
        if len({points[a], points[b], points[c]}) < 3:
            continue
        i = palette[tri.material_index]
        if i not in colors:
            colors.append(i)
        forward, up, side = local(tri.normal)
        shade = round(82 + 18*up + 9*forward - 6*side)
        faces.append((sum(points[k][1] for k in (a,b,c)), (a,b,c,colors.index(i),shade)))
    faces.sort()
    print('Baked', name, len(points), len(faces), len(colors), colors[:10])
    assert len(points) <= 256 and len(faces) <= 260

    def rows(items):
        return ',\n'.join('    ' + ', '.join(','.join(map(str, el)) for el in items[i:i+12])
                          for i in range(0, len(items), 12))
    rgb = ','.join('0x%02x%02x%02x' % c for c in colors)
    return (f"export const {name}={{id:'{asset}',colors:[{rgb}],\n  points:[\n" + rows(points)
            + '\n  ],\n  faces:[\n' + rows([f for _, f in faces]) + '\n  ]\n}\n')


header = """// Adapted from Poly Pizza under CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/).
// Eagle in flight by Robert Mirabelle. All other models by Poly by Google.
// Sources at https://poly.pizza/m/{id}. Simplified, reposed and colored by tools/scenery/birds.py.
// Points are forward, up, right in 1/256 half spans or heights. Faces are i, j, k, palette index, light %.
"""
target.write_text(header + ''.join(encode(name, *spec) for name, spec in models.items()))
