import struct, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from io import BytesIO


def mesh(path):
    f = open(path, "rb")
    assert f.read(4) == b"glTF"
    f.seek(12)
    j = json.loads(f.read(struct.unpack("<II", f.read(8))[0]))
    f.read(8)
    data = f.read()

    def read(i):
        a = j["accessors"][i]
        v = j["bufferViews"][a["bufferView"]]
        return np.frombuffer(
            data,
            {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]],
            offset=v.get("byteOffset", 0) + a.get("byteOffset", 0),
            count=a["count"]
            * {"VEC3": 3, "VEC2": 2, "VEC4": 4, "SCALAR": 1}[a["type"]],
        ).reshape(a["count"], -1)

    assert len(j["meshes"]) == 1
    # Select the trunk geometry for the two leafless trees.
    p = max(
        j["meshes"][0]["primitives"],
        key=lambda m: j["accessors"][m["attributes"]["POSITION"]]["count"],
    )
    a = p["attributes"]
    pos = read(a["POSITION"])
    if "indices" in p:
        idx = read(p["indices"]).ravel()
    else:
        idx = np.arange(len(pos))
    uv = read(a["TEXCOORD_0"]) if "TEXCOORD_0" in a else np.zeros((len(pos), 2))
    col = None
    if j.get("images"):
        v = j["bufferViews"][j["images"][0]["bufferView"]]
        im = Image.open(BytesIO(data[v["byteOffset"] :])).convert("RGB")
        col = np.asarray(im)[
            (uv[:, 1] % 1 * im.height).astype(int),
            (uv[:, 0] % 1 * im.width).astype(int),
        ]
    return pos, idx, uv, col


def rgb(c):
    return list(bytes.fromhex(c))


def tinted(name, pos, uv, col):
    c = np.ones((len(pos), 3)) * 255
    if col is not None:
        c = col.astype(float) * 1.45
    # Adapt wood, tile and plaster to Hexgrove's brighter terrain.
    if name in (
        "house",
        "hut",
        "cottage",
        "manor",
        "hall",
        "barn",
        "inn",
        "keep",
        "steps",
        "base",
    ):
        palette = {
            "4c4238": "654335",
            "787877": "c4b9a6",
            "696762": "a89c8a",
            "574d40": "dca97d",
            "6b5e4e": "ac7956",
            "363b3f": "413632",
            "535151": "855d44",
            "b49770": "ffe6b0",
            "87512b": "c5502c",
            "955e32": "e87b40",
            "78491f": "993626",
            "515333": "46657b",
            "595c3a": "5e8093",
            "6f5543": "b34726",
            "7b604b": "d4632e",
            "614a36": "98331e",
            "9b7e5a": "dc8b44",
            "2a2c2f": "493732",
        }
        if name == "keep":
            palette.update({"87512b": "3f597d", "955e32": "6d87aa", "78491f": "283f65"})
        if name == "hut":
            palette["9b7e5a"] = "d76438"
        for k, v in palette.items():
            c[(col == rgb(k)).all(1)] = rgb(v)
        if name in ("hut", "house"):
            c[(col == rgb("b49770")).all(1)] = rgb(
                "bd4b2b" if name == "hut" else "efac60"
            )
    if name in ("post", "stall"):
        c[(col == rgb("2b4e63")).all(1)] = rgb("ba4233" if name == "post" else "33859b")
        c[(col == rgb("bb8d4a")).all(1)] = rgb("ffc761")
    if name == "meadow":
        c[:] = 255
        c[uv[:, 0] > 0.25] = rgb("7dbc3d")
    if name in ("wall", "tower", "round", "walltop", "battlements", "parapet"):
        c = col * [2.06, 2, 1.8]
    if name in (
        "branch",
        "thorn",
        "cliff",
        "cluster",
        "rockpile",
        "boulder",
        "pillar",
        "bush",
    ):
        c[:] = 255
    if name in ("canopy", "oak", "pine", "fir", "palm", "reeds", "fern", "willow"):
        if name == "reeds":
            c[:] = rgb("7a9b36")
            c[uv[:, 0] > 0.17] = rgb("bd7137")
        elif name == "willow":
            c[:] = rgb("719d34")
            c[pos[:, 1] < 150] = rgb("6c442e")
        else:
            c[:] = rgb(
                dict(
                    canopy="3f9446",
                    oak="7ab239",
                    fir="26764c",
                    pine="1f7851",
                    palm="6eb934",
                    fern="5fa337",
                )[name]
            )
            if name in ["pine", "fir"]:
                c[uv[:, 1] < 0.2] = rgb("125438")
            if name == "palm":
                c[uv[:, 0] < 0.06] = rgb("34964c")
            c[uv[:, 0] > 0.15] = rgb("78502f")
    if name == "snow":
        c = col * 1.09
    return np.clip(c, 0, 255).round().astype("uint8")


def bake(k):
    pos = []
    colors = []
    tri = []
    for part in [k, *config["parts"].get(k, [])]:
        p, i, uv, c = mesh(source / (part + ".glb"))
        p = p.copy()
        if part in ("battlements", "parapet"):
            p[:, 1] += 285
        if part == "walltop":
            p[:, 1] += 490
        tri.append(i.astype("int32") + sum(map(len, pos)))
        pos.append(p)
        colors.append(tinted(part, p, uv, c))
    v = np.concatenate(pos)
    co = np.concatenate(colors)
    indices = np.concatenate(tri)
    low = v[indices].min(0)
    ext = np.ptp(v[indices], axis=0)
    pts = np.round((v - low) / ext - [0.5, 0, 0.5], 5).astype("<f4")
    # Weld duplicates only within a color patch.
    keys = np.concatenate([pts, co], axis=1)
    _, active, remap = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    pts = pts[active]
    co = co[active]
    idx = remap.flatten()[indices]
    print(k, len(idx) // 3, len(active), ext.round(0), flush=True)
    with open(work / (k + ".raw"), "wb") as out:
        out.write(struct.pack("<I", len(pts)))
        out.write(pts.tobytes())
        out.write((co.astype("<f4") / 255).tobytes())
        out.write(idx.astype("<u4").tobytes())


config = json.loads(Path("sources.json").read_text())
source = Path(sys.argv[1])
work = Path(sys.argv[2])
work.mkdir(parents=True, exist_ok=True)
for name in config["budgets"]:
    bake(name)
