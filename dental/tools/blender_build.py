"""Build the dentition as editable Blender objects.

    blender --background --python dental/tools/blender_build.py
    blender                                   # then run this from the Text Editor

Creates one mesh object per tooth, named by FDI number, inside "Maxilla" and
"Mandible" collections, plus a gingiva object for each arch. Sculpt them, then
export with File > Export > glTF 2.0 (.glb) over dental/public/models/teeth.glb
and the viewer picks the new shapes up with no code changes.

Keep the object names exactly as generated -- the viewer addresses teeth by
node name, so renaming T16 breaks that tooth's chart entry.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402  (only available inside Blender)

import arch  # noqa: E402
from tooth_geometry import build_tooth  # noqa: E402

MM = 0.001   # Blender works in metres; the generator works in millimetres.


def fresh_collection(name):
    existing = bpy.data.collections.get(name)
    if existing:
        for obj in list(existing.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        return existing
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    return coll


def material(name, rgba, roughness):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_mesh(name, verts, faces, collection, mat):
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata([(x * MM, z * MM, y * MM) for x, y, z in verts], [], faces)
    mesh.validate(verbose=False)
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    collection.objects.link(obj)

    # Smooth shading with an autosmooth-style split at hard angles.
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def main():
    enamel = material("Enamel", (0.941, 0.925, 0.878, 1.0), 0.28)
    gum_mat = material("Gingiva", (0.839, 0.451, 0.451, 1.0), 0.72)

    collections = {
        "upper": fresh_collection("Maxilla"),
        "lower": fresh_collection("Mandible"),
    }

    made = 0
    for which in ("upper", "lower"):
        placed, curve = arch.layout(which)
        for fdi in sorted(placed):
            mesh, _ = build_tooth(fdi)
            verts, faces = arch.transform_tooth(mesh, placed[fdi], which)
            add_mesh("T%d" % fdi, verts, faces, collections[which], enamel)
            made += 1

        gv, gf = arch.build_gingiva(which, placed, curve)
        add_mesh("Gingiva_%s" % which.capitalize(), gv, gf, collections[which], gum_mat)

    print("built %d teeth and 2 gingiva objects" % made)


if __name__ == "__main__":
    main()
