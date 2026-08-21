"""Build the full 32-tooth dentition and write teeth.glb + teeth.json.

Run:  python3 dental/tools/export_glb.py
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import arch
from glb import GlbBuilder
from tooth_geometry import build_tooth, compute_normals, Mesh, ROOT_LAYOUTS

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                       "..", "public", "models")

TOOTH_NAMES = {
    1: "central incisor", 2: "lateral incisor", 3: "canine",
    4: "first premolar", 5: "second premolar", 6: "first molar",
    7: "second molar", 8: "third molar",
}
QUADRANT_NAMES = {1: "upper right", 2: "upper left", 3: "lower left", 4: "lower right"}

# FDI -> Universal numbering, for practices that chart 1-32.
UNIVERSAL = {}
for i, fdi in enumerate([18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28,
                         38, 37, 36, 35, 34, 33, 32, 31, 41, 42, 43, 44, 45, 46, 47, 48]):
    UNIVERSAL[fdi] = i + 1


def main():
    builder = GlbBuilder()
    enamel = builder.add_material("Enamel", [0.941, 0.925, 0.878, 1.0], roughness=0.28)
    gum = builder.add_material("Gingiva", [0.839, 0.451, 0.451, 1.0], roughness=0.72)

    objects = []   # (name, verts, faces, material)
    meta = {}

    for which in ("upper", "lower"):
        placed, curve = arch.layout(which)
        for fdi in sorted(placed):
            info = placed[fdi]
            mesh, spec = build_tooth(fdi)
            verts, faces = arch.transform_tooth(mesh, info, which)
            objects.append(("T%d" % fdi, verts, faces, enamel))

            quadrant, index = divmod(fdi, 10)
            meta[str(fdi)] = {
                "fdi": fdi,
                "universal": UNIVERSAL[fdi],
                "name": "%s %s" % (QUADRANT_NAMES[quadrant], TOOTH_NAMES[index]),
                "short": TOOTH_NAMES[index],
                "kind": spec["kind"],
                "arch": which,
                "quadrant": quadrant,
                "roots": len(ROOT_LAYOUTS[spec["roots"]]),
            }

        gv, gf = arch.build_gingiva(which, placed, curve)
        objects.append(("Gingiva_%s" % which.capitalize(), gv, gf, gum))

    # Centre the whole dentition on the origin so orbiting feels natural.
    lo = [float("inf")] * 3
    hi = [float("-inf")] * 3
    for _, verts, _, _ in objects:
        for v in verts:
            for i in range(3):
                lo[i] = min(lo[i], v[i])
                hi[i] = max(hi[i], v[i])
    # Centre on x and z, but pin y to the occlusal plane rather than the
    # bounding box -- otherwise the deep gingival ridge drags the pivot
    # away from where a clinician actually looks.
    centre = [(lo[0] + hi[0]) / 2.0,
              arch.OCCLUSAL_GAP / 2.0,
              (lo[2] + hi[2]) / 2.0]

    for name, verts, faces, material in objects:
        shifted = [(x - centre[0], y - centre[1], z - centre[2]) for x, y, z in verts]
        holder = Mesh()
        holder.verts = shifted
        holder.faces = faces
        builder.add_object(name, shifted, compute_normals(holder), faces, material)

    os.makedirs(OUT_DIR, exist_ok=True)
    glb_path = os.path.join(OUT_DIR, "teeth.glb")
    size = builder.write(glb_path)

    with open(os.path.join(OUT_DIR, "teeth.json"), "w") as fh:
        json.dump({"teeth": meta,
                   "bounds": {"min": lo, "max": hi, "centre": centre}}, fh, indent=1)

    total_v = sum(len(v) for _, v, _, _ in objects)
    total_f = sum(len(f) for _, _, f, _ in objects)
    print("wrote %s" % glb_path)
    print("  objects %d   vertices %d   triangles %d   %.1f KB"
          % (len(objects), total_v, total_f, size / 1024.0))


if __name__ == "__main__":
    main()
