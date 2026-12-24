"""Bake the original Fairway FBXs into Hexgrove's indexed scenery format."""
import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np

source = Path(sys.argv[-1]).resolve()
target = Path(__file__).resolve().parents[2] / "dist" / "outcrops.bin"
models = {
    "caveA": (6880, "SM_Rock_CaveEntrance_01"),
    "caveB": (6538, "SM_Rock_CaveEntrance_02"),
    "crystalA": (1618, "SM_Prop_Crystal_01"),
    "crystalB": (1135, "SM_Item_Crystal_03"),
    "crystalC": (1133, "SM_Item_Crystal_01"),
    "crystalD": (1134, "SM_Item_Crystal_02"),
    "crystalE": (1136, "SM_Item_Crystal_04"),
    "crystalF": (1137, "SM_Item_Crystal_05"),
}


def bake(name, filename):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(source / (filename + ".fbx")), use_anim=False)
    obj, = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    obj.data.calc_loop_triangles()
    xyz = np.array([obj.matrix_world @ v.co for v in obj.data.vertices])
    tri = np.array([t.vertices[:] for t in obj.data.loop_triangles])
    if name.startswith("cave"):
        # Spread the jambs slightly and lean the arch into the slope. The
        # mouth stays readable from the editor's high default viewing angle.
        x, y, z = xyz.T
        x += np.clip(x * 2, -1, 1) * .72 * np.clip((6-z)/2, 0, 1)
        y += z * .60
        value = np.clip(.76 + .025*z - .11*y + .067*np.abs(x), .36, 1)
        colors = value[:, None] * [222, 219, 216]
        # Close the open tunnel inside the rocks, behind the sunlit lip.
        arch = np.array([[-3.5,-1.1,-.8],[-3.5,-.88,2.6],[-1.0,1.8,5.9],
                         [1.6,1.9,5.7],[3.1,-.55,2.4],[3.1,-1.1,-.8],[0,.85,1.7]])
        faces = [[6,(i+1)%6,i] for i in range(6)]
        tri = np.concatenate((tri, len(xyz)+np.array(faces)))
        xyz = np.vstack((xyz, arch))
        colors = np.vstack((colors, [[32,26,40]]*6+[[8,6,18]]))
    else:
        h = xyz[:,2]/xyz[:,2].max()
        colors = np.stack([123+132*h, 90+165*h, 180+75*h], axis=1)
    # Blender Z up to Three.js Y up, entrance facing local +Z.
    xyz = (xyz-xyz.min(0))/np.ptp(xyz, axis=0) - [.5,.5,0]
    pos = xyz[:,[0,2,1]] * [1,1,-1]
    payload = (np.rint(32767*pos).astype("<i2").tobytes() + tri.astype("<u2").tobytes()
               + colors.round().astype("u1").tobytes() + bytes(len(pos)%2))
    return len(pos), len(tri), payload


manifest, data = {}, bytearray()
for key, (asset, filename) in models.items():
    vertices, faces, payload = bake(key, filename)
    manifest[key] = dict(source=[asset], vertices=vertices, faces=faces)
    data.extend(payload)
header = json.dumps(manifest, separators=(",", ":")).encode()
target.write_bytes(struct.pack("<I", len(header)) + header + bytes(len(header)%2) + data)
