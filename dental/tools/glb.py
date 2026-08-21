"""Minimal glTF 2.0 / GLB writer -- standard library only.

Writes one node per named object so that the viewer can address individual
teeth by FDI number (node "T16" is the upper right first molar).
"""

import json
import struct


class GlbBuilder:
    def __init__(self):
        self.bin = bytearray()
        self.buffer_views = []
        self.accessors = []
        self.meshes = []
        self.nodes = []
        self.materials = []

    # -- buffer plumbing ---------------------------------------------------
    def _align(self):
        while len(self.bin) % 4:
            self.bin.append(0)

    def _view(self, data, target):
        self._align()
        offset = len(self.bin)
        self.bin.extend(data)
        self.buffer_views.append(
            {"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target}
        )
        return len(self.buffer_views) - 1

    def _accessor_vec3(self, values, target=34962):
        data = bytearray()
        lo = [float("inf")] * 3
        hi = [float("-inf")] * 3
        for v in values:
            data.extend(struct.pack("<3f", *v))
            for i in range(3):
                lo[i] = min(lo[i], v[i])
                hi[i] = max(hi[i], v[i])
        view = self._view(data, target)
        self.accessors.append(
            {
                "bufferView": view,
                "componentType": 5126,
                "count": len(values),
                "type": "VEC3",
                "min": [round(x, 6) for x in lo],
                "max": [round(x, 6) for x in hi],
            }
        )
        return len(self.accessors) - 1

    def _accessor_indices(self, faces):
        data = bytearray()
        for a, b, c in faces:
            data.extend(struct.pack("<3I", a, b, c))
        view = self._view(data, 34963)
        self.accessors.append(
            {
                "bufferView": view,
                "componentType": 5125,
                "count": len(faces) * 3,
                "type": "SCALAR",
            }
        )
        return len(self.accessors) - 1

    # -- public API --------------------------------------------------------
    def add_material(self, name, color, roughness=0.42, metallic=0.0):
        self.materials.append(
            {
                "name": name,
                "pbrMetallicRoughness": {
                    "baseColorFactor": list(color),
                    "metallicFactor": metallic,
                    "roughnessFactor": roughness,
                },
                "doubleSided": True,
            }
        )
        return len(self.materials) - 1

    def add_object(self, name, verts, normals, faces, material):
        pos = self._accessor_vec3(verts)
        nrm = self._accessor_vec3(normals)
        idx = self._accessor_indices(faces)
        self.meshes.append(
            {
                "name": name + "_mesh",
                "primitives": [
                    {
                        "attributes": {"POSITION": pos, "NORMAL": nrm},
                        "indices": idx,
                        "material": material,
                    }
                ],
            }
        )
        self.nodes.append({"name": name, "mesh": len(self.meshes) - 1})
        return len(self.nodes) - 1

    def write(self, path):
        gltf = {
            "asset": {"version": "2.0", "generator": "procedural dental arch generator"},
            "scene": 0,
            "scenes": [{"nodes": list(range(len(self.nodes)))}],
            "nodes": self.nodes,
            "meshes": self.meshes,
            "materials": self.materials,
            "accessors": self.accessors,
            "bufferViews": self.buffer_views,
            "buffers": [{"byteLength": len(self.bin)}],
        }
        json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        while len(json_bytes) % 4:
            json_bytes += b" "
        bin_bytes = bytes(self.bin)
        while len(bin_bytes) % 4:
            bin_bytes += b"\x00"

        total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
        with open(path, "wb") as fh:
            fh.write(struct.pack("<III", 0x46546C67, 2, total))
            fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
            fh.write(json_bytes)
            fh.write(struct.pack("<II", len(bin_bytes), 0x004E4942))
            fh.write(bin_bytes)
        return total
